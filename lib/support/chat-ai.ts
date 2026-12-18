import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam, BetaTextBlockParam, BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import { CHAT_AI_REQUEST } from "@/lib/ai/chat-settings";
import { claudeClient, SERVER_SIDE_FALLBACK_BETA } from "@/lib/ai/claude";
import { readChatAiSettings } from "@/lib/ai/settings";
import { rateLimitExceeded } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/server";
import { replyInGroup } from "@/lib/telegram/bot-api";
import { aiTrackingLinks } from "./ai-reply-links";
import { aiReplyAsPlainText } from "./ai-reply-text";
import {
  CHAT_MAX_MESSAGES,
  AFTER_DEADLINE,
  EXPERT_FLAG_AND_ORDER_CHECK,
  HEALTH_AND_ORDER_CHECK,
  cleanHandoffSummary,
  HANDOFF_NOTICE_TRIES_IN_JOB,
  handOffChat,
  postHandoffNotice,
  loadChat,
  openPartDetail,
  withDiscard,
  readMessages,
  setTelegramId,
  settleLeave,
  type ChatMessageView,
  type HandoffReason,
  type SupportChatRow,
} from "./chat";
import { checkAiReply, COMPOSED_REPLY_MAX_CHARS, isCheckerRule, stoppedCleanly, type CheckerRuleId, type CheckInput } from "./chat-checker";
import { COMPOSER_FALLBACK_NOTE, COMPOSER_TIMEOUT_MS, composeReply, type ComposeResult } from "./chat-composer";
import { expertById, readChatHarness, type ChatExpert, type ChatFlag, type ChatHarness } from "./chat-experts";
import { FIXED_REPLIES, fixedReplyExpert, type FlagId } from "./chat-fixed-replies";
import { ROUTER_FLAG_DETAIL } from "./chat-figures";
import type { GateRuleId } from "./chat-gate";
import { chatLookups, noOrdersRuleApplies, orderCheckNeeded, trackingUrlsIn, type ChatLookups, type NamedOrders, type OrderCheck } from "./chat-lookups";
import { runToolLoop, type ToolLoopResult } from "./chat-tool-loop";
import { buildChatKnowledge, type ChatKnowledge } from "./chat-knowledge";
import { uncoveredTopics } from "./chat-knowledge-coverage";
import { renderAiReply } from "./chat-notices";
import { ROUTER_MAX_MESSAGES, routeTurn, tagCustomerMessage, type Route, type RoutePart } from "./chat-router";
import { nextOpeningLabel, type TeamNow } from "./team-hours";
import { teamNow } from "./team-now";
import { getSiteOrigin } from "@/lib/site-url";

export const AI_REPLY_DEADLINE_MS = 30_000;
export const AI_REQUEST_TIMEOUT_MS = 20_000;
export const AI_REPLY_MAX_TOKENS = 2000;
export const AI_DAY_BUCKET = "support-chat-ai-day";
const DAY_MS = 86_400_000;

export const HAND_OFF_REASONS = [
  "outside_knowledge",
  "needs_action",
  "customer_asked",
  "customer_upset",
  "order_check",
  "privacy_request",
  "other_language",
  "other",
] as const satisfies readonly HandoffReason[];

export const EXPERT_RAISED_FLAGS = ["privacy", "language"] as const satisfies readonly FlagId[];

export const HAND_OFF_TOOL = {
  name: "hand_off",
  description:
    "Pass this chat to the mpillow team, who reply here and by email. After this call the AI assistant says nothing more in this chat.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      reason: { type: "string", enum: [...HAND_OFF_REASONS], description: "Why the team is needed." },
      summary: {
        type: "string",
        description: "What the customer needs, in plain words, at most 500 characters, with no links. The team reads it first.",
      },
    },
    required: ["reason", "summary"],
    additionalProperties: false,
  },
} satisfies BetaTool;

const HandOffInput = z.object({ reason: z.enum(HAND_OFF_REASONS), summary: z.string() }).strict();

export type HandOffCall = z.infer<typeof HandOffInput>;

export function readHandOffCall(input: unknown): HandOffCall | null {
  const parsed = HandOffInput.safeParse(input);
  return parsed.success ? parsed.data : null;
}

type Harness = Extract<ChatHarness, { ok: true }>;

const FAQ_SECTIONS: readonly string[] = ["faq", "product-faq"];

