import type Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam, BetaTextBlockParam, BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import { CHAT_AI_REQUEST } from "@/lib/ai/chat-settings";
import { claudeClient, SERVER_SIDE_FALLBACK_BETA } from "@/lib/ai/claude";
import { readChatAiSettings } from "@/lib/ai/settings";
import { rateLimitExceeded } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/server";
import { replyInGroup } from "@/lib/telegram/bot-api";
import { aiReplyAsPlainText } from "./ai-reply-text";
import {
  CHAT_MAX_MESSAGES,
  EXPERT_FLAG_AND_ORDER_CHECK,
  HEALTH_AND_ORDER_CHECK,
  cleanHandoffSummary,
  HANDOFF_NOTICE_TRIES_IN_JOB,
  handOffChat,
  postHandoffNotice,
  loadChat,
  readMessages,
  setTelegramId,
  settleLeave,
  type ChatMessageView,
  type HandoffReason,
  type SupportChatRow,
} from "./chat";
import { checkAiReply, stoppedCleanly, type CheckerRuleId } from "./chat-checker";
import { expertById, readChatHarness, type ChatExpert, type ChatHarness } from "./chat-experts";
import { FIXED_REPLIES, fixedReplyExpert, type FlagId } from "./chat-fixed-replies";
import { ROUTER_FLAG_DETAIL } from "./chat-figures";
import type { GateRuleId } from "./chat-gate";
import { chatLookups, noOrdersRuleApplies, orderCheckNeeded, trackingUrlsIn, type ChatLookups, type NamedOrders } from "./chat-lookups";
import { runToolLoop, type ToolLoopResult } from "./chat-tool-loop";
import { buildChatKnowledge, type ChatKnowledge } from "./chat-knowledge";
import { uncoveredTopics } from "./chat-knowledge-coverage";
import { renderAiReply } from "./chat-notices";
import { ROUTER_MAX_MESSAGES, routeTurn, tagCustomerMessage, type Route } from "./chat-router";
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

