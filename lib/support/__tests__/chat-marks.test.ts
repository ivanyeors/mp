import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailTransport, OutgoingEmail } from "@/lib/email/types";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  sendGroupMessage: vi.fn(),
  replyInGroup: vi.fn(),
  reactInGroup: vi.fn(),
  authorize: vi.fn(),
  nextTelegramId: 100,
}));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(h.db) }));
vi.mock("@/lib/telegram/bot-api", () => ({
  sendGroupMessage: h.sendGroupMessage,
  replyInGroup: h.replyInGroup,
  reactInGroup: h.reactInGroup,
}));
vi.mock("@/lib/telegram/operators", () => ({ authorizeTelegramAction: h.authorize }));

const { setEmailTransport } = await import("@/lib/email");
const chat = await import("@/lib/support/chat");
const { handleChatReplyUpdate, isChatReplyCandidate } = await import("@/lib/support/chat-telegram");
const { isWrongMark, WRONG_ALREADY_REPLY, WRONG_MARKED_REPLY, WRONG_NOT_AI_REPLY } = await import("@/lib/support/chat-marks");
const { AI_ANSWERING_NOTE, renderChatRootNotice } = await import("@/lib/support/chat-notices");
const { MP_CONFIG_TELEGRAM_CHAT_ID } = await import("@/lib/telegram/notify");

const sent: OutgoingEmail[] = [];

beforeEach(() => {
  h.db = { support_chats: [], support_chat_messages: [], support_chat_codes: [], site_settings: [], support_chat_ai_testers: [] };
  h.nextTelegramId = 100;
  h.sendGroupMessage.mockReset();
  h.sendGroupMessage.mockImplementation(async () => ({ ok: true, chatId: -1, messageId: h.nextTelegramId++ }));
  h.replyInGroup.mockReset();
  h.replyInGroup.mockResolvedValue(900);
  h.reactInGroup.mockReset();
  h.reactInGroup.mockResolvedValue(true);
  h.authorize.mockReset();
  h.authorize.mockResolvedValue({ ok: true, name: "Darren Tan", actions: ["telegram.social-inbox-reply"] });
  sent.length = 0;
  const t: EmailTransport = {
    name: "fake",
    async send(email) {
      sent.push(email);
      return { id: `fake_${sent.length}` };
    },
  };
  setEmailTransport(t);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  setEmailTransport(null);
  vi.restoreAllMocks();
});

function staffUpdate(replyTo: number, text: string, messageId: number) {
  return {
    message: {
      message_id: messageId,
      chat: { id: MP_CONFIG_TELEGRAM_CHAT_ID },
      from: { id: 42, first_name: "Darren" },
      text,
      reply_to_message: { message_id: replyTo },
    },
  };
}
const noWait = { wait: async () => {} };

async function aiChatWithReply() {
  const { chat: c } = await chat.startChat({ body: "Which size fits me?", verifiedEmail: "jane@example.com", now: new Date() });
  const row = h.db.support_chats.find((x) => x.id === c.id)!;
  Object.assign(row, { handler: "ai", handoff_reason: null, handed_off_at: null });
  h.db.support_chat_messages.push({
    id: 77,
    chat_id: c.id,
    sender: "ai",
    body: "The Mpillow Basic fits most.",
    staff_name: null,
    ai_expert: "product",
    ai_model: "claude-opus-5-5",
    ai_customer_mark: null,
    ai_staff_mark: null,
    ai_marked_at: null,
    telegram_message_id: 555,
    created_at: new Date().toISOString(),
  });
  await chat.markChatLeft(row as never);
  return { id: c.id, row, aiRow: h.db.support_chat_messages.find((m) => m.id === 77)! };
}

const staffRows = (id: string) => h.db.support_chat_messages.filter((m) => m.chat_id === id && m.sender === "staff");

