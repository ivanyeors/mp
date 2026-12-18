import type { HandoffReason } from "./chat";

export const CHAT_NOTICE_HEADER = "💬 WEBSITE CHAT";

const MAX_ROOT_BODY_CHARS = 3000;

export type ChatNoticeSubject = {
  id: string;
  name: string | null;
  email: string;
  auth_user_id: string | null;
  handler?: "ai" | "team";
};

export const AI_ANSWERING_NOTE =
  "🤖 The AI assistant is answering. Reply to any message from this chat to take it over. Reply /wrong to an AI answer to mark it.";

export function chatRef(id: string): string {
  return id.replace(/[^0-9a-z]/gi, "").slice(0, 6).toUpperCase();
}

function who(chat: ChatNoticeSubject): string {
  return `${chat.name?.trim() || "Visitor"} · ${chat.email}${chat.auth_user_id ? " · has an account" : ""}`;
}

export function renderChatRootNotice(chat: ChatNoticeSubject, bodies: string[]): string {
  let body = bodies.map((b) => b.trim()).join("\n\n");
  if (body.length > MAX_ROOT_BODY_CHARS) body = `${body.slice(0, MAX_ROOT_BODY_CHARS).trimEnd()}… (cut short)`;
  return [
    `${CHAT_NOTICE_HEADER} #${chatRef(chat.id)}`,
    who(chat),
    "",
    body,
    "",
    ...(chat.handler === "ai" ? [AI_ANSWERING_NOTE] : []),
    "↩️ Reply to this message, or to any later one from this chat, and the customer sees it on the website.",
  ].join("\n");
}

export function renderChatFollowUp(chat: ChatNoticeSubject, body: string): string {
  return `💬 #${chatRef(chat.id)} · ${chat.name?.trim() || "Visitor"}\n${body.trim()}`;
}

export function renderAiReply(chat: ChatNoticeSubject, body: string): string {
  return `🤖 #${chatRef(chat.id)} · AI assistant\n${body.trim()}`;
}

export function renderChatEndedNote(chat: ChatNoticeSubject, emailed: boolean): string {
  const ref = `#${chatRef(chat.id)}`;
  if (emailed) return `✅ ${ref}: the customer ended the chat. The transcript went to ${chat.email}.`;
  return `✅ ${ref}: the customer ended the chat.`;
}

export type StaffReplyDelivery = "emailed" | "email_failed";

export function renderStaffReplyOutcome(chat: ChatNoticeSubject & { status: string }, delivery: StaffReplyDelivery): string {
  const gone = chat.status === "ended" ? "This chat has ended" : "They've left the page";
  switch (delivery) {
    case "emailed":
      return `📧 ${gone}, so your reply went to ${chat.email} with the whole chat.`;
    case "email_failed":
      return `⚠️ ${gone} and the email to ${chat.email} failed. Reply to them by email directly.`;
  }
}

export const HANDOFF_REASON_LABEL: Record<HandoffReason, string> = {
  customer_asked: "asked for a person",
  staff_replied: "the team replied",
  switched_off: "AI replies switched off",
  cap_reached: "a limit reached",
  failed: "the AI failed",
  outside_knowledge: "not in the Chat knowledge",
  needs_action: "needs the team to act",
  customer_upset: "customer upset",
  order_check: "an order to check",
  health_question: "a health question",
  privacy_request: "a privacy request",
  distress: "distress",
  other_language: "not in English",
  other: "other",
};

export function handoffHeader(reason: HandoffReason): string {
  if (reason === "privacy_request") return "🔒 PRIVACY REQUEST";
  if (reason === "distress") return "🚨 URGENT";
  return "🙋 NEEDS A PERSON";
}

export function renderHandoffNotice(
  chat: ChatNoticeSubject,
  handoff: { reason: HandoffReason; summary: string | null; intent?: string | null; alsoOrderCheck?: boolean; openPart?: string | null },
): string {
  return [
    `${handoffHeader(handoff.reason)} · #${chatRef(chat.id)}`,
    `${chat.name?.trim() || "Visitor"} · ${chat.email}`,
    `Why: ${HANDOFF_REASON_LABEL[handoff.reason]}`,
    ...(handoff.intent ? [`Asked about (written by the AI): ${handoff.intent}`] : []),
    ...(handoff.alsoOrderCheck && handoff.reason !== "order_check" ? [`Also: ${HANDOFF_REASON_LABEL.order_check}`] : []),
    ...(handoff.openPart ? [`Still to answer (written by the AI): ${handoff.openPart}`] : []),
    ...(handoff.summary ? [`AI summary, unverified: ${handoff.summary}`] : []),
    "↩️ Reply to this message to answer them on the website.",
  ].join("\n");
}

export function renderHandoffReminder(chat: Pick<ChatNoticeSubject, "id">): string {
  return `⏰ Still waiting · #${chatRef(chat.id)}`;
}

export function renderCustomerBackNote(chat: Pick<ChatNoticeSubject, "id">): string {
  return `↩️ Customer is back · #${chatRef(chat.id)}`;
}

const MORNING_LIST_MAX = 30;

function agoLabel(fromIso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(fromIso)) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

export function renderUnansweredHandoffs(
  chats: (Pick<ChatNoticeSubject, "id" | "name"> & { handoff_reason: HandoffReason | null; handed_off_at: string | null })[],
  now: Date,
): string {
  const lines = chats
    .slice(0, MORNING_LIST_MAX)
    .map(
      (c) =>
        `#${chatRef(c.id)} · ${c.name?.trim() || "Visitor"} · ${c.handoff_reason ? HANDOFF_REASON_LABEL[c.handoff_reason] : "handed off"} · ${c.handed_off_at ? agoLabel(c.handed_off_at, now) : ""}`,
    );
  const more = chats.length - lines.length;
  return [
    `🌅 Website chats still waiting for the team (${chats.length})`,
    ...lines,
    ...(more > 0 ? [`…and ${more} more`] : []),
    "Reply to a chat's 🙋 notice, or any message from it, to answer.",
  ].join("\n");
}

export const MORNING_LIST_REPLY =
  "That list covers several chats, so this reply reached no customer. Reply under the chat's own 🙋 notice to answer them on the website.";
