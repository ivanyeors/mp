import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailTransport, OutgoingEmail } from "@/lib/email/types";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { CHAT_AI_DEFAULTS, chatAiSettingsToRows } from "@/lib/ai/chat-settings";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  after: [] as (() => unknown)[],
  reply: vi.fn(async () => ({ kind: "replied" })),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => h.after.push(fn),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(h.db) }));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => null, getAuthIdentity: async () => null }));
vi.mock("@/lib/ai/claude", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/claude")>()),
  claudeConfigured: async () => true,
}));
vi.mock("@/lib/telegram/bot-api", () => ({
  sendGroupMessage: vi.fn(async () => ({ ok: true, chatId: -1, messageId: 100 })),
  replyInGroup: vi.fn(async () => 7),
  reactInGroup: vi.fn(async () => true),
}));
vi.mock("@/lib/support/chat-ai", () => ({ replyToCustomer: h.reply }));

const { POST: startChat } = await import("../route");
const { POST: sendCode } = await import("../code/route");
const { POST: sendMessage } = await import("../[id]/messages/route");
const { POST: leave } = await import("../[id]/leave/route");
const { GET: poll } = await import("../[id]/route");
const { setEmailTransport } = await import("@/lib/email");
const { resetRateLimits } = await import("@/lib/rate-limit");

let sent: OutgoingEmail[] = [];

function aiFor(emails: string[]) {
  h.db.site_settings = chatAiSettingsToRows({ ...CHAT_AI_DEFAULTS, enabled: true });
  h.db.support_chat_ai_testers = [{ id: true, emails }];
}

beforeEach(() => {
  h.db = { support_chats: [], support_chat_messages: [], support_chat_codes: [], site_settings: [], support_chat_ai_testers: [] };
  h.after = [];
  h.reply.mockClear();
  sent = [];
  const transport: EmailTransport = {
    name: "fake",
    async send(email) {
      sent.push(email);
      return { id: `fake_${sent.length}` };
    },
  };
  setEmailTransport(transport);
  resetRateLimits();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

const request = (url: string, body?: unknown, token?: string) =>
  new Request(`http://localhost${url}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", ...(token ? { "x-chat-token": token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function started(email: string, message = "Which size fits me?") {
  await sendCode(request("/api/support/chat/code", { email }));
  const code = /\b(\d{6})\b/.exec(sent.at(-1)!.text)![1];
  const codeId = (h.db.support_chat_codes.at(-1) as { id: string }).id;
  const res = await startChat(request("/api/support/chat", { message, verification: { codeId, code } }));
  expect(res.status).toBe(200);
  return (await res.json()) as { chat: { id: string; handler: string; aiTyping: boolean }; token: string; messages: { id: string }[] };
}

describe("the routes schedule an AI reply after answering", () => {
  it("for the first message and each later one of an AI chat", async () => {
    aiFor(["jane@example.com"]);
    const first = await started("jane@example.com");
    expect(first.chat).toMatchObject({ handler: "ai", aiTyping: true });
    expect(h.reply).not.toHaveBeenCalled();
    expect(h.after).toHaveLength(1);
    await h.after[0]();
    expect(h.reply).toHaveBeenCalledWith(first.chat.id, first.messages[0].id);

    const res = await sendMessage(request(`/api/support/chat/${first.chat.id}/messages`, { message: "And the price?" }, first.token), params(first.chat.id));
    expect(res.status).toBe(200);
    const { message } = (await res.json()) as { message: { id: string } };
    await h.after[1]();
    expect(h.reply).toHaveBeenLastCalledWith(first.chat.id, message.id);
  });

  it("never for a chat the team handles", async () => {
    aiFor(["someone-else@example.com"]);
    const first = await started("jane@example.com");
    expect(first.chat).toMatchObject({ handler: "team", aiTyping: false });
    await sendMessage(request(`/api/support/chat/${first.chat.id}/messages`, { message: "Hello?" }, first.token), params(first.chat.id));
    expect(h.after).toHaveLength(0);
    expect(h.reply).not.toHaveBeenCalled();
  });

  it("allow 60 seconds for the reply", async () => {
    expect((await import("../route")).maxDuration).toBe(60);
    expect((await import("../[id]/messages/route")).maxDuration).toBe(60);
  });
});

describe("a stale pending reply", () => {
  const stale = (id: string) =>
    Object.assign(h.db.support_chats.find((c) => c.id === id)!, {
      ai_pending_message_id: "m",
      ai_pending_at: new Date(Date.now() - 91_000).toISOString(),
    });

  it("is handed off by the leave beacon", async () => {
    aiFor(["jane@example.com"]);
    const first = await started("jane@example.com");
    stale(first.chat.id);
    const res = await leave(request(`/api/support/chat/${first.chat.id}/leave`, { token: first.token }), params(first.chat.id));
    expect(res.status).toBe(200);
    expect(h.db.support_chats[0]).toMatchObject({ handler: "team", handoff_reason: "failed", ai_pending_at: null });
  });

  it("is handed off on the customer's poll, and the poll's chat says so", async () => {
    aiFor(["jane@example.com"]);
    const first = await started("jane@example.com");
    stale(first.chat.id);
    const res = await poll(request(`/api/support/chat/${first.chat.id}?have=1`, undefined, first.token), params(first.chat.id));
    const body = (await res.json()) as { unchanged: boolean; chat: { handler: string; handoffReason: string; aiTyping: boolean } };
    expect(body.unchanged).toBe(true);
    expect(body.chat).toMatchObject({ handler: "team", handoffReason: "failed", aiTyping: false });
  });
});
