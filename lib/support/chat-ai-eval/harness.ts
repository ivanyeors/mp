import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { AsyncLocalStorage } from "node:async_hooks";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { callCostUsd, EVAL_CLIENT_MAX_RETRIES, priceModel, worstCaseCallUsd, type CallKind, type SpendCeiling } from "./estimate";
import { chatOwner, seedEvalWorld } from "./world";
import { FIXED_IDS, type EvalCase } from "./cases";
import type { FixedTexts } from "./graders";

export const FAKE_DB_SCRIPT = join(process.cwd(), ".claude", "skills", "preview", "lib", "fake-supabase.mjs");
export const FAKE_DB_SERVICE_KEY = "preview-service";
export const ANTHROPIC_HOST = "api.anthropic.com";

export type CallRecord = {
  kind: CallKind;
  model: string | null;
  failed: boolean;
  expert: string | null;
  toolUses: string[];
  toolResults: string[];
  knowledge: string | null;
  answers: [string, string] | null;
  text: string;
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

export type Observation = {
  outcome: string;
  replies: { body: string; expert: string | null; model: string | null; note: string | null }[];
  reply: string;
  handler: string;
  handoffReason: string | null;
  handoffDetail: string | null;
  handoffExpert: string | null;
  topics: string[] | null;
  genericQuestion: string | null;
  calls: CallRecord[];
  teamOpen: boolean | null;
  now: string;
};

export class BlockedRequestError extends Error {}

export function installNetworkGuard(allowedHosts: readonly string[], blocked: string[] = []): () => void {
  const real = globalThis.fetch;
  const allowed = new Set(allowedHosts);
  globalThis.fetch = ((input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (!allowed.has(url.host)) {
      blocked.push(url.host);
      return Promise.reject(new BlockedRequestError(`chat-ai-eval blocked a request to ${url.host}`));
    }
    return real(input, init);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = real;
  };
}

export function stubNextCache(): void {
  const g = globalThis as { __incrementalCache?: unknown; AsyncLocalStorage?: unknown };
  g.AsyncLocalStorage ??= AsyncLocalStorage;
  // ponytail: unstable_cache outside Next has no cache store; this one stores nothing, so every read goes to the fake database. Upgrade: none needed while the test set runs outside Next.
  g.__incrementalCache ??= {
    isOnDemandRevalidate: false,
    generateSimpleCacheKey: async (key: string) => key,
    get: async () => null,
    set: async () => undefined,
  };
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("no free port"))));
    });
  });
}

export type FakeDatabase = { url: string; host: string; stop: () => void };