const SECOND_PART: { reason: HandoffReason; detail: string } = { reason: "other", detail: "second_part" };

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
  const turn = await routeTurn({
    client,
    harness,
    chatId,
    answers: messageId,
    transcript: transcriptMessages(messages, messageId, ROUTER_MAX_MESSAGES),
    deadlineAt: job.started + (deps.deadlineMs ?? AI_REPLY_DEADLINE_MS),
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
  const expert = expertById(harness, turn.expert);
  if (!expert) return handOffOwnFailure(job, "router_parts");
  job.expert = expert.id;
  if (expert.status === "Paused") return handOffMine(job, "outside_knowledge", "paused");
  const transcript = transcriptMessages(messages, messageId);
  const customerText = messages.find((m) => String(m.id) === String(messageId))?.body ?? "";
  const [knowledge, team, lookups] = await Promise.all([
    buildChatKnowledge({ sections: expert.knowledge }),
    teamNow(now),
    chatLookups(chat, { now, names: expert.lookups, customerText }),
  ]);
  const handOffOrderCheck = (detail: string) => handOffMine(job, "order_check", detail);
  const orderCheckReply = (detail: string) =>
    sendFixed(job, chat, FIXED_REPLIES.order_check, fixedReplyExpert("order_check"), { reason: "order_check", detail });
  let named: NamedOrders | null;
  try {
    named = await lookups.namedOrders();
  } catch (e) {
    console.error("[support/chat-ai] checking the named order failed:", e instanceof Error ? e.message : e);
    return handOffOrderCheck("lookup_failed");
  }
  if (named && named.missing.length > 0) return orderCheckReply("unseen_order");
  const { system, tools } = expertRequest(harness, expert, { knowledge, lookups });
  const offeredTools = tools.map((t) => t.name);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(0, job.started + (deps.deadlineMs ?? AI_REPLY_DEADLINE_MS) - Date.now()));
  let loop: ToolLoopResult;
  try {
    loop = await runToolLoop({
      client,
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
        ...transcript,
        { role: "system", content: expertTurnLine(harness, { now, team, question: turn.question, firstTwoOnly: turn.firstTwoOnly }) },
      ],
      lookups,
      stopTools: [HAND_OFF_TOOL.name],
      options: { timeout: AI_REQUEST_TIMEOUT_MS, maxRetries: 1, signal: controller.signal },
    });
  } finally {
    clearTimeout(timer);
  }
  const orderCheck = orderCheckNeeded(lookups.trace, named);
  const raised = loop.ok ? flagRaisedByExpert(harness, loop.response, offeredTools) : null;
  if (raised) {
    job.tagsFrom = null;
    return sendFixed(job, chat, raised.flag.reply, fixedReplyExpert(raised.flag.id), {
      reason: raised.flag.reason,
      detail: orderCheck ? EXPERT_FLAG_AND_ORDER_CHECK : "expert",
      summary: raised.summary,
    });
  }
  if (orderCheck === "no_orders") return orderCheckReply("orders_empty");
  if (orderCheck === "lookup_failed") return handOffOrderCheck("lookup_failed");
  const forced: HandoffReason | null = orderCheck === "needs_team" ? "order_check" : null;
  const fail = (detail: string): Promise<ReplyOutcome> => (forced ? handOffOrderCheck(detail) : handOffOwnFailure(job, detail));
  if (!loop.ok) return fail(loop.detail);
  const { response } = loop;
  const noOrdersReply = () => orderCheckReply("no_orders");

  const text = response.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  const toolUses = response.content.flatMap((b) => (b.type === "tool_use" ? [b] : []));
  const toolCalls = toolUses.map((b) => b.name);
  const usage = { input: loop.inputTokens, output: loop.outputTokens };
  const checkInput = {
    stopReason: response.stop_reason,
    knowledge,
    toolResults: lookups.trace.results,
    trackingUrls: trackingUrlsIn(lookups.trace),
    noOrdersRule: noOrdersRuleApplies(lookups),
    toolCalls,
    offeredTools,
  };

  if (toolUses.length > 0) {
    if (!stoppedCleanly({ stopReason: response.stop_reason, toolCalls, offeredTools })) return fail("stop");
    const calls = toolUses.filter((b) => b.name === HAND_OFF_TOOL.name).map((b) => readHandOffCall(b.input));
    const call = calls[0];
    if (!call || calls.some((c) => c === null)) return fail("hand_off_input");
    const reason = forced ?? call.reason;
    const flagLike = handoffsLikeAFlag(harness);
    if (flagLike.has(reason) || flagLike.has(call.reason)) job.tagsFrom = null;
    const checkedText = text ? checkAiReply(text, checkInput) : null;
    if (checkedText && !checkedText.ok && checkedText.rule === "no_orders") return noOrdersReply();
    if (checkedText?.ok) {
      const id = await insertReply(job, text, {
        expert: expert.id,
        model: response.model,
        input: usage.input,
        output: usage.output,
        handoff: { reason, detail: null, summary: call.summary },
      });
      if (id === null) return { kind: "discarded" };
      await postToTelegram(chat, messageId, id, text);
      await postHandoffNotice(chatId, { tries: HANDOFF_NOTICE_TRIES_IN_JOB });
      return { kind: "handed_off", reason, detail: null };
    }
    return handOffMine(job, reason, checkedText && !checkedText.ok ? checkedText.rule : null, call.summary);
  }

  const checked = checkAiReply(text, checkInput);

  if (!checked.ok && checked.rule === "claims") {
    job.tagsFrom = null;
    return sendFixed(job, chat, harness.flags.health.reply, fixedReplyExpert("health"), {
      reason: "health_question",
      detail: forced ? HEALTH_AND_ORDER_CHECK : "claims",
    });
  }
  if (!checked.ok && checked.rule === "no_orders") return noOrdersReply();
  if (!checked.ok) return fail(checked.rule satisfies CheckerRuleId);
  const body = turn.firstTwoOnly && !forced ? `${text}\n\n${harness.lines.more_questions.reply}` : text;
  const handoff = forced ? { reason: forced, detail: orderCheck } : turn.secondPart ? SECOND_PART : undefined;
  const id = await insertReply(job, body, {
    expert: expert.id,
    model: response.model,
    input: usage.input,
    output: usage.output,
    handoff,
  });
  if (id === null) return { kind: "discarded" };
  await postToTelegram(chat, messageId, id, body);
  if (handoff) {
    await postHandoffNotice(chatId, { tries: HANDOFF_NOTICE_TRIES_IN_JOB });
    return { kind: "handed_off", reason: handoff.reason, detail: handoff.detail };
  }
  return { kind: "replied", messageId: id };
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
