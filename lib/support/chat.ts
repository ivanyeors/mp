import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/server";
import { escapeLikePattern } from "@/lib/supabase/like-pattern";
import { sendChatTranscript, type TranscriptHandoff, type TranscriptReason } from "@/lib/email/support-chat";
import { replyInGroup, sendGroupMessage } from "@/lib/telegram/bot-api";
import { claudeConfigured } from "@/lib/ai/claude";
import { readChatAiSettings } from "@/lib/ai/settings";
import { RECENT_TEAM_CHAT_DAYS } from "@/lib/ai/chat-settings";
import {
  chatRef,
  renderChatEndedNote,
  renderChatFollowUp,
  renderChatRootNotice,
  renderCustomerBackNote,
  renderHandoffNotice,
  renderHandoffReminder,
  renderUnansweredHandoffs,
} from "./chat-notices";
import type { TeamNow } from "./team-hours";
import { teamNow } from "./team-now";
import { chatHandlerAtStart } from "./chat-ai-rollout";
import { harnessState, readChatHarness } from "./chat-experts";
import { maskSensitive } from "./mask";
import { linkedCustomerId } from "./chat-lookups";
import { aiTrackingLinks } from "./ai-reply-links";

export const CHAT_MESSAGE_MAX_CHARS = 2000;
export const STAFF_MESSAGE_MAX_CHARS = 4000;
export const CHAT_MAX_MESSAGES = 200;
export const PRESENCE_WINDOW_MS = 90_000;
const TOUCH_EVERY_MS = 20_000;
export const STALE_AI_REPLY_MS = 90_000;
export const HANDOFF_NOTICE_UNPOSTED_MS = 60_000;
export const HANDOFF_NOTICE_LEASE_MS = 30_000;
export const HANDOFF_NOTICE_TRIES_IN_JOB = 2;
export const HANDOFF_REMINDER_MS = 10 * 60_000;
export const CUSTOMER_BACK_MS = 6 * 60 * 60_000;
export const HANDOFF_SUMMARY_MAX_CHARS = 500;
export const HEALTH_AND_ORDER_CHECK = "claims+order_check";
export const EXPERT_FLAG_AND_ORDER_CHECK = "expert+order_check";
export const OPEN_PART_DETAIL = "open: ";
export const AFTER_DEADLINE = "+deadline";
export const HANDOFF_DETAIL_MAX_CHARS = 200;
export const DISCARDED_DETAIL = "discarded: ";

export type SupportChatRow = {
  id: string;
  token_hash: string;
  customer_id: string | null;
  auth_user_id: string | null;
  name: string | null;
  email: string;
  status: "open" | "ended";
  preview: string;
  telegram_root_message_id: number | null;
  created_at: string;
  last_message_at: string;
  last_seen_at: string | null;
  left_at: string | null;
  ended_at: string | null;
  transcript_emailed_at: string | null;
  transcript_message_count: number;
  handler: ChatHandler;
  ai_pending_message_id: number | string | null;
  ai_pending_at: string | null;
  handoff_reason: HandoffReason | null;
  handed_off_at: string | null;
  handoff_detail: string | null;
  handoff_summary: string | null;
  handoff_telegram_message_id: number | null;
  handoff_posted_at: string | null;
  handoff_notice_claimed_at: string | null;
  handoff_reminded_at: string | null;
  team_replied_at: string | null;
  ai_intent: string | null;
  email_proven_at: string | null;
};

export const HANDOFF_REASONS = [
  "customer_asked",
  "staff_replied",
  "switched_off",
  "cap_reached",
  "failed",
  "outside_knowledge",
  "needs_action",
  "customer_upset",
  "order_check",
  "health_question",
  "privacy_request",
  "distress",
  "other_language",
  "other",
] as const;

export type HandoffReason = (typeof HANDOFF_REASONS)[number];

const CHAT_COLUMNS =
  "id,token_hash,customer_id,auth_user_id,name,email,status,preview,telegram_root_message_id,created_at,last_message_at,last_seen_at,left_at,ended_at,transcript_emailed_at,transcript_message_count,handler,ai_pending_message_id,ai_pending_at,handoff_reason,handed_off_at,handoff_detail,handoff_summary,handoff_telegram_message_id,handoff_posted_at,handoff_notice_claimed_at,handoff_reminded_at,team_replied_at,email_proven_at,ai_intent";
const MESSAGE_COLUMNS = "id,chat_id,sender,body,staff_name,telegram_message_id,created_at,ai_model,ai_customer_mark";

export type ChatSender = "customer" | "staff" | "ai";
export type ChatHandler = "ai" | "team";

export type ChatMessageView = {
  id: string;
  sender: ChatSender;
  body: string;
  staffName: string | null;
  createdAt: string;
  trackingLinks?: string[];
  aiMark?: AiCustomerMark;
};

export type AiCustomerMark = "none" | "unhelpful";

