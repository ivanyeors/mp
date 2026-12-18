import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import { SERVER_SIDE_FALLBACK_BETA } from "@/lib/ai/claude";
import { supabaseAdmin } from "@/lib/supabase/server";
import { cleanHandoffSummary } from "./chat";
import type { ChatHarness } from "./chat-experts";
import { FLAG_PRIORITY, firstFlag, fixedReplyExpert, type FlagId } from "./chat-fixed-replies";
import { CHAT_TOPIC_IDS, renderTopicsForRouter, tagsFromRouter } from "./chat-topics";

export const ROUTER_MAX_TOKENS = 500;
export const ROUTER_TIMEOUT_MS = 8_000;
export const ROUTER_MAX_MESSAGES = 20;
export const ROUTER_MAX_PARTS = 2;
export const AI_INTENT_MAX_CHARS = 300;

type Harness = Extract<ChatHarness, { ok: true }>;

export function routerSystemText(harness: Harness): string {
  return [
    harness.router.body,
    ["Experts (id: what it answers):", ...harness.router.experts.map((e) => `- ${e.id}: ${e.answers}`)].join("\n"),
    ["Flags (id: raise it when the customer):", ...FLAG_PRIORITY.map((id) => `- ${id}: ${harness.flags[id].when}`)].join("\n"),
    renderTopicsForRouter(),
  ].join("\n\n");
}

export function routerSchema(harness: Harness) {
  return {
    type: "object",
    properties: {
      intent: { type: "string" },
      parts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            expert: { type: "string", enum: harness.router.experts.map((e) => e.id) },
            question: { type: "string" },
          },
          required: ["expert", "question"],
          additionalProperties: false,
        },
      },
      more: { type: "boolean" },
      unclear: { type: "boolean" },
      flags: { type: "array", items: { type: "string", enum: [...FLAG_PRIORITY] } },
      topics: { type: "array", items: { type: "string", enum: [...CHAT_TOPIC_IDS] } },
      generic_question: { type: "string" },
    },
    required: ["intent", "parts", "more", "unclear", "flags", "topics", "generic_question"],
    additionalProperties: false,
  } as const;
}

const routeShape = (expertIds: [string, ...string[]]) =>
  z
    .object({
      intent: z.string(),
      parts: z.array(z.object({ expert: z.enum(expertIds), question: z.string() }).strict()),
      more: z.boolean(),
      unclear: z.boolean(),
      flags: z.array(z.enum(FLAG_PRIORITY)),
      topics: z.array(z.string()),
      generic_question: z.string(),
    })
    .strict();

export type Route = z.infer<ReturnType<typeof routeShape>>;

export type RouterUsage = { input: number; output: number };

export type RouteResult =
  | { ok: true; route: Route; usage: RouterUsage }
  | { ok: false; detail: RouterFailure; usage: RouterUsage | null };

export type RouterFailure = "router_error" | "router_timeout" | "router_deadline" | "router_stop" | "router_output" | "router_parts";

type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };

const usageOf = (u: Usage): RouterUsage => ({
  input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
  output: u.output_tokens,
});

export function parseRoute(text: string, harness: Harness): Route | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const ids = harness.router.experts.map((e) => e.id) as [string, ...string[]];
  const parsed = routeShape(ids).safeParse(json);
  return parsed.success ? parsed.data : null;
}

export async function routeMessage(
  client: Anthropic,
  transcript: BetaMessageParam[],
  harness: Harness,
  opts: { deadlineAt: number },
): Promise<RouteResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(0, opts.deadlineAt - Date.now()));
  let response: Awaited<ReturnType<Anthropic["beta"]["messages"]["create"]>>;
  try {
    response = await client.beta.messages.create(
      {
        model: harness.router.model,
        max_tokens: ROUTER_MAX_TOKENS,
        betas: [SERVER_SIDE_FALLBACK_BETA],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: routerSchema(harness) } },
        system: [{ type: "text", text: routerSystemText(harness), cache_control: { type: "ephemeral" } }],
        messages: transcript,
        stream: false,
      },
      { timeout: ROUTER_TIMEOUT_MS, maxRetries: 1, signal: controller.signal },
    );
  } catch (err) {
    console.error("[support/chat-router] the Router call failed:", err instanceof Error ? err.message : err);
    const detail = controller.signal.aborted ? "router_deadline" : err instanceof Anthropic.APIConnectionTimeoutError ? "router_timeout" : "router_error";
    return { ok: false, detail, usage: null };
  } finally {
    clearTimeout(timer);
  }
  const usage = usageOf(response.usage as Usage);
  if (response.stop_reason !== "end_turn") return { ok: false, detail: "router_stop", usage };
  const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const route = parseRoute(text, harness);
  if (!route) return { ok: false, detail: "router_output", usage };
  return { ok: true, route, usage };
}