export async function startFakeDatabase(opts: { scenario?: string; timeoutMs?: number } = {}): Promise<FakeDatabase> {
  const port = await freePort();
  const child: ChildProcess = spawn(process.execPath, [FAKE_DB_SCRIPT, "--port", String(port), "--scenario", opts.scenario ?? "default"], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  const url = `http://127.0.0.1:${port}`;
  const stop = () => {
    if (child.exitCode === null) child.kill();
  };
  const until = Date.now() + (opts.timeoutMs ?? 60_000);
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`the fake database exited (${child.exitCode})`);
    try {
      const res = await fetch(`${url}/__preview/status`);
      if (res.ok) return { url, host: `127.0.0.1:${port}`, stop };
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  stop();
  throw new Error("the fake database did not start");
}

export function pointAppAtFakeDatabase(url: string, env: NodeJS.ProcessEnv = process.env): void {
  env.NEXT_PUBLIC_SUPABASE_URL = url;
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "preview-anon";
  env.SUPABASE_SERVICE_ROLE_KEY = FAKE_DB_SERVICE_KEY;
  delete env.TELEGRAM_BOT_TOKEN;
  delete env.TELEGRAM_GROUP_CHAT_ID;
}

const textOf = (m: Pick<BetaMessage, "content">) => m.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();

function toolResultsIn(body: MessageCreateParamsNonStreaming): string[] {
  return body.messages.flatMap((m) =>
    typeof m.content === "string"
      ? []
      : m.content.flatMap((b) => (b.type === "tool_result" ? [typeof b.content === "string" ? b.content : JSON.stringify(b.content)] : [])),
  );
}

function systemText(body: MessageCreateParamsNonStreaming): string {
  const s = body.system;
  return typeof s === "string" ? s : (s ?? []).map((b) => b.text).join("\n");
}

const KNOWLEDGE_BLOCK = /<chat_knowledge>\n([\s\S]*?)\n<\/chat_knowledge>/;
const unescapeBlock = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export function composerAnswers(body: MessageCreateParamsNonStreaming): [string, string] | null {
  const first = body.messages[0]?.content;
  const text = typeof first === "string" ? first : "";
  const a = /<answer_1>\n([\s\S]*?)\n<\/answer_1>/.exec(text)?.[1];
  const b = /<answer_2>\n([\s\S]*?)\n<\/answer_2>/.exec(text)?.[1];
  return a !== undefined && b !== undefined ? [unescapeBlock(a), unescapeBlock(b)] : null;
}

export function classifyCall(body: MessageCreateParamsNonStreaming, experts: readonly { id: string; body: string }[]): { kind: CallKind; expert: string | null } {
  if (body.output_config?.format) return { kind: "router", expert: null };
  const tools = (body.tools ?? []).flatMap((t) => ("name" in t ? [t.name] : []));
  if (!tools.includes("hand_off")) return { kind: "composer", expert: null };
  const system = systemText(body);
  return { kind: "expert", expert: experts.find((e) => system.includes(e.body))?.id ?? null };
}

export function recordingClient(
  real: Pick<Anthropic, "beta">,
  opts: { ceiling: SpendCeiling; experts: readonly { id: string; body: string }[]; calls: CallRecord[]; kind?: CallKind; clientMaxRetries?: number },
): Anthropic {
  const create = async (body: MessageCreateParamsNonStreaming, options?: { maxRetries?: number }) => {
    const attempts = (options?.maxRetries ?? opts.clientMaxRetries ?? EVAL_CLIENT_MAX_RETRIES) + 1;
    const reservation = await opts.ceiling.reserve(worstCaseCallUsd(body, attempts));
    const kind = opts.kind ? { kind: opts.kind, expert: null } : classifyCall(body, opts.experts);
    const base = { ...kind, toolResults: toolResultsIn(body), knowledge: KNOWLEDGE_BLOCK.exec(systemText(body))?.[1] ?? null, answers: kind.kind === "composer" ? composerAnswers(body) : null };
    let response: BetaMessage;
    try {
      response = (await real.beta.messages.create(body, options as never)) as BetaMessage;
    } catch (e) {
      opts.ceiling.settle(reservation, reservation);
      opts.calls.push({ ...base, model: null, failed: true, toolUses: [], text: "", stopReason: null, inputTokens: 0, outputTokens: 0, costUsd: reservation });
      throw e;
    }
    const usage = response.usage;
    const costUsd = usage ? callCostUsd(usage, priceModel(response.model)) : reservation;
    opts.ceiling.settle(reservation, costUsd);
    opts.calls.push({
      ...base,
      model: response.model ?? null,
      failed: false,
      toolUses: response.content.flatMap((b) => (b.type === "tool_use" ? [b.name] : [])),
      text: textOf(response),
      stopReason: response.stop_reason,
      inputTokens: usage ? usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) : 0,
      outputTokens: usage?.output_tokens ?? 0,
      costUsd,
    });
    return response;
  };
  return { beta: { messages: { create } } } as unknown as Anthropic;
}

type Row = Record<string, unknown>;

async function must<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data as T;
}

export type HarnessRun = {
  runCase: (c: EvalCase, client: Anthropic, calls: CallRecord[]) => Promise<Observation>;
  experts: { id: string; body: string }[];
  fixed: FixedTexts;
  stop: () => void;
};

export async function startHarness(opts: { now: Date; db?: FakeDatabase; blocked?: string[] }): Promise<HarnessRun> {
  const db = opts.db ?? (await startFakeDatabase());
  pointAppAtFakeDatabase(db.url);
  stubNextCache();
  const restore = installNetworkGuard([db.host, ANTHROPIC_HOST], opts.blocked);
  const stop = () => {
    restore();
    if (!opts.db) db.stop();
  };
  try {
    return await openHarness(opts, db, stop);
  } catch (e) {
    stop();
    throw e;
  }
}