export type ChatView = {
  id: string;
  ref: string;
  status: "open" | "ended";
  name: string | null;
  email: string;
  hasAccount: boolean;
  createdAt: string;
  endedAt: string | null;
  handler: ChatHandler;
  aiTyping: boolean;
  handoffReason: HandoffReason | null;
  handedOffAt: string | null;
  handoffUnposted: boolean;
};

export type ChatSummary = ChatView & { preview: string; lastMessageAt: string };

export type ChatCustomer = { customerId: string; authUserId: string; email: string; name: string | null };

type MessageRow = {
  id: number | string;
  chat_id: string;
  sender: ChatSender;
  body: string;
  staff_name: string | null;
  telegram_message_id: number | null;
  created_at: string;
  ai_model?: string | null;
  ai_customer_mark?: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function hashChatToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newChatToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashChatToken(token) };
}

export type ChatAccess = { token?: string | null; authUserId?: string | null };

export function canAccessChat(chat: Pick<SupportChatRow, "token_hash" | "auth_user_id">, access: ChatAccess): boolean {
  if (access.authUserId && chat.auth_user_id === access.authUserId) return true;
  if (!access.token) return false;
  const given = Buffer.from(hashChatToken(access.token), "hex");
  const stored = Buffer.from(chat.token_hash, "hex");
  return given.length === stored.length && timingSafeEqual(given, stored);
}

export function aiReplyPending(chat: Pick<SupportChatRow, "ai_pending_at">, now: Date = new Date()): boolean {
  return chat.ai_pending_at !== null && now.getTime() - Date.parse(chat.ai_pending_at) < STALE_AI_REPLY_MS;
}

export function toChatView(chat: SupportChatRow, now: Date = new Date()): ChatView {
  return {
    id: chat.id,
    ref: chatRef(chat.id),
    status: chat.status,
    name: chat.name,
    email: chat.email,
    hasAccount: chat.auth_user_id !== null,
    createdAt: chat.created_at,
    endedAt: chat.ended_at,
    handler: chat.handler,
    aiTyping: chat.handler === "ai" && chat.status === "open" && aiReplyPending(chat, now),
    handoffReason: chat.handoff_reason,
    handedOffAt: chat.handed_off_at,
    handoffUnposted:
      noticeOwed(chat) && now.getTime() - Date.parse(chat.handed_off_at as string) > HANDOFF_NOTICE_UNPOSTED_MS,
  };
}

function toMessageView(row: MessageRow): ChatMessageView {
  const view: ChatMessageView = {
    id: String(row.id),
    sender: row.sender,
    body: row.body,
    staffName: row.staff_name,
    createdAt: row.created_at,
  };
  const tracking = row.sender === "ai" ? aiTrackingLinks(row.body) : [];
  if (tracking.length) view.trackingLinks = tracking;
  if (row.sender === "ai" && row.ai_model) view.aiMark = row.ai_customer_mark === "unhelpful" ? "unhelpful" : "none";
  return view;
}

export function isCustomerPresent(chat: SupportChatRow, now: Date = new Date()): boolean {
  if (chat.status !== "open" || chat.left_at || !chat.last_seen_at) return false;
  return now.getTime() - Date.parse(chat.last_seen_at) < PRESENCE_WINDOW_MS;
}

export async function loadChat(id: string): Promise<SupportChatRow | null> {
  if (!UUID.test(id)) return null;
  const { data, error } = await supabaseAdmin().from("support_chats").select(CHAT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`support chat read failed: ${error.message}`);
  return (data as SupportChatRow | null) ?? null;
}

export async function readMessages(chatId: string): Promise<ChatMessageView[]> {
  const { data, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .select(MESSAGE_COLUMNS)
    .eq("chat_id", chatId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(`support chat messages read failed: ${error.message}`);
  return ((data ?? []) as MessageRow[]).map(toMessageView);
}

export async function countMessages(chatId: string): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("chat_id", chatId);
  if (error) throw new Error(`support chat count failed: ${error.message}`);
  return count ?? 0;
}

async function updateChat(id: string, patch: Partial<SupportChatRow>): Promise<SupportChatRow> {
  const { data, error } = await supabaseAdmin()
    .from("support_chats")
    .update(patch)
    .eq("id", id)
    .select(CHAT_COLUMNS)
    .single();
  if (error) throw new Error(`support chat update failed: ${error.message}`);
  return data as SupportChatRow;
}

async function insertMessage(row: Omit<MessageRow, "id">): Promise<MessageRow> {
  const { data, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .insert(row)
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) {
    const err = new Error(`support chat message insert failed: ${error.message}`) as Error & { code?: string };
    err.code = (error as { code?: string }).code;
    throw err;
  }
  return data as MessageRow;
}

export async function setTelegramId(messageId: number | string, telegramMessageId: number): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("support_chat_messages")
    .update({ telegram_message_id: telegramMessageId })
    .eq("id", messageId);
  if (error) console.error("[support/chat] storing the Telegram id failed:", error.message);
}