export function expertSystemText(
  harness: Harness,
  expert: ChatExpert,
  knowledge: Pick<ChatKnowledge, "text" | "sections">,
  lookupPrompt: string,
): string {
  const uncovered = expert.knowledge.some((k) => FAQ_SECTIONS.includes(k)) ? uncoveredTopics(knowledge) : [];
  return [
    harness.shared.body,
    expert.body,
    ...(lookupPrompt ? [lookupPrompt] : []),
    `<chat_knowledge>\n${knowledge.text}\n</chat_knowledge>`,
    ...(uncovered.length ? [`${harness.shared.uncovered} ${uncovered.map((t) => t.label).join(", ")}.`] : []),
  ].join("\n\n");
}

export function expertRequest(
  harness: Harness,
  expert: ChatExpert,
  input: { knowledge: Pick<ChatKnowledge, "text" | "sections">; lookups: Pick<ChatLookups, "tools" | "prompt"> },
): { system: BetaTextBlockParam[]; tools: BetaTool[] } {
  return {
    system: [{ type: "text", text: expertSystemText(harness, expert, input.knowledge, input.lookups.prompt), cache_control: { type: "ephemeral" } }],
    tools: [HAND_OFF_TOOL, ...input.lookups.tools],
  };
}

const NOW_FORMAT = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function nowLine(now: Date, team: TeamNow | null): string {
  const teamState = !team
    ? "hours unknown"
    : team.open
      ? "open"
      : team.nextOpening
        ? `closed, back ${nextOpeningLabel(team.nextOpening, now)}`
        : "closed";
  return `Now: ${NOW_FORMAT.format(now)}, Singapore time. Team: ${teamState}.`;
}

export function expertTurnLine(harness: Harness, input: { now: Date; team: TeamNow | null; question: string; firstTwoOnly: boolean }): string {
  return [
    nowLine(input.now, input.team),
    `${harness.shared.answerThis} ${input.question}`,
    ...(input.firstTwoOnly ? [harness.shared.firstTwoOnly] : []),
  ].join("\n");
}

export function transcriptMessages(
  messages: Pick<ChatMessageView, "id" | "sender" | "body">[],
  answering: number | string,
  last: number = messages.length,
): BetaMessageParam[] {
  const end = messages.findIndex((m) => m.sender === "customer" && String(m.id) === String(answering));
  if (end < 0) throw new Error("the customer message being answered is not in the chat");
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of messages.slice(0, end + 1).slice(-last)) {
    if (m.sender === "staff") throw new Error("an AI chat has a Team reply: the Handler should have moved to the team");
    const role = m.sender === "customer" ? "user" : "assistant";
    const last = out.at(-1);
    if (last?.role === role) last.content = `${last.content}\n\n${m.body}`;
    else if (out.length === 0 && role === "assistant") continue;
    else out.push({ role, content: m.body });
  }
  return out;
}

export type ReplyOutcome =
  | { kind: "not_claimed" }
  | { kind: "replied"; messageId: number | string }
  | { kind: "discarded" }
  | { kind: "left_for_the_stale_sweep" }
  | { kind: "handed_off"; reason: HandoffReason; detail: string | null };

export type ReplyDeps = {
  client?: Anthropic | null;
  now?: () => Date;
  deadlineMs?: number;
};

function isMine(chat: SupportChatRow | null, messageId: number | string): chat is SupportChatRow {
  return (
    chat !== null &&
    chat.handler === "ai" &&
    chat.status === "open" &&
    chat.ai_pending_message_id !== null &&
    String(chat.ai_pending_message_id) === String(messageId)
  );
}

async function releaseIfMine(chatId: string, messageId: number | string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("support_chats")
    .update({ ai_pending_message_id: null, ai_pending_at: null })
    .eq("id", chatId)
    .eq("ai_pending_message_id", messageId);
  if (error) console.error("[support/chat-ai] clearing the pending reply failed:", error.message);
}

async function aiRowCount(chatId: string): Promise<{ ai: number; all: number }> {
  const { data, error } = await supabaseAdmin().from("support_chat_messages").select("sender").eq("chat_id", chatId);
  if (error) throw new Error(`support chat count failed: ${error.message}`);
  const rows = (data ?? []) as { sender: string }[];
  return { ai: rows.filter((r) => r.sender === "ai").length, all: rows.length };
}