export type RouteDecision =
  | { kind: "fixed"; flag: FlagId }
  | { kind: "clarify" }
  | { kind: "answer"; expert: string; question: string; firstTwoOnly: boolean; secondPart: boolean }
  | { kind: "failed"; detail: RouterFailure };

export function decideRoute(route: Route): RouteDecision {
  const flag = firstFlag(route.flags);
  if (flag) return { kind: "fixed", flag };
  const experts = route.parts.map((p) => p.expert);
  if (experts.length > ROUTER_MAX_PARTS || new Set(experts).size !== experts.length) return { kind: "failed", detail: "router_parts" };
  const [first] = route.parts;
  if (route.unclear || !first) return { kind: "clarify" };
  const two = route.parts.length === ROUTER_MAX_PARTS;
  return { kind: "answer", expert: first.expert, question: first.question, firstTwoOnly: route.more && !two, secondPart: two };
}

async function recordUsageAndIntent(chatId: string, answers: number | string, usage: RouterUsage, intent: string | null): Promise<void> {
  const { error } = await supabaseAdmin().rpc("record_chat_route", {
    p_chat_id: chatId,
    p_answers: answers,
    p_intent: intent ? (cleanHandoffSummary(intent)?.slice(0, AI_INTENT_MAX_CHARS) ?? null) : null,
    p_in: usage.input,
    p_out: usage.output,
  });
  if (error) console.error("[support/chat-router] storing the Router's usage and intent failed:", error.message);
}

export async function tagCustomerMessage(chatId: string, answers: number | string, route: Route): Promise<void> {
  const tags = tagsFromRouter(route);
  if (!tags) return;
  try {
    const { error } = await supabaseAdmin()
      .from("support_chat_messages")
      .update({ topics: tags.topics, generic_question: tags.generic_question })
      .eq("id", answers)
      .eq("chat_id", chatId)
      .eq("sender", "customer")
      .is("topics", null);
    if (error) console.error("[support/chat-router] tagging the customer message failed:", error.message);
  } catch (err) {
    console.error("[support/chat-router] tagging the customer message failed:", err instanceof Error ? err.message : err);
  }
}

async function alreadyClarified(chatId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .select("id")
    .eq("chat_id", chatId)
    .eq("sender", "ai")
    .eq("ai_expert", fixedReplyExpert("clarify"))
    .limit(1);
  if (error) throw new Error(`reading the chat's clarify line failed: ${error.message}`);
  return (data ?? []).length > 0;
}

export type TurnDecision = (RouteDecision | { kind: "clarify_again" }) & { tagsFrom?: Route };

export async function routeTurn(input: {
  client: Anthropic;
  harness: Harness;
  chatId: string;
  answers: number | string;
  transcript: BetaMessageParam[];
  deadlineAt: number;
}): Promise<TurnDecision> {
  const routed = await routeMessage(input.client, input.transcript, input.harness, { deadlineAt: input.deadlineAt });
  const intent = routed.ok ? routed.route.intent : null;
  const record = routed.usage ? recordUsageAndIntent(input.chatId, input.answers, routed.usage, intent) : null;
  if (!routed.ok) {
    await record;
    return { kind: "failed", detail: routed.detail };
  }
  const decision = decideRoute(routed.route);
  await record;
  if (decision.kind === "failed" || decision.kind === "fixed") return decision;
  if (decision.kind === "clarify" && (await alreadyClarified(input.chatId))) return { kind: "clarify_again", tagsFrom: routed.route };
  return { ...decision, tagsFrom: routed.route };
}