async function postCustomerMessage(
  chat: SupportChatRow,
  message: MessageRow,
): Promise<{ delivered: boolean; rootId: number | null }> {
  let text: string;
  if (chat.telegram_root_message_id) {
    text = renderChatFollowUp(chat, message.body);
  } else {
    const earlier = (await readMessages(chat.id)).filter((m) => m.sender === "customer").map((m) => m.body);
    text = renderChatRootNotice(chat, earlier.length ? earlier : [message.body]);
  }
  const sent = await sendGroupMessage(text, undefined, {
    replyToMessageId: chat.telegram_root_message_id ?? undefined,
  });
  if (!sent.ok) {
    console.error("[support/chat] telegram failed:", sent.error);
    return { delivered: false, rootId: null };
  }
  await setTelegramId(message.id, sent.messageId);
  return { delivered: true, rootId: chat.telegram_root_message_id ? null : sent.messageId };
}

async function noteInGroup(chat: SupportChatRow, text: string): Promise<number | null> {
  if (!chat.telegram_root_message_id) return null;
  return replyInGroup(text, chat.telegram_root_message_id);
}

type TelegramNoteKind = "reminder" | "customer_back" | "morning_list";

async function rememberTelegramNote(telegramMessageId: number, chatId: string | null, kind: TelegramNoteKind): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("support_chat_telegram_notes")
    .insert({ telegram_message_id: telegramMessageId, chat_id: chatId, kind });
  if (error) console.error(`[support/chat] storing the ${kind} note's Telegram id failed; replies to it won't reach the chat:`, error.message);
}

export async function isMorningListMessage(telegramMessageId: number): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("support_chat_telegram_notes")
    .select("kind")
    .eq("telegram_message_id", telegramMessageId)
    .maybeSingle();
  if (error) throw new Error(`support chat note lookup failed: ${error.message}`);
  return (data as { kind: TelegramNoteKind } | null)?.kind === "morning_list";
}

function clean(value: string | null | undefined, max: number): string | null {
  const v = value?.trim();
  return v ? v.slice(0, max) : null;
}