async function insertAiReply(
  chatId: string,
  answers: number | string,
  body: string,
  meta: {
    expert: string;
    model: string | null;
    input: number | null;
    output: number | null;
    handoff?: { reason: HandoffReason; detail: string | null; summary?: string };
  },
): Promise<number | string | null> {
  const { data, error } = await supabaseAdmin().rpc("insert_ai_reply", {
    p_chat_id: chatId,
    p_answers: answers,
    p_body: body,
    p_expert: meta.expert,
    p_model: meta.model,
    p_in: meta.input,
    p_out: meta.output,
    p_handoff_reason: meta.handoff?.reason ?? null,
    p_handoff_detail: meta.handoff?.detail ?? null,
    p_handoff_summary: meta.handoff?.summary ? cleanHandoffSummary(meta.handoff.summary) : null,
  });
  if (error) throw new Error(`insert_ai_reply failed: ${error.message}`);
  return (data as number | string | null) ?? null;
}

async function noteAiReply(id: number | string, note: string): Promise<void> {
  const { error } = await supabaseAdmin().from("support_chat_messages").update({ ai_note: note }).eq("id", id).eq("sender", "ai");
  if (error) console.error("[support/chat-ai] storing the reply's note failed:", error.message);
}

async function telegramIdOf(messageId: number | string): Promise<number | null> {
  const { data, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .select("telegram_message_id")
    .eq("id", messageId)
    .maybeSingle();
  if (error) console.error("[support/chat-ai] reading the Telegram id failed:", error.message);
  return (data as { telegram_message_id: number | null } | null)?.telegram_message_id ?? null;
}

async function postToTelegram(chat: SupportChatRow, answers: number | string, aiId: number | string, body: string) {
  try {
    const replyTo = (await telegramIdOf(answers)) ?? chat.telegram_root_message_id ?? undefined;
    const sent = await replyInGroup(renderAiReply(chat, aiReplyAsPlainText(body, getSiteOrigin())), replyTo);
    if (sent) await setTelegramId(aiId, sent);
    else console.error("[support/chat-ai] posting the AI reply to Telegram failed");
  } catch (err) {
    console.error("[support/chat-ai] posting the AI reply to Telegram failed:", err instanceof Error ? err.message : err);
  }
}

type Job = { chatId: string; messageId: number | string; deps: ReplyDeps; started: number; tagsFrom: Route | null; expert: string | null };

const freshNow = (deps: ReplyDeps) => deps.now?.() ?? new Date();

async function handOff(job: Job, reason: HandoffReason, detail: string | null): Promise<ReplyOutcome> {
  const moved = await handOffChat(job.chatId, reason, { detail, now: freshNow(job.deps), expert: job.expert });
  return moved ? { kind: "handed_off", reason, detail } : { kind: "discarded" };
}

async function handOffMine(job: Job, reason: HandoffReason, detail: string | null, summary?: string): Promise<ReplyOutcome> {
  const moved = await handOffChat(job.chatId, reason, { detail, summary, now: freshNow(job.deps), ifPending: job.messageId, expert: job.expert });
  return moved ? { kind: "handed_off", reason, detail } : { kind: "discarded" };
}

async function recordHandoffExpert(chatId: string, expert: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("support_chats")
    .update({ handoff_expert: expert })
    .eq("id", chatId)
    .not("handed_off_at", "is", null)
    .is("handoff_expert", null);
  if (error) console.error("[support/chat-ai] storing the Handoff's Expert failed:", error.message);
}

async function insertReply(job: Job, body: string, meta: Parameters<typeof insertAiReply>[3]): Promise<number | string | null> {
  const id = await insertAiReply(job.chatId, job.messageId, body, meta);
  if (id !== null && meta.handoff && job.expert) await recordHandoffExpert(job.chatId, job.expert);
  return id;
}

const handOffOwnFailure = (job: Job, detail: string) => handOffMine(job, "failed", detail);

function gate(job: Job, rule: GateRuleId, handoff: { reason: HandoffReason; detail?: string | null; mine?: boolean }): Promise<ReplyOutcome> {
  const detail = handoff.detail === undefined ? rule : handoff.detail;
  return handoff.mine ? handOffMine(job, handoff.reason, detail) : handOff(job, handoff.reason, detail);
}

async function sendFixed(
  job: Job,
  chat: SupportChatRow,
  body: string,
  expert: string,
  handoff: { reason: HandoffReason; detail: string; summary?: string } | null,
): Promise<ReplyOutcome> {
  const id = await insertReply(job, body, { expert, model: null, input: null, output: null, handoff: handoff ?? undefined });
  if (id === null) return { kind: "discarded" };
  await postToTelegram(chat, job.messageId, id, body);
  if (!handoff) return { kind: "replied", messageId: id };
  await postHandoffNotice(job.chatId, { tries: HANDOFF_NOTICE_TRIES_IN_JOB });
  return { kind: "handed_off", reason: handoff.reason, detail: handoff.detail };
}

function flagRaisedByExpert(harness: Harness, response: { content: { type: string }[]; stop_reason: string | null }, offeredTools: string[]) {
  const uses = response.content.flatMap((b) => (b.type === "tool_use" ? [b as { type: "tool_use"; name: string; input: unknown }] : []));
  if (!stoppedCleanly({ stopReason: response.stop_reason, toolCalls: uses.map((u) => u.name), offeredTools })) return null;
  const calls = uses.filter((u) => u.name === HAND_OFF_TOOL.name).map((u) => readHandOffCall(u.input));
  const call = calls[0];
  if (!call || calls.some((c) => c === null)) return null;
  const flag = EXPERT_RAISED_FLAGS.map((id) => harness.flags[id]).find((f) => f.reason === call.reason);
  return flag ? { flag, summary: call.summary } : null;
}

const UPSET_COUNTS_AS_DISTRESS = "customer_upset" satisfies HandoffReason;

function handoffsLikeAFlag(harness: Harness): Set<HandoffReason> {
  return new Set<HandoffReason>([...Object.values(harness.flags).map((f) => f.reason), UPSET_COUNTS_AS_DISTRESS]);
}

type Verdict =
  | { kind: "paused" }
  | { kind: "flag"; flag: ChatFlag; summary: string; detail: string }
  | { kind: "health"; detail: string }
  | { kind: "order"; detail: string; fixed: boolean; clearTags: boolean }
  | { kind: "handoff"; reason: HandoffReason; detail: string | null; summary?: string; text: string | null; clearTags: boolean }
  | { kind: "pass"; text: string; needsTeam: boolean };

type Ground = { knowledge: ChatKnowledge; toolResults: string[]; trackingUrls: string[]; proven: boolean; called: string[] };

type PartRun = { expert: ChatExpert; question: string; verdict: Verdict; model: string | null; input: number; output: number; ground: Ground | null };

type Turn = {
  job: Job;
  chat: SupportChatRow;
  harness: Harness;
  client: Anthropic;
  now: Date;
  team: TeamNow | null;
  transcript: BetaMessageParam[];
  customerText: string;
  earlierTracking: string[];
  firstTwoOnly: boolean;
  signal: AbortSignal;
  deadlineAt: number;
};

function classify(
  harness: Harness,
  loop: ToolLoopResult,
  orderCheck: OrderCheck | null,
  check: Omit<CheckInput, "stopReason" | "toolCalls"> & { offeredTools: string[] },
): Verdict {
  const raised = loop.ok ? flagRaisedByExpert(harness, loop.response, check.offeredTools) : null;
  if (raised) return { kind: "flag", flag: raised.flag, summary: raised.summary, detail: orderCheck ? EXPERT_FLAG_AND_ORDER_CHECK : "expert" };
  if (orderCheck === "no_orders") return { kind: "order", detail: "orders_empty", fixed: true, clearTags: false };
  if (orderCheck === "lookup_failed") return { kind: "order", detail: "lookup_failed", fixed: false, clearTags: false };
  const forced = orderCheck === "needs_team";
  const fail = (detail: string): Verdict => ({ kind: "handoff", reason: forced ? "order_check" : "failed", detail, text: null, clearTags: false });
  if (!loop.ok) return fail(loop.detail);
  const { response } = loop;
  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  const toolUses = response.content.flatMap((b) => (b.type === "tool_use" ? [b] : []));
  const input: CheckInput = { ...check, stopReason: response.stop_reason, toolCalls: toolUses.map((b) => b.name) };

  if (toolUses.length > 0) {
    if (!stoppedCleanly(input)) return fail("stop");
    const calls = toolUses.filter((b) => b.name === HAND_OFF_TOOL.name).map((b) => readHandOffCall(b.input));
    const call = calls[0];
    if (!call || calls.some((c) => c === null)) return fail("hand_off_input");
    const reason: HandoffReason = forced ? "order_check" : call.reason;
    const flagLike = handoffsLikeAFlag(harness);
    const clearTags = flagLike.has(reason) || flagLike.has(call.reason);
    const checked = text ? checkAiReply(text, input) : null;
    if (checked && !checked.ok && checked.rule === "no_orders") return { kind: "order", detail: "no_orders", fixed: true, clearTags };
    if (checked?.ok) return { kind: "handoff", reason, detail: null, summary: call.summary, text, clearTags };
    return { kind: "handoff", reason, detail: checked && !checked.ok ? checked.rule : null, summary: call.summary, text: null, clearTags };
  }

  const checked = checkAiReply(text, input);
  if (!checked.ok && checked.rule === "claims") return { kind: "health", detail: forced ? HEALTH_AND_ORDER_CHECK : "claims" };
  if (!checked.ok && checked.rule === "no_orders") return { kind: "order", detail: "no_orders", fixed: true, clearTags: false };
  if (!checked.ok) return fail(checked.rule satisfies CheckerRuleId);
  return { kind: "pass", text, needsTeam: forced };
}

async function runPart(turn: Turn, part: RoutePart, expert: ChatExpert): Promise<PartRun> {
  const base = { expert, question: part.question, model: null, input: 0, output: 0, ground: null };
  if (expert.status === "Paused") return { ...base, verdict: { kind: "paused" } };
  const [knowledge, lookups] = await Promise.all([
    buildChatKnowledge({ sections: expert.knowledge }),
    chatLookups(turn.chat, { now: turn.now, names: expert.lookups, customerText: turn.customerText }),
  ]);
  let named: NamedOrders | null;
  try {
    named = await lookups.namedOrders();
  } catch (e) {
    console.error("[support/chat-ai] checking the named order failed:", e instanceof Error ? e.message : e);
    return { ...base, verdict: { kind: "order", detail: "lookup_failed", fixed: false, clearTags: false } };
  }
  if (named && named.missing.length > 0) return { ...base, verdict: { kind: "order", detail: "unseen_order", fixed: true, clearTags: false } };
  const { system, tools } = expertRequest(turn.harness, expert, { knowledge, lookups });
  const offeredTools = tools.map((t) => t.name);
  const loop = await runToolLoop({
    client: turn.client,
    request: {
      model: CHAT_AI_REQUEST.model,
      max_tokens: AI_REPLY_MAX_TOKENS,
      betas: [SERVER_SIDE_FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: CHAT_AI_REQUEST.effort },
      system,
      tools,
      tool_choice: { type: "auto" },
      stream: false,
    },
    messages: [
      ...turn.transcript,
      { role: "system", content: expertTurnLine(turn.harness, { now: turn.now, team: turn.team, question: part.question, firstTwoOnly: turn.firstTwoOnly }) },
    ],
    lookups,
    stopTools: [HAND_OFF_TOOL.name],
    options: { timeout: AI_REQUEST_TIMEOUT_MS, maxRetries: 1, signal: turn.signal },
  });
  const ground: Ground = {
    knowledge,
    toolResults: lookups.trace.results,
    trackingUrls: [...trackingUrlsIn(lookups.trace), ...turn.earlierTracking],
    proven: lookups.proven,
    called: lookups.trace.called,
  };
  const verdict = classify(turn.harness, loop, orderCheckNeeded(lookups.trace, named), {
    knowledge,
    toolResults: ground.toolResults,
    trackingUrls: ground.trackingUrls,
    noOrdersRule: noOrdersRuleApplies(lookups),
    offeredTools,
  });
  return {
    ...base,
    verdict,
    model: loop.ok ? loop.response.model : null,
    input: loop.ok ? loop.inputTokens : 0,
    output: loop.ok ? loop.outputTokens : 0,
    ground,
  };
}

async function sendModel(turn: Turn, body: string, meta: Parameters<typeof insertAiReply>[3], note: string | null = null): Promise<ReplyOutcome> {
  const id = await insertReply(turn.job, body, meta);
  if (id === null) return { kind: "discarded" };
  if (note) await noteAiReply(id, note);
  await postToTelegram(turn.chat, turn.job.messageId, id, body);
  if (!meta.handoff) return { kind: "replied", messageId: id };
  await postHandoffNotice(turn.job.chatId, { tries: HANDOFF_NOTICE_TRIES_IN_JOB });
  return { kind: "handed_off", reason: meta.handoff.reason, detail: meta.handoff.detail };
}

const sendOrderCheck = (turn: Turn, detail: string) =>
  sendFixed(turn.job, turn.chat, FIXED_REPLIES.order_check, fixedReplyExpert("order_check"), { reason: "order_check", detail });

function sendFlag(turn: Turn, v: Extract<Verdict, { kind: "flag" }>): Promise<ReplyOutcome> {
  turn.job.tagsFrom = null;
  return sendFixed(turn.job, turn.chat, v.flag.reply, fixedReplyExpert(v.flag.id), { reason: v.flag.reason, detail: v.detail, summary: v.summary });
}

function sendHealth(turn: Turn, detail: string): Promise<ReplyOutcome> {
  turn.job.tagsFrom = null;
  return sendFixed(turn.job, turn.chat, turn.harness.flags.health.reply, fixedReplyExpert("health"), { reason: "health_question", detail });
}

async function settleOne(turn: Turn, run: PartRun): Promise<ReplyOutcome> {
  const { job, harness } = turn;
  const v = run.verdict;
  const usage = { expert: run.expert.id, model: run.model, input: run.input, output: run.output };
  switch (v.kind) {
    case "paused":
      return handOffMine(job, "outside_knowledge", "paused");
    case "flag":
      return sendFlag(turn, v);
    case "health":
      return sendHealth(turn, v.detail);
    case "order":
      if (v.clearTags) job.tagsFrom = null;
      return v.fixed ? sendOrderCheck(turn, v.detail) : handOffMine(job, "order_check", v.detail);
    case "handoff":
      if (v.clearTags) job.tagsFrom = null;
      if (v.text === null) return handOffMine(job, v.reason, v.detail, v.summary);
      return sendModel(turn, v.text, { ...usage, handoff: { reason: v.reason, detail: null, summary: v.summary } });
    case "pass": {
      const body = turn.firstTwoOnly && !v.needsTeam ? `${v.text}\n\n${harness.lines.more_questions.reply}` : v.text;
      return sendModel(turn, body, { ...usage, handoff: v.needsTeam ? { reason: "order_check", detail: "needs_team" } : undefined });
    }
  }
}

const clearsTags = (v: Verdict) => v.kind === "flag" || v.kind === "health" || ((v.kind === "order" || v.kind === "handoff") && v.clearTags);

function orderDetail(v: Verdict): string | null {
  if (v.kind === "order") return v.detail;
  if (v.kind === "pass" && v.needsTeam) return "needs_team";
  if (v.kind === "handoff" && v.reason === "order_check") return v.detail ?? "needs_team";
  return null;
}

function orderText(v: Verdict): string | null {
  if (v.kind === "order") return v.fixed ? FIXED_REPLIES.order_check : null;
  return v.kind === "pass" ? v.text : null;
}

function partFailure(v: Verdict): { reason: HandoffReason; detail: string | null; summary?: string } {
  if (v.kind === "paused") return { reason: "outside_knowledge", detail: "paused" };
  if (v.kind === "handoff") return { reason: v.reason, detail: v.detail, summary: v.summary };
  return { reason: "failed", detail: v.kind };
}

const passText = (r: PartRun): string | null => (r.verdict.kind === "pass" ? r.verdict.text : null);

async function settleTwo(turn: Turn, runs: [PartRun, PartRun], more: boolean, intent: string): Promise<ReplyOutcome> {
  const { job } = turn;
  const [a, b] = runs;
  const spent = (extra: { input: number; output: number } | null = null) => ({
    input: a.input + b.input + (extra?.input ?? 0),
    output: a.output + b.output + (extra?.output ?? 0),
  });
  if (runs.some((r) => clearsTags(r.verdict))) job.tagsFrom = null;
  const orderRun = runs.find((r) => orderDetail(r.verdict) !== null);
  if (turn.signal.aborted) {
    for (const r of runs) {
      if (r.verdict.kind !== "flag") continue;
      job.expert = r.expert.id;
      return handOffMine(job, r.verdict.flag.reason, `${r.verdict.detail}${AFTER_DEADLINE}`, r.verdict.summary);
    }
    for (const r of runs) {
      if (r.verdict.kind !== "health") continue;
      job.expert = r.expert.id;
      return handOffMine(job, "health_question", `${orderRun ? HEALTH_AND_ORDER_CHECK : r.verdict.detail}${AFTER_DEADLINE}`);
    }
    job.expert = (runs.find((r) => r.verdict.kind === "handoff" && r.verdict.detail === "deadline") ?? a).expert.id;
    return handOffMine(job, "failed", "deadline");
  }

  for (const r of runs) {
    if (r.verdict.kind !== "flag") continue;
    job.expert = r.expert.id;
    return sendFlag(turn, r.verdict);
  }
  for (const r of runs) {
    if (r.verdict.kind !== "health") continue;
    job.expert = r.expert.id;
    return sendHealth(turn, orderRun ? HEALTH_AND_ORDER_CHECK : r.verdict.detail);
  }

  if (orderRun) {
    const other = orderRun === a ? b : a;
    job.expert = orderRun.expert.id;
    const otherText = passText(other);
    const ownText = orderText(orderRun.verdict);
    const orderWhy = orderDetail(orderRun.verdict) ?? "needs_team";
    const otherFailure = otherText === null ? partFailure(other.verdict) : null;
    const why = otherFailure?.detail && isCheckerRule(otherFailure.detail) ? withDiscard(orderWhy, other.expert.id, otherFailure.detail) : orderWhy;
    const handoff = {
      reason: "order_check" as const,
      detail: otherText === null ? openPartDetail(other.question, why) : orderWhy,
      summary: (orderRun.verdict.kind === "handoff" ? orderRun.verdict.summary : undefined) ?? (otherText === null ? partFailure(other.verdict).summary : undefined),
    };
    if (otherText === null && ownText === null) return handOffMine(job, "order_check", handoff.detail, handoff.summary);
    if (otherText === null && ownText === FIXED_REPLIES.order_check) {
      return sendFixed(job, turn.chat, FIXED_REPLIES.order_check, fixedReplyExpert("order_check"), handoff);
    }
    const body = [otherText, ownText].filter((t): t is string => t !== null).join("\n\n");
    const models = [other, orderRun].filter((r) => passText(r) !== null);
    const expert = runs.filter((r) => models.includes(r)).map((r) => r.expert.id).join("+");
    return sendModel(turn, body, { expert, model: models[0].model, ...spent(), handoff }, models.length > 1 ? COMPOSER_FALLBACK_NOTE : null);
  }

  const passed = runs.filter((r) => passText(r) !== null);
  if (passed.length === 0) {
    job.expert = a.expert.id;
    const why = partFailure(a.verdict);
    return handOffMine(job, why.reason, why.detail, why.summary);
  }
  if (passed.length === 1) {
    const ok = passed[0];
    const open = ok === a ? b : a;
    job.expert = open.expert.id;
    const why = partFailure(open.verdict);
    return sendModel(turn, passText(ok)!, {
      expert: ok.expert.id,
      model: ok.model,
      ...spent(),
      handoff: { reason: why.reason, detail: openPartDetail(open.question, why.detail), summary: why.summary },
    });
  }

  job.expert = `${a.expert.id}+${b.expert.id}`;
  const answers = [passText(a)!, passText(b)!] as const;
  const composed: ComposeResult =
    turn.deadlineAt - Date.now() < COMPOSER_TIMEOUT_MS
      ? { ok: false, detail: "composer_deadline", usage: null }
      : await composeReply({ client: turn.client, harness: turn.harness, message: turn.customerText, intent, answers, signal: turn.signal });
  if (turn.signal.aborted) return handOffMine(job, "failed", "deadline");
  const ga = a.ground!;
  const gb = b.ground!;
  const checked = composed.ok
    ? checkAiReply(composed.text, {
        stopReason: "end_turn",
        knowledge: { text: `${ga.knowledge.text}\n\n${gb.knowledge.text}`, links: [...ga.knowledge.links, ...gb.knowledge.links] },
        toolResults: [...ga.toolResults, ...gb.toolResults],
        trackingUrls: [...ga.trackingUrls, ...gb.trackingUrls],
        noOrdersRule: (ga.proven || gb.proven) && ![...ga.called, ...gb.called].includes("my_orders"),
        maxChars: COMPOSED_REPLY_MAX_CHARS,
        answers,
      })
    : null;
  const used = composed.ok && checked?.ok ? composed : null;
  if (!used) console.info("[support/chat-ai] the Composer's reply was not used:", composed.ok ? (checked && !checked.ok ? checked.rule : "?") : composed.detail);
  const merged = used ? used.text : `${answers[0]}\n\n${answers[1]}`;
  const body = more ? `${merged}\n\n${turn.harness.lines.more_questions.reply}` : merged;
  return sendModel(
    turn,
    body,
    { expert: job.expert, model: used ? used.model : a.model, ...spent(composed.usage) },
    used ? null : COMPOSER_FALLBACK_NOTE,
  );
}

async function answer(job: Job): Promise<ReplyOutcome> {
  const { chatId, messageId, deps } = job;
  const chat = await loadChat(chatId);
  if (!isMine(chat, messageId)) return { kind: "not_claimed" };
  const now = freshNow(deps);

  const read = await readChatAiSettings();
  if (!read.ok || !read.settings.enabled) return gate(job, "switched_off", { reason: "switched_off", detail: read.ok ? null : "settings_unread" });
  const settings = read.settings;

  const counts = await aiRowCount(chatId);
  if (counts.ai >= settings.repliesPerChat) return gate(job, "replies_per_chat", { reason: "cap_reached" });
  if (counts.all >= CHAT_MAX_MESSAGES - 2) return gate(job, "chat_full", { reason: "cap_reached" });

  const [siteOver, emailOver] = await Promise.all([
    rateLimitExceeded({ bucket: AI_DAY_BUCKET, key: "all", windowMs: DAY_MS, max: settings.attemptsPerDay }),
    rateLimitExceeded({
      bucket: AI_DAY_BUCKET,
      key: chat.email.trim().toLowerCase(),
      windowMs: DAY_MS,
      max: settings.attemptsPerEmailPerDay,
    }),
  ]);
  if (siteOver) return gate(job, "attempts_per_day", { reason: "cap_reached" });
  if (emailOver) return gate(job, "attempts_per_email", { reason: "cap_reached" });

  const client = deps.client !== undefined ? deps.client : await claudeClient();
  if (!client) return gate(job, "not_configured", { reason: "failed" });

  const harness = readChatHarness();
  if (!harness.ok) return gate(job, "harness", { reason: "failed", mine: true });
  const messages = await readMessages(chatId);
  const deadlineAt = job.started + (deps.deadlineMs ?? AI_REPLY_DEADLINE_MS);
  const turn = await routeTurn({
    client,
    harness,
    chatId,
    answers: messageId,
    transcript: transcriptMessages(messages, messageId, ROUTER_MAX_MESSAGES),
    deadlineAt,
  });
  job.tagsFrom = turn.tagsFrom ?? null;
  if (turn.kind === "failed") return handOffOwnFailure(job, turn.detail);
  if (turn.kind === "clarify_again") return handOffMine(job, "outside_knowledge", "clarify_again");
  if (turn.kind === "clarify") return sendFixed(job, chat, harness.lines.clarify.reply, fixedReplyExpert("clarify"), null);
  if (turn.kind === "fixed") {
    const flag = harness.flags[turn.flag];
    job.expert = fixedReplyExpert(flag.id);
    return sendFixed(job, chat, flag.reply, fixedReplyExpert(flag.id), { reason: flag.reason, detail: ROUTER_FLAG_DETAIL });
  }
  const parts = turn.parts.map((part) => ({ part, expert: expertById(harness, part.expert) }));
  if (parts.some((p) => !p.expert)) return handOffOwnFailure(job, "router_parts");
  const experts = parts.map((p) => p.expert as ChatExpert);
  job.expert = experts.map((e) => e.id).join("+");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(0, deadlineAt - Date.now()));
  try {
    const ctx: Turn = {
      job,
      chat,
      harness,
      client,
      now,
      team: await teamNow(now),
      transcript: transcriptMessages(messages, messageId),
      customerText: messages.find((m) => String(m.id) === String(messageId))?.body ?? "",
      earlierTracking: messages.filter((m) => m.sender === "ai").flatMap((m) => aiTrackingLinks(m.body)),
      firstTwoOnly: turn.more && parts.length === 1,
      signal: controller.signal,
      deadlineAt,
    };
    const runs = await Promise.all(parts.map((p, i) => runPart(ctx, p.part, experts[i])));
    if (runs.length === 1) return await settleOne(ctx, runs[0]);
    return await settleTwo(ctx, [runs[0], runs[1]], turn.more, turn.intent);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export async function replyToCustomer(chatId: string, messageId: number | string, deps: ReplyDeps = {}): Promise<ReplyOutcome> {
  const job: Job = { chatId, messageId, deps, started: Date.now(), tagsFrom: null, expert: null };
  let pendingKept = false;
  let outcome: ReplyOutcome | null = null;
  try {
    outcome = await answer(job);
    return outcome;
  } catch (err) {
    console.error("[support/chat-ai] the reply job failed:", err instanceof Error ? err.message : err);
    try {
      outcome = await handOffOwnFailure(job, "job_error");
      return outcome;
    } catch (e) {
      console.error("[support/chat-ai] handing off after a failure failed; the stale sweep will:", e instanceof Error ? e.message : e);
      pendingKept = true;
      return { kind: "left_for_the_stale_sweep" };
    }
  } finally {
    if (job.tagsFrom && (outcome?.kind === "replied" || outcome?.kind === "handed_off")) await tagCustomerMessage(chatId, messageId, job.tagsFrom);
    if (!pendingKept) await releaseIfMine(chatId, messageId);
    await settleLeave(chatId).catch((e) => console.error("[support/chat-ai] settling the leave failed:", e instanceof Error ? e.message : e));
  }
}