describe("/wrong from Telegram", () => {
  it("reaches the chat handler: /wrong is the one command it takes, plain wrong is a reply", () => {
    expect(isChatReplyCandidate(staffUpdate(555, "/wrong", 300))).toBe(true);
    expect(isChatReplyCandidate(staffUpdate(555, "/wrong@MpillowBot", 300))).toBe(true);
    expect(isChatReplyCandidate(staffUpdate(555, "wrong", 300))).toBe(true);
    expect(isChatReplyCandidate(staffUpdate(555, "/stock", 300))).toBe(false);
    expect(isChatReplyCandidate(staffUpdate(555, "/wrongly", 300))).toBe(false);
    expect(isWrongMark("  Wrong ")).toBe(true);
    expect(isWrongMark("wrong size, try Premium")).toBe(false);
  });

  it("marks the AI reply wrong, stores no staff row, keeps the AI answering and sends the customer nothing", async () => {
    const { id, row, aiRow } = await aiChatWithReply();
    const before = h.db.support_chat_messages.length;

    await handleChatReplyUpdate(staffUpdate(555, "/wrong", 300), noWait);

    expect(aiRow).toMatchObject({ ai_staff_mark: "wrong", ai_customer_mark: null });
    expect(aiRow.ai_marked_at).toEqual(expect.any(String));
    expect(h.db.support_chat_messages).toHaveLength(before);
    expect(staffRows(id)).toHaveLength(0);
    expect(row).toMatchObject({ handler: "ai", handoff_reason: null, team_replied_at: null });
    expect(sent).toHaveLength(0);
    expect(h.replyInGroup).toHaveBeenCalledWith(WRONG_MARKED_REPLY, 300);
  });

  it("takes the Team reply's permission", async () => {
    const { aiRow } = await aiChatWithReply();
    h.authorize.mockResolvedValue({ ok: false, reason: "no_role" });
    await handleChatReplyUpdate(staffUpdate(555, "wrong", 300), noWait);
    expect(h.authorize).toHaveBeenCalledWith(42, "telegram.social-inbox-reply");
    expect(aiRow.ai_staff_mark).toBeNull();
  });

  it("a second /wrong changes nothing and says so", async () => {
    const { aiRow } = await aiChatWithReply();
    await handleChatReplyUpdate(staffUpdate(555, "wrong", 300), noWait);
    const first = aiRow.ai_marked_at;
    await handleChatReplyUpdate(staffUpdate(555, "/wrong", 301), noWait);
    expect(aiRow.ai_marked_at).toBe(first);
    expect(h.replyInGroup).toHaveBeenLastCalledWith(WRONG_ALREADY_REPLY, 301);
  });

  it("a normal reply to the same AI post is still a Team reply and a takeover", async () => {
    const { id, row, aiRow } = await aiChatWithReply();
    await handleChatReplyUpdate(staffUpdate(555, "Sorry, the Premium suits you better.", 302), noWait);
    expect(staffRows(id)).toEqual([expect.objectContaining({ body: "Sorry, the Premium suits you better.", telegram_message_id: 302 })]);
    expect(row).toMatchObject({ handler: "team", handoff_reason: "staff_replied" });
    expect(aiRow.ai_staff_mark).toBeNull();
  });

  it("/wrong to a customer's post marks nothing and reaches no customer; plain wrong there stays a Team reply", async () => {
    const { id, row } = await aiChatWithReply();
    await handleChatReplyUpdate(staffUpdate(100, "/wrong", 303), noWait);
    expect(h.replyInGroup).toHaveBeenLastCalledWith(WRONG_NOT_AI_REPLY, 303);
    expect(staffRows(id)).toHaveLength(0);
    expect(row.handler).toBe("ai");
    await handleChatReplyUpdate(staffUpdate(100, "wrong", 304), noWait);
    expect(staffRows(id)).toEqual([expect.objectContaining({ body: "wrong" })]);
  });

  it("the root notice of an AI chat tells the team how to mark", () => {
    expect(AI_ANSWERING_NOTE).toContain("Reply /wrong to an AI answer to mark it.");
    const root = renderChatRootNotice({ id: "abc", name: null, email: "a@b.co", auth_user_id: null, handler: "ai" }, ["Hi"]);
    expect(root).toContain("Reply /wrong to an AI answer to mark it.");
    expect(renderChatRootNotice({ id: "abc", name: null, email: "a@b.co", auth_user_id: null, handler: "team" }, ["Hi"])).not.toContain("/wrong");
  });
});