async function hadRecentTeamChat(email: string, now: string): Promise<boolean> {
  const since = new Date(Date.parse(now) - RECENT_TEAM_CHAT_DAYS * 86_400_000).toISOString();
  const { data, error } = await supabaseAdmin()
    .from("support_chats")
    .select("id")
    .ilike("email", escapeLikePattern(email))
    .eq("handler", "team")
    .not("team_replied_at", "is", null)
    .gte("last_message_at", since)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

async function handlerAtStart(chatId: string, email: string, now: string): Promise<ChatHandler> {
  const read = await readChatAiSettings();
  if (!read.ok || !read.settings.enabled) return "team";
  try {
    const likeCannotMatchOwnRow = email.includes("*");
    const [configured, recentTeamChat] = await Promise.all([
      claudeConfigured(),
      likeCannotMatchOwnRow || hadRecentTeamChat(email, now),
    ]);
    return chatHandlerAtStart(read.settings, {
      chatId,
      email,
      claudeConfigured: configured,
      recentTeamChat,
      harness: harnessState(readChatHarness()),
    });
  } catch (e) {
    console.error("[support/chat] deciding the handler failed:", e instanceof Error ? e.message : e);
    return "team";
  }
}

export async function startChat(
  input: { body: string; name?: string | null; now?: Date } & (
    | { customer: ChatCustomer; verifiedEmail?: undefined }
    | { customer?: undefined; verifiedEmail: string; emailProven?: boolean }
  ),
): Promise<{ chat: SupportChatRow; token: string; message: ChatMessageView; delivered: boolean }> {
  const now = (input.now ?? new Date()).toISOString();
  const body = maskSensitive(input.body.trim().slice(0, CHAT_MESSAGE_MAX_CHARS));
  const { token, tokenHash } = newChatToken();
  const customer = input.customer ?? null;
  const email = customer?.email ?? clean(input.verifiedEmail, 320);
  if (!email) throw new Error("a support chat needs a verified email");
  const id = randomUUID();
  const [handler, customerId] = await Promise.all([
    handlerAtStart(id, email, now),
    customer ? customer.customerId : linkedCustomerId(email),
  ]);
  const emailProven = customer ? true : "emailProven" in input && input.emailProven === true;

  const { data, error } = await supabaseAdmin()
    .from("support_chats")
    .insert({
      id,
      token_hash: tokenHash,
      customer_id: customerId,
      auth_user_id: customer?.authUserId ?? null,
      name: clean(input.name, 200) ?? customer?.name ?? null,
      email,
      status: "open",
      preview: body.replace(/\s+/g, " ").slice(0, 200),
      telegram_root_message_id: null,
      created_at: now,
      last_message_at: now,
      last_seen_at: now,
      left_at: null,
      ended_at: null,
      transcript_emailed_at: null,
      transcript_message_count: 0,
      handler,
      ai_pending_message_id: null,
      ai_pending_at: null,
      handoff_reason: null,
      handed_off_at: null,
      handoff_summary: null,
      handoff_telegram_message_id: null,
      handoff_posted_at: null,
      handoff_notice_claimed_at: null,
      handoff_reminded_at: null,
      team_replied_at: null,
      ai_intent: null,
      email_proven_at: emailProven ? now : null,
    })
    .select(CHAT_COLUMNS)
    .single();
  if (error) throw new Error(`support chat insert failed: ${error.message}`);
  let chat = data as SupportChatRow;

  const message = await insertMessage({
    chat_id: chat.id,
    sender: "customer",
    body,
    staff_name: null,
    telegram_message_id: null,
    created_at: now,
  });
  const { delivered, rootId } = await postCustomerMessage(chat, message);
  if (rootId) chat = await updateChat(chat.id, { telegram_root_message_id: rootId });
  return { chat, token, message: toMessageView(message), delivered };
}

export type AddMessageResult =
  | { ok: true; chat: SupportChatRow; message: ChatMessageView; delivered: boolean }
  | { ok: false; reason: "ended" | "full" };

export async function addCustomerMessage(chat: SupportChatRow, text: string, now: Date = new Date()): Promise<AddMessageResult> {
  if (chat.status === "ended") return { ok: false, reason: "ended" };
  if ((await countMessages(chat.id)) >= CHAT_MAX_MESSAGES) return { ok: false, reason: "full" };
  const at = now.toISOString();
  const message = await insertMessage({
    chat_id: chat.id,
    sender: "customer",
    body: maskSensitive(text.trim().slice(0, CHAT_MESSAGE_MAX_CHARS)),
    staff_name: null,
    telegram_message_id: null,
    created_at: at,
  });
  const { delivered, rootId } = await postCustomerMessage(chat, message);
  if (chat.handler === "team" && now.getTime() - Date.parse(chat.last_message_at) > CUSTOMER_BACK_MS) {
    try {
      const sent = await noteInGroup(chat, renderCustomerBackNote(chat));
      if (sent !== null) await rememberTelegramNote(sent, chat.id, "customer_back");
    } catch (err) {
      console.error("[support/chat] the customer-is-back note failed:", err instanceof Error ? err.message : err);
    }
  }
  const updated = await updateChat(chat.id, {
    last_message_at: at,
    last_seen_at: at,
    left_at: null,
    ...(rootId ? { telegram_root_message_id: rootId } : {}),
  });
  return { ok: true, chat: updated, message: toMessageView(message), delivered };
}

export async function handOffChat(
  chatId: string,
  reason: HandoffReason,
  opts: { detail?: string | null; now?: Date; ifPending?: number | string; summary?: string | null; expert?: string | null } = {},
): Promise<boolean> {
  const now = opts.now ?? new Date();
  let update = supabaseAdmin()
    .from("support_chats")
    .update({
      handler: "team",
      handoff_reason: reason,
      handed_off_at: now.toISOString(),
      handoff_detail: opts.detail ?? null,
      handoff_summary: opts.summary ? cleanHandoffSummary(opts.summary) : null,
      handoff_expert: opts.expert ?? null,
      ai_pending_message_id: null,
      ai_pending_at: null,
    })
    .eq("id", chatId)
    .eq("handler", "ai")
    .eq("status", "open");
  if (opts.ifPending !== undefined) update = update.eq("ai_pending_message_id", opts.ifPending);
  const { data, error } = await update.select("id");
  if (error) throw new Error(`support chat handoff failed: ${error.message}`);
  const moved = (data ?? []).length > 0;
  if (moved && reason !== "staff_replied") await postHandoffNotice(chatId, { tries: HANDOFF_NOTICE_TRIES_IN_JOB });
  return moved;
}

const LINK_IN_TEXT = /\[([^\]]*)\]\([^)]*\)/g;
const WEB_ADDRESS_IN_TEXT = /(?:\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.)\S*/gi;
const EMAIL_OR_DOMAIN_IN_TEXT = /([\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+)|(?<![a-z0-9-])(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?(?![\w@-])/gi;

export function cleanHandoffSummary(summary: string): string | null {
  const text = maskSensitive(
    summary
      .replace(LINK_IN_TEXT, "$1")
      .replace(WEB_ADDRESS_IN_TEXT, "")
      .replace(EMAIL_OR_DOMAIN_IN_TEXT, (_, email: string | undefined) => email ?? ""),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim()
    .slice(0, HANDOFF_SUMMARY_MAX_CHARS)
    .trim();
  return text || null;
}

export function openPartDetail(question: string, why: string | null): string {
  const text = (cleanHandoffSummary(question) ?? "").replace(/\s+/g, " ");
  return `${why ? `${why}; ` : ""}${OPEN_PART_DETAIL}${text}`.slice(0, HANDOFF_DETAIL_MAX_CHARS).trim();
}

export function openPartOf(detail: string | null): { why: string | null; question: string | null } {
  const at = detail?.indexOf(OPEN_PART_DETAIL) ?? -1;
  if (!detail || at < 0) return { why: detail, question: null };
  return { why: at > 0 ? detail.slice(0, at).replace(/;\s*$/, "") : null, question: detail.slice(at + OPEN_PART_DETAIL.length) || null };
}

export function withoutDeadline(why: string | null): string | null {
  return why?.endsWith(AFTER_DEADLINE) ? why.slice(0, -AFTER_DEADLINE.length) : why;
}

export function withDiscard(why: string, expert: string, rule: string): string {
  return `${why}; ${DISCARDED_DETAIL}${expert}/${rule}`;
}

export function discardOf(why: string | null): { why: string | null; expert: string; rule: string } | null {
  const at = why?.indexOf(`; ${DISCARDED_DETAIL}`) ?? -1;
  if (!why || at < 0) return null;
  const [expert, rule] = why.slice(at + 2 + DISCARDED_DETAIL.length).split("/");
  return expert && rule ? { why: why.slice(0, at) || null, expert, rule } : null;
}

const ORDER_CHECK_TOO: readonly (string | null)[] = [HEALTH_AND_ORDER_CHECK, EXPERT_FLAG_AND_ORDER_CHECK];

export function alsoOrderCheck(detail: string | null): boolean {
  return ORDER_CHECK_TOO.includes(withoutDeadline(openPartOf(detail).why));
}

function noticeOwed(
  chat: Pick<SupportChatRow, "status" | "handed_off_at" | "handoff_reason" | "handoff_posted_at" | "team_replied_at">,
): boolean {
  return (
    chat.status === "open" &&
    chat.handed_off_at !== null &&
    chat.handoff_reason !== "staff_replied" &&
    chat.handoff_posted_at === null &&
    chat.team_replied_at === null
  );
}

export const handoffClock = { now: (): Date => new Date() };

async function claimHandoffNotice(chatId: string): Promise<{ chat: SupportChatRow; claimedAt: string } | null> {
  const claim = async (seen: string | null) => {
    const claimedAt = handoffClock.now().toISOString();
    const q = supabaseAdmin()
      .from("support_chats")
      .update({ handoff_notice_claimed_at: claimedAt })
      .eq("id", chatId)
      .eq("status", "open")
      .is("handoff_posted_at", null)
      .is("team_replied_at", null)
      .neq("handoff_reason", "staff_replied");
    const { data, error } = await (seen === null ? q.is("handoff_notice_claimed_at", null) : q.eq("handoff_notice_claimed_at", seen)).select(
      CHAT_COLUMNS,
    );
    if (error) throw new Error(`claiming the Handoff notice failed: ${error.message}`);
    const chat = data?.[0] as SupportChatRow | undefined;
    return chat ? { chat, claimedAt } : null;
  };
  const first = await claim(null);
  if (first) return first;
  const chat = await loadChat(chatId);
  if (!chat || !noticeOwed(chat) || !chat.handoff_notice_claimed_at) return null;
  if (handoffClock.now().getTime() - Date.parse(chat.handoff_notice_claimed_at) < HANDOFF_NOTICE_LEASE_MS) return null;
  return claim(chat.handoff_notice_claimed_at);
}

export type HandoffNoticeResult = "posted" | "not_owed" | "failed";

export async function postHandoffNotice(chatId: string, opts: { tries?: number } = {}): Promise<HandoffNoticeResult> {
  try {
    const claimed = await claimHandoffNotice(chatId);
    const reason = claimed?.chat.handoff_reason;
    if (!claimed || !reason) return "not_owed";
    const { chat, claimedAt } = claimed;
    const text = renderHandoffNotice(chat, {
      reason,
      summary: chat.handoff_summary,
      intent: chat.ai_intent ?? null,
      alsoOrderCheck: alsoOrderCheck(chat.handoff_detail),
      openPart: openPartOf(chat.handoff_detail).question,
    });
    let sent: number | null = null;
    for (let i = 0; i < (opts.tries ?? 1) && sent === null; i++) {
      sent = await replyInGroup(text, chat.telegram_root_message_id ?? undefined).catch(() => null);
    }
    if (sent === null) {
      console.error("[support/chat] posting the Handoff notice to Telegram failed; it will be retried");
      await supabaseAdmin()
        .from("support_chats")
        .update({ handoff_notice_claimed_at: null })
        .eq("id", chatId)
        .eq("handoff_notice_claimed_at", claimedAt);
      return "failed";
    }
    const { data: stored, error } = await supabaseAdmin()
      .from("support_chats")
      .update({ handoff_telegram_message_id: sent, handoff_posted_at: handoffClock.now().toISOString(), handoff_notice_claimed_at: null })
      .eq("id", chatId)
      .eq("handoff_notice_claimed_at", claimedAt)
      .select("id");
    if (error) console.error("[support/chat] storing the Handoff notice's Telegram id failed:", error.message);
    else if (!stored?.length) console.error("[support/chat] the Handoff notice's claim ran out while posting; the stored notice is kept");
    return "posted";
  } catch (err) {
    console.error("[support/chat] the Handoff notice failed:", err instanceof Error ? err.message : err);
    return "failed";
  }
}

export async function retryHandoffNotice(chat: SupportChatRow): Promise<SupportChatRow> {
  if (!noticeOwed(chat)) return chat;
  if ((await postHandoffNotice(chat.id)) !== "posted") return chat;
  return (await loadChat(chat.id)) ?? chat;
}

export async function retryHandoffNotices(): Promise<{ posted: number; failed: number }> {
  const { data, error } = await supabaseAdmin()
    .from("support_chats")
    .select(CHAT_COLUMNS)
    .eq("status", "open")
    .not("handed_off_at", "is", null)
    .is("handoff_posted_at", null)
    .is("team_replied_at", null)
    .neq("handoff_reason", "staff_replied")
    .limit(200);
  if (error) throw new Error(`support chat unposted Handoff list failed: ${error.message}`);
  let posted = 0;
  let failed = 0;
  for (const chat of (data ?? []) as SupportChatRow[]) {
    const result = await postHandoffNotice(chat.id);
    if (result === "posted") posted += 1;
    if (result === "failed") failed += 1;
  }
  return { posted, failed };
}

async function staffRepliedSince(chatId: string, since: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .select("id")
    .eq("chat_id", chatId)
    .eq("sender", "staff")
    .gte("created_at", since)
    .limit(1);
  if (error) throw new Error(`support chat staff lookup failed: ${error.message}`);
  return (data ?? []).length > 0;
}

export async function remindIfUnanswered(
  chat: SupportChatRow,
  now: Date = new Date(),
  team: () => Promise<TeamNow | null> = () => teamNow(now),
): Promise<boolean> {
  if (chat.status !== "open" || chat.handler !== "team" || !chat.handed_off_at || chat.handoff_reason === "staff_replied") return false;
  if (!chat.handoff_telegram_message_id || chat.handoff_reminded_at) return false;
  if (now.getTime() - Date.parse(chat.handed_off_at) <= HANDOFF_REMINDER_MS) return false;
  if (!(await team())?.open) return false;
  if (await staffRepliedSince(chat.id, chat.handed_off_at)) return false;
  const at = now.toISOString();
  const { data, error } = await supabaseAdmin()
    .from("support_chats")
    .update({ handoff_reminded_at: at })
    .eq("id", chat.id)
    .is("handoff_reminded_at", null)
    .select("id");
  if (error) throw new Error(`claiming the Handoff reminder failed: ${error.message}`);
  if (!data?.length) return false;
  const sent = await replyInGroup(renderHandoffReminder(chat), chat.handoff_telegram_message_id).catch(() => null);
  if (sent !== null) {
    await rememberTelegramNote(sent, chat.id, "reminder");
    return true;
  }
  await supabaseAdmin().from("support_chats").update({ handoff_reminded_at: null }).eq("id", chat.id).eq("handoff_reminded_at", at);
  return false;
}

export const MORNING_LIST_DAYS = 7;

export async function postUnansweredHandoffs(now: Date = new Date()): Promise<{ listed: number; posted: boolean }> {
  const since = new Date(now.getTime() - MORNING_LIST_DAYS * 86_400_000).toISOString();
  const { data, error } = await supabaseAdmin()
    .from("support_chats")
    .select(CHAT_COLUMNS)
    .gte("handed_off_at", since)
    .neq("handoff_reason", "staff_replied")
    .order("handed_off_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(`support chat Handoff list failed: ${error.message}`);
  const chats = (data ?? []) as SupportChatRow[];
  if (!chats.length) return { listed: 0, posted: false };
  const { data: staff, error: staffError } = await supabaseAdmin()
    .from("support_chat_messages")
    .select("chat_id,created_at")
    .in(
      "chat_id",
      chats.map((c) => c.id),
    )
    .eq("sender", "staff");
  if (staffError) throw new Error(`support chat staff lookup failed: ${staffError.message}`);
  const answered = new Set(
    ((staff ?? []) as { chat_id: string; created_at: string }[])
      .filter((m) => {
        const chat = chats.find((c) => c.id === m.chat_id);
        return chat?.handed_off_at && Date.parse(m.created_at) >= Date.parse(chat.handed_off_at);
      })
      .map((m) => m.chat_id),
  );
  const waiting = chats.filter((c) => !answered.has(c.id));
  if (!waiting.length) return { listed: 0, posted: false };
  const sent = await sendGroupMessage(renderUnansweredHandoffs(waiting, now));
  if (!sent.ok) console.error("[support/chat] posting the unanswered Handoffs failed:", sent.error);
  else await rememberTelegramNote(sent.messageId, null, "morning_list");
  return { listed: waiting.length, posted: sent.ok };
}

export async function sweepStaleAiReply(chat: SupportChatRow, now: Date = new Date()): Promise<SupportChatRow> {
  if (chat.handler !== "ai" || !chat.ai_pending_at || aiReplyPending(chat, now)) return chat;
  const { data, error } = await supabaseAdmin()
    .from("support_chats")
    .update({
      handler: "team",
      handoff_reason: "failed",
      handed_off_at: now.toISOString(),
      handoff_detail: "stale",
      ai_pending_message_id: null,
      ai_pending_at: null,
    })
    .eq("id", chat.id)
    .eq("handler", "ai")
    .eq("status", "open")
    .eq("ai_pending_at", chat.ai_pending_at)
    .select(CHAT_COLUMNS);
  if (error) throw new Error(`support chat stale sweep failed: ${error.message}`);
  const swept = (data ?? []) as SupportChatRow[];
  if (!swept.length) return (await loadChat(chat.id)) ?? chat;
  await postHandoffNotice(chat.id, { tries: HANDOFF_NOTICE_TRIES_IN_JOB });
  if (swept[0].left_at) await settleLeave(chat.id, now);
  return (await loadChat(chat.id)) ?? swept[0];
}

export async function sweepStaleAiReplies(now: Date = new Date()): Promise<{ handedOff: number }> {
  const before = new Date(now.getTime() - STALE_AI_REPLY_MS).toISOString();
  const { data, error } = await supabaseAdmin()
    .from("support_chats")
    .select(CHAT_COLUMNS)
    .eq("handler", "ai")
    .eq("status", "open")
    .lte("ai_pending_at", before)
    .limit(500);
  if (error) throw new Error(`support chat stale list failed: ${error.message}`);
  let handedOff = 0;
  for (const chat of (data ?? []) as SupportChatRow[]) {
    if ((await sweepStaleAiReply(chat, now)).handler === "team") handedOff += 1;
  }
  return { handedOff };
}

export async function touchChat(chat: SupportChatRow, now: Date = new Date()): Promise<SupportChatRow> {
  chat = await sweepStaleAiReply(chat, now);
  chat = await retryHandoffNotice(chat);
  await remindIfUnanswered(chat, now).catch((err) =>
    console.error("[support/chat] the Handoff reminder failed:", err instanceof Error ? err.message : err),
  );
  const stale = !chat.last_seen_at || now.getTime() - Date.parse(chat.last_seen_at) >= TOUCH_EVERY_MS;
  if (!chat.left_at && !stale) return chat;
  return updateChat(chat.id, { last_seen_at: now.toISOString(), left_at: null });
}

export async function markChatLeft(chat: SupportChatRow, now: Date = new Date()): Promise<SupportChatRow> {
  if (chat.status === "ended") return chat;
  return updateChat(chat.id, { left_at: now.toISOString() });
}

export const LEAVE_SETTLE_MS = 15_000;

export async function settleLeave(chatId: string, now: Date = new Date()): Promise<TranscriptResult> {
  const chat = await loadChat(chatId);
  if (!chat || !chat.left_at || chat.status === "ended") return "skipped";
  if (chat.handler === "ai" && aiReplyPending(chat, now)) return "skipped";
  return emailTranscriptIfNew(chatId, "left");
}

export type TranscriptResult = "sent" | "nothing_new" | "failed" | "skipped";

export function transcriptHandoff(
  chat: Pick<SupportChatRow, "handed_off_at" | "handoff_reason" | "handoff_posted_at">,
  messages: Pick<ChatMessageView, "sender" | "createdAt">[],
): TranscriptHandoff {
  if (!chat.handed_off_at || chat.handoff_reason === "staff_replied") return null;
  const since = Date.parse(chat.handed_off_at);
  if (messages.some((m) => m.sender === "staff" && Date.parse(m.createdAt) >= since)) return null;
  return chat.handoff_posted_at ? "with_team" : "unposted";
}

export async function emailTranscriptIfNew(chatId: string, reason: TranscriptReason): Promise<TranscriptResult> {
  try {
    const chat = await loadChat(chatId);
    if (!chat) return "skipped";
    const messages = await readMessages(chatId);
    const covered = chat.transcript_message_count;
    if (messages.length <= covered) return "nothing_new";

    const { data: claimed, error } = await supabaseAdmin()
      .from("support_chats")
      .update({ transcript_message_count: messages.length, transcript_emailed_at: new Date().toISOString() })
      .eq("id", chatId)
      .eq("transcript_message_count", covered)
      .select("id");
    if (error) throw new Error(error.message);
    if (!claimed?.length) return "nothing_new";

    try {
      await sendChatTranscript({
        ref: chatRef(chat.id),
        chatId: chat.id,
        name: chat.name,
        email: chat.email,
        hasAccount: chat.auth_user_id !== null,
        messages,
        reason,
        handoff: transcriptHandoff(chat, messages),
      });
      return "sent";
    } catch (err) {
      console.error("[support/chat] transcript email failed:", err instanceof Error ? err.message : err);
      await supabaseAdmin()
        .from("support_chats")
        .update({ transcript_message_count: covered })
        .eq("id", chatId)
        .eq("transcript_message_count", messages.length);
      return "failed";
    }
  } catch (err) {
    console.error("[support/chat] transcript failed:", err instanceof Error ? err.message : err);
    return "failed";
  }
}

export async function endChat(chat: SupportChatRow, now: Date = new Date()): Promise<{ chat: SupportChatRow; emailed: boolean }> {
  if (chat.status === "ended") return { chat, emailed: false };
  const ended = await updateChat(chat.id, {
    status: "ended",
    ended_at: now.toISOString(),
    left_at: null,
    ai_pending_message_id: null,
    ai_pending_at: null,
  });
  const emailed = (await emailTranscriptIfNew(chat.id, "ended")) === "sent";
  await noteInGroup(ended, renderChatEndedNote(ended, emailed));
  return { chat: ended, emailed };
}

export async function listCustomerChats(customer: ChatCustomer, limit = 30): Promise<ChatSummary[]> {
  const admin = supabaseAdmin();
  const { error: adoptError } = await admin
    .from("support_chats")
    .update({ customer_id: customer.customerId, auth_user_id: customer.authUserId })
    .is("auth_user_id", null)
    .ilike("email", escapeLikePattern(customer.email));
  if (adoptError) console.error("[support/chat] adopting chats failed:", adoptError.message);

  const { data, error } = await admin
    .from("support_chats")
    .select(CHAT_COLUMNS)
    .eq("auth_user_id", customer.authUserId)
    .order("last_message_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`support chat list failed: ${error.message}`);
  return ((data ?? []) as SupportChatRow[]).map((chat) => ({
    ...toChatView(chat),
    preview: chat.preview,
    lastMessageAt: chat.last_message_at,
  }));
}

export async function chatIdForTelegramMessage(telegramMessageId: number): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .select("chat_id")
    .eq("telegram_message_id", telegramMessageId)
    .maybeSingle();
  if (error) throw new Error(`support chat lookup failed: ${error.message}`);
  const fromMessage = (data as { chat_id: string } | null)?.chat_id;
  if (fromMessage) return fromMessage;
  const { data: notice, error: noticeError } = await supabaseAdmin()
    .from("support_chats")
    .select("id")
    .eq("handoff_telegram_message_id", telegramMessageId)
    .maybeSingle();
  if (noticeError) throw new Error(`support chat lookup failed: ${noticeError.message}`);
  const fromNotice = (notice as { id: string } | null)?.id;
  if (fromNotice) return fromNotice;
  const { data: note, error: noteError } = await supabaseAdmin()
    .from("support_chat_telegram_notes")
    .select("chat_id")
    .eq("telegram_message_id", telegramMessageId)
    .not("chat_id", "is", null)
    .maybeSingle();
  if (noteError) throw new Error(`support chat lookup failed: ${noteError.message}`);
  return (note as { chat_id: string } | null)?.chat_id ?? null;
}

export type StaffReplyResult =
  | { kind: "not_a_chat" }
  | { kind: "duplicate" }
  | { kind: "recorded"; chat: SupportChatRow; message: ChatMessageView; present: boolean };

export async function recordStaffReply(input: {
  replyToTelegramId: number;
  telegramMessageId: number;
  staffName: string | null;
  body: string;
  now?: Date;
}): Promise<StaffReplyResult> {
  const now = input.now ?? new Date();
  const chatId = await chatIdForTelegramMessage(input.replyToTelegramId);
  if (!chatId) return { kind: "not_a_chat" };
  const chat = await loadChat(chatId);
  if (!chat) return { kind: "not_a_chat" };

  const at = now.toISOString();
  try {
    await handOffChat(chat.id, "staff_replied", { now });
  } catch (err) {
    console.error("[support/chat] the Handoff on a Team reply failed; storing the reply anyway:", err instanceof Error ? err.message : err);
  }
  let message: MessageRow;
  try {
    message = await insertMessage({
      chat_id: chat.id,
      sender: "staff",
      body: input.body.trim().slice(0, STAFF_MESSAGE_MAX_CHARS),
      staff_name: clean(input.staffName, 100),
      telegram_message_id: input.telegramMessageId,
      created_at: at,
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") return { kind: "duplicate" };
    throw err;
  }
  const updated = await updateChat(chat.id, { last_message_at: at, team_replied_at: at });
  return { kind: "recorded", chat: updated, message: toMessageView(message), present: isCustomerPresent(chat, now) };
}

export async function isLatestStaffMessage(chatId: string, messageId: string): Promise<boolean> {
  const messages = await readMessages(chatId);
  const latest = messages.filter((m) => m.sender === "staff").at(-1);
  return latest?.id === messageId;
}
