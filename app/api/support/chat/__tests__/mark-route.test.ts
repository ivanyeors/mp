import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ db: {} as FakeDb }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(h.db) }));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => null, getAuthIdentity: async () => null }));

const { POST } = await import("../[id]/messages/[messageId]/mark/route");
const { hashChatToken, readMessages } = await import("@/lib/support/chat");
const { resetRateLimits } = await import("@/lib/rate-limit");

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const chatRow = (id: string, token: string) => ({ id, token_hash: hashChatToken(token), auth_user_id: null, status: "open", handler: "ai" });
const ai = (id: number, chat_id: string, ai_model: string | null, ai_expert = "general") => ({
  id,
  chat_id,
  sender: "ai",
  body: "Try the Mpillow Basic.",
  ai_expert,
  ai_model,
  ai_customer_mark: null,
  ai_staff_mark: null,
  ai_marked_at: null,
  created_at: `2026-12-15T02:00:0${id}Z`,
});

beforeEach(() => {
  resetRateLimits();
  h.db = {
    support_chats: [chatRow(A, "token-a"), chatRow(B, "token-b")],
    support_chat_messages: [
      { id: 1, chat_id: A, sender: "customer", body: "Which size?", created_at: "2026-12-15T02:00:00Z" },
      ai(2, A, "claude-opus-5-5"),
      ai(3, A, null, "fixed:clarify"),
      ai(4, B, "claude-opus-5-5"),
    ],
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const mark = (chat: string, message: string | number, token: string | null) =>
  POST(
    new Request(`http://localhost/api/support/chat/${chat}/messages/${message}/mark`, {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.9", ...(token ? { "x-chat-token": token } : {}) },
    }),
    { params: Promise.resolve({ id: chat, messageId: String(message) }) },
  );
const row = (id: number) => h.db.support_chat_messages.find((m) => m.id === id)!;

describe("POST /api/support/chat/[id]/messages/[messageId]/mark", () => {
  it.each([
    ["merged by the Composer", null],
    ["sent as the two answers", "composer_fallback"],
  ])("a two-part reply %s is a model-written reply: it shows the button and can be marked", async (_, ai_note) => {
    h.db.support_chat_messages.push({ ...ai(5, A, "claude-opus-5-5", "orders+product"), ai_note });
    expect((await readMessages(A)).find((m) => String(m.id) === "5")).toMatchObject({ aiMark: "none" });
    const res = await mark(A, 5, "token-a");
    expect(await res.json()).toEqual({ messageId: "5", aiMark: "unhelpful", changed: true });
    expect(row(5)).toMatchObject({ ai_customer_mark: "unhelpful" });
  });

  it("marks a model-written AI reply unhelpful, stamping when", async () => {
    const res = await mark(A, 2, "token-a");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ messageId: "2", aiMark: "unhelpful", changed: true });
    expect(row(2)).toMatchObject({ ai_customer_mark: "unhelpful", ai_staff_mark: null });
    expect(row(2).ai_marked_at).toEqual(expect.any(String));
  });

  it("answers 404 without the chat's token, or with another chat's token, and marks nothing", async () => {
    expect((await mark(A, 2, null)).status).toBe(404);
    expect((await mark(A, 2, "token-b")).status).toBe(404);
    expect(row(2).ai_customer_mark).toBeNull();
  });

  it("answers 404 for a message of another chat, even with this chat's token", async () => {
    expect((await mark(A, 4, "token-a")).status).toBe(404);
    expect(row(4).ai_customer_mark).toBeNull();
  });

  it("answers 404 for an id that is not a message id", async () => {
    expect((await mark(A, "2;drop", "token-a")).status).toBe(404);
  });

  it("changes nothing on a second mark: same answer, the first time kept", async () => {
    await mark(A, 2, "token-a");
    const first = row(2).ai_marked_at;
    await new Promise((r) => setTimeout(r, 5));
    const again = await mark(A, 2, "token-a");
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ messageId: "2", aiMark: "unhelpful", changed: false });
    expect(row(2).ai_marked_at).toBe(first);
  });

  it("refuses a Fixed reply (no model) and a customer message", async () => {
    expect((await mark(A, 3, "token-a")).status).toBe(409);
    expect(row(3).ai_customer_mark).toBeNull();
    expect((await mark(A, 1, "token-a")).status).toBe(409);
    expect(row(1).ai_customer_mark).toBeUndefined();
  });

  it("is rate-limited", async () => {
    let last = 200;
    for (let i = 0; i < 21; i++) last = (await mark(A, 2, "token-a")).status;
    expect(last).toBe(429);
  });

  it("shows the mark to the customer's page: a model reply offers it, a Fixed reply does not", async () => {
    await mark(A, 2, "token-a");
    const messages = await readMessages(A);
    expect(messages.map((m) => [m.id, m.aiMark])).toEqual([
      ["1", undefined],
      ["2", "unhelpful"],
      ["3", undefined],
    ]);
  });
});