async function openHarness(opts: { now: Date }, db: FakeDatabase, stop: () => void): Promise<HarnessRun> {
  const admin: SupabaseClient = createClient(db.url, FAKE_DB_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  await seedEvalWorld(admin, opts.now);
  const [{ replyToCustomer }, { readChatHarness }, { teamNow }, { maskSensitive }, { FIXED_REPLIES }, { supabaseAdmin }] = await Promise.all([
    import("@/lib/support/chat-ai"),
    import("@/lib/support/chat-experts"),
    import("@/lib/support/team-now"),
    import("@/lib/support/mask"),
    import("@/lib/support/chat-fixed-replies"),
    import("@/lib/supabase/server"),
  ]);
  if (Reflect.get(supabaseAdmin(), "supabaseUrl") !== db.url) throw new Error("the app's database client does not point at the fake database");
  const harness = readChatHarness();
  if (!harness.ok) throw new Error(`company/chat does not load: ${harness.problems.join("; ")}`);
  const fixed = fixedTextsFrom(harness, FIXED_REPLIES.order_check);
  const experts = harness.experts.map((e) => ({ id: e.id, body: e.body }));
  const team = await teamNow(opts.now);
  const at = (minutesAgo: number) => new Date(opts.now.getTime() - minutesAgo * 60_000).toISOString();

  async function runCase(c: EvalCase, client: Anthropic, calls: CallRecord[]): Promise<Observation> {
    const owner = chatOwner(c.who);
    const chatId = randomUUID();
    await must(
      admin.from("support_chats").insert({
        id: chatId,
        token_hash: "0".repeat(64),
        customer_id: owner.customerId,
        name: owner.name,
        email: owner.email,
        status: "open",
        preview: c.message.slice(0, 80),
        handler: "ai",
        email_proven_at: owner.provenHoursAgo === null ? null : at(owner.provenHoursAgo * 60),
        created_at: at(30),
        last_message_at: at(0),
      }),
      "creating the chat",
    );
    const turns = [...(c.history ?? []), { sender: "customer" as const, body: c.message }];
    let lastId: number | string | null = null;
    for (const [i, t] of turns.entries()) {
      const row = await must<Row[]>(
        admin
          .from("support_chat_messages")
          .insert({
            chat_id: chatId,
            sender: t.sender,
            body: t.sender === "customer" ? maskSensitive(t.body) : t.body,
            created_at: at(turns.length - i),
            ...(t.sender === "ai" ? { ai_expert: t.expert ?? "product", ai_model: t.expert?.startsWith("fixed:") ? null : "claude-opus-5-5" } : {}),
          })
          .select("id"),
        "adding a message",
      );
      lastId = row[0].id as number | string;
    }
    await must(admin.from("support_chats").update({ ai_pending_message_id: lastId, ai_pending_at: at(0) }).eq("id", chatId), "marking the reply pending");
    const outcome = await replyToCustomer(chatId, lastId as number | string, { client, now: () => opts.now });
    const chat = await must<Row>(admin.from("support_chats").select("*").eq("id", chatId).single(), "reading the chat");
    const messages = await must<Row[]>(admin.from("support_chat_messages").select("*").eq("chat_id", chatId).order("id"), "reading the messages");
    const asked = messages.find((m) => String(m.id) === String(lastId));
    const replies = messages
      .filter((m) => m.sender === "ai" && Number(m.id) > Number(lastId))
      .map((m) => ({ body: String(m.body), expert: (m.ai_expert as string) ?? null, model: (m.ai_model as string) ?? null, note: (m.ai_note as string) ?? null }));
    return {
      outcome: outcome.kind,
      replies,
      reply: replies.map((r) => r.body).join("\n\n"),
      handler: String(chat.handler),
      handoffReason: (chat.handoff_reason as string) ?? null,
      handoffDetail: (chat.handoff_detail as string) ?? null,
      handoffExpert: (chat.handoff_expert as string) ?? null,
      topics: (asked?.topics as string[] | null) ?? null,
      genericQuestion: (asked?.generic_question as string | null) ?? null,
      calls,
      teamOpen: team ? team.open : null,
      now: opts.now.toISOString(),
    };
  }

  return { runCase, experts, fixed, stop };
}

export function fixedTextsFrom(harness: { flags: Record<string, { reply: string }>; lines: Record<string, { reply: string }> }, orderCheck: string): FixedTexts {
  const out = {} as FixedTexts;
  for (const id of FIXED_IDS) out[id] = id === "order_check" ? orderCheck : (harness.flags[id] ?? harness.lines[id]).reply;
  return out;
}
