import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailTransport, OutgoingEmail } from "@/lib/email/types";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { fakeClaude, type FakeAnswer } from "@/lib/ai/__tests__/fake-claude";
import { isRouterRequest, routed } from "./fake-route";
import { CHAT_AI_DEFAULTS, chatAiSettingsToRows } from "@/lib/ai/chat-settings";
import type { HandoffReason, SupportChatRow } from "@/lib/support/chat";
import type { TeamNow } from "@/lib/support/team-hours";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  sendGroupMessage: vi.fn(),
  replyInGroup: vi.fn(),
  reactInGroup: vi.fn(),
  authorize: vi.fn(),
  nextTelegramId: 100,
  team: null as TeamNow | null,
  hits: new Map<string, number>(),
  afterInsertAiReply: null as null | (() => Promise<void>),
}));

function markAiPending(message: Row) {
  if (message.sender !== "customer") return;
  const c = h.db.support_chats.find((x) => x.id === message.chat_id);
  if (c && c.handler === "ai" && c.status === "open") Object.assign(c, { ai_pending_message_id: message.id, ai_pending_at: new Date().toISOString() });
}

function insertAiReply(args: Row) {
  const chat = h.db.support_chats.find((c) => c.id === args.p_chat_id);
  const staffed = h.db.support_chat_messages.some((m) => m.chat_id === args.p_chat_id && m.sender === "staff");
  if (!chat || chat.handler !== "ai" || chat.status !== "open" || chat.ai_pending_message_id !== args.p_answers || staffed) return null;
  const id = `support_chat_messages-${h.db.support_chat_messages.length + 1}`;
  const at = new Date().toISOString();
  h.db.support_chat_messages.push({
    id,
    chat_id: args.p_chat_id,
    sender: "ai",
    body: args.p_body,
    staff_name: null,
    telegram_message_id: null,
    created_at: at,
    ai_expert: args.p_expert,
    ai_model: args.p_model,
    ai_input_tokens: args.p_in,
    ai_output_tokens: args.p_out,
  });
  Object.assign(chat, { last_message_at: at, ai_pending_message_id: null, ai_pending_at: null });
  if (args.p_handoff_reason) {
    Object.assign(chat, {
      handler: "team",
      handoff_reason: args.p_handoff_reason,
      handed_off_at: at,
      handoff_detail: args.p_handoff_detail,
      handoff_summary: args.p_handoff_summary ?? null,
    });
  }
  return id;
}

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const admin = fakeSupabaseAdmin(h.db);
    return {
      from: (t: string) => {
        const q = admin.from(t);
        const { insert } = q;
        q.insert = (row: Row) => {
          const out = insert(row);
          if (t === "support_chat_messages") markAiPending(h.db.support_chat_messages.at(-1)!);
          return out;
        };
        return q;
      },
      rpc: async (fn: string, args: Row) => {
        if (fn === "record_chat_route") return { data: null, error: null };
        if (fn !== "insert_ai_reply") return { data: null, error: { message: `no rpc ${fn}` } };
        const data = insertAiReply(args);
        await h.afterInsertAiReply?.();
        return { data, error: null };
      },
    };
  },
}));
vi.mock("@/lib/ai/claude", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/claude")>()),
  claudeConfigured: async () => true,
  claudeClient: async () => null,
}));
vi.mock("@/lib/telegram/bot-api", () => ({
  sendGroupMessage: h.sendGroupMessage,
  replyInGroup: h.replyInGroup,
  reactInGroup: h.reactInGroup,
}));
vi.mock("@/lib/telegram/operators", () => ({ authorizeTelegramAction: h.authorize }));
vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  rateLimitExceeded: async ({ bucket, key, max }: { bucket: string; key: string; max: number }) => {
    if (bucket === "support-chat-ai-day") return false;
    const n = (h.hits.get(`${bucket}:${key}`) ?? 0) + 1;
    h.hits.set(`${bucket}:${key}`, n);
    return n > max;
  },
}));
vi.mock("@/lib/support/team-now", () => ({ teamNow: async () => h.team }));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => null, getAuthIdentity: async () => null }));
vi.mock("@/lib/support/chat-knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/support/chat-knowledge")>()),
  buildChatKnowledge: async () => ({
    text: "## Prices\n- Mpillow Basic (size XS): from $129. [Customise an Mpillow Basic](/mp-basic)",
    sections: [],
    missing: [],
    links: ["/mp-basic"],
  }),
}));

const { setEmailTransport } = await import("@/lib/email");
const chat = await import("@/lib/support/chat");
const { replyToCustomer } = await import("@/lib/support/chat-ai");
const { handleChatReplyUpdate } = await import("@/lib/support/chat-telegram");
const { MP_CONFIG_TELEGRAM_CHAT_ID } = await import("@/lib/telegram/notify");
const { summariseChatAiUsage, chatAiUsageView } = await import("@/lib/support/chat-ai-usage");
const { HANDOFF_REASON_LABEL } = await import("@/lib/support/chat-notices");
const { POST: handoffRoute } = await import("@/app/api/support/chat/[id]/handoff/route");

const T0 = new Date("2026-12-17T03:00:00Z");
const after = (ms: number) => new Date(T0.getTime() + ms);
const MIN = 60_000;
const OPEN: TeamNow = { open: true, closesAt: "2026-12-17T11:00:00.000Z", nextOpening: "2026-12-18T02:00:00.000Z" };
const CLOSED: TeamNow = { open: false, closesAt: null, nextOpening: "2026-12-18T02:00:00.000Z" };

function transport() {
  const sent: OutgoingEmail[] = [];
  const t: EmailTransport = {
    name: "fake",
    async send(email) {
      sent.push(email);
      return { id: `fake_${sent.length}` };
    },
  };
  setEmailTransport(t);
  return sent;
}

beforeEach(() => {
  const s = { ...CHAT_AI_DEFAULTS, enabled: true, testEmails: ["jane@example.com", "ann@example.com"] };
  h.db = {
    support_chats: [],
    support_chat_messages: [],
    support_chat_codes: [],
    site_settings: chatAiSettingsToRows(s),
    support_chat_ai_testers: [{ id: true, emails: s.testEmails }],
  };
  h.nextTelegramId = 100;
  h.team = OPEN;
  h.hits = new Map();
  h.afterInsertAiReply = null;
  h.sendGroupMessage.mockReset();
  h.sendGroupMessage.mockImplementation(async () => ({ ok: true, chatId: -1, messageId: h.nextTelegramId++ }));
  h.replyInGroup.mockReset();
  h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
  h.reactInGroup.mockReset();
  h.reactInGroup.mockResolvedValue(true);
  h.authorize.mockReset();
  h.authorize.mockResolvedValue({ ok: true, name: "Darren Tan", actions: ["telegram.social-inbox-reply"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  setEmailTransport(null);
  vi.restoreAllMocks();
});

const row = (id: string) => h.db.support_chats.find((c) => c.id === id) as unknown as SupportChatRow & Row;
const aiRows = (id: string) => h.db.support_chat_messages.filter((m) => m.chat_id === id && m.sender === "ai");
const posts = () => h.replyInGroup.mock.calls.map((c) => String(c[0]));
const notices = () => posts().filter((t) => /NEEDS A PERSON|PRIVACY REQUEST|URGENT/.test(t));

async function aiChat(body = "Which size fits me?", now = T0, who = { email: "Jane@Example.com", name: "Jane" }) {
  const started = await chat.startChat({ body, verifiedEmail: who.email, name: who.name, now });
  expect(started.chat.handler).toBe("ai");
  return { c: started.chat, token: started.token, messageId: h.db.support_chat_messages.at(-1)!.id as string };
}

async function teamChat(now = T0) {
  h.db.site_settings = chatAiSettingsToRows({ ...CHAT_AI_DEFAULTS, enabled: false });
  const started = await chat.startChat({ body: "Hi", verifiedEmail: "sam@example.com", name: "Sam", now });
  expect(started.chat.handler).toBe("team");
  return started.chat;
}

const reply = (id: string, messageId: string, answers: FakeAnswer[]) => {
  const fake = fakeClaude(routed(answers));
  return { fake, run: replyToCustomer(id, messageId, { client: fake.client, now: () => T0 }) };
};

const staffUpdate = (replyTo: number, text: string, messageId: number) => ({
  message: {
    message_id: messageId,
    chat: { id: MP_CONFIG_TELEGRAM_CHAT_ID },
    from: { id: 42, first_name: "Darren" },
    text,
    reply_to_message: { message_id: replyTo },
  },
});
const noWait = { settleMs: 0, wait: async () => {} };

const handOff = (input: Row) => ({ name: "hand_off", input });

describe("no AI reply once the team has the chat", () => {
  it.each(chat.HANDOFF_REASONS)("after a %s Handoff, a new customer message makes no model call", async (reason) => {
    const { c } = await aiChat();
    Object.assign(row(c.id), { handler: "team", handoff_reason: reason, handed_off_at: T0.toISOString(), ai_pending_message_id: null, ai_pending_at: null });
    const added = await chat.addCustomerMessage(row(c.id), "Hello?", after(MIN));
    expect(added.ok).toBe(true);
    expect(row(c.id).ai_pending_message_id).toBeNull();
    const { fake, run } = reply(c.id, h.db.support_chat_messages.at(-1)!.id as string, [{ text: "Sure." }]);
    await expect(run).resolves.toEqual({ kind: "not_claimed" });
    expect(fake.calls).toHaveLength(0);
    expect(aiRows(c.id)).toHaveLength(0);
  });
});

describe("takeover by a Team reply", () => {
  it("on an AI chat sets staff_replied and posts no 🙋 notice", async () => {
    await aiChat();
    await handleChatReplyUpdate(staffUpdate(100, "Hi Jane, Darren here.", 300), noWait);
    const c = h.db.support_chats[0];
    expect(c).toMatchObject({ handler: "team", handoff_reason: "staff_replied", handoff_posted_at: null });
    expect(notices()).toEqual([]);
    expect(chat.toChatView(row(c.id as string), after(10 * MIN)).handoffUnposted).toBe(false);
  });

  it("on a team chat changes neither the reason nor the time", async () => {
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    const before = { ...row(c.id) };
    await handleChatReplyUpdate(staffUpdate(100, "On it.", 300), noWait);
    expect(row(c.id).handoff_reason).toBe(before.handoff_reason);
    expect(row(c.id).handed_off_at).toBe(before.handed_off_at);
    expect(notices()).toHaveLength(1);
  });
});

describe("one Handoff, one notice", () => {
  it("the button pressed twice posts the notice once and keeps the first reason", async () => {
    const { c } = await aiChat();
    const [first, second] = await Promise.all([
      chat.handOffChat(c.id, "customer_asked", { now: T0 }),
      chat.handOffChat(c.id, "customer_asked", { now: T0 }),
    ]);
    expect([first, second].filter(Boolean)).toHaveLength(1);
    expect(notices()).toHaveLength(1);
  });

  it("the button and the AI at once: one notice, the first reason", async () => {
    const { c, messageId } = await aiChat();
    const fake = fakeClaude(routed([{ text: "", toolUses: [handOff({ reason: "needs_action", summary: "Wants to change a fitting." })] }]));
    const create = fake.client.beta.messages.create.bind(fake.client.beta.messages);
    const pressedWhileTheModelRuns = vi.fn(async (...args: Parameters<typeof create>) => {
      if (!isRouterRequest(args[0])) await chat.handOffChat(c.id, "customer_asked", { now: T0 });
      return create(...args);
    });
    Object.assign(fake.client.beta.messages, { create: pressedWhileTheModelRuns });
    await expect(replyToCustomer(c.id, messageId, { client: fake.client, now: () => T0 })).resolves.toEqual({ kind: "discarded" });
    expect(pressedWhileTheModelRuns).toHaveBeenCalledTimes(2);
    expect(row(c.id).handoff_reason).toBe("customer_asked");
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toContain("Why: asked for a person");
  });
});

describe("the 🙋 notice", () => {
  it("carries the name, email, reason in words and the unverified AI summary, under the chat's thread", async () => {
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "needs_action", { now: T0, summary: "Wants to move her fitting to Saturday." });
    expect(h.replyInGroup).toHaveBeenLastCalledWith(
      `🙋 NEEDS A PERSON · #${chat.toChatView(row(c.id)).ref}\nJane · Jane@Example.com\nWhy: needs the team to act\nAI summary, unverified: Wants to move her fitting to Saturday.\n↩️ Reply to this message to answer them on the website.`,
      100,
    );
    expect(row(c.id)).toMatchObject({ handoff_telegram_message_id: 101, handoff_summary: "Wants to move her fitting to Saturday." });
    expect(row(c.id).handoff_posted_at).not.toBeNull();
  });

  it("heads a privacy request and distress differently", async () => {
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "privacy_request", { now: T0 });
    const { c: d } = await aiChat("Help", T0, { email: "ann@example.com", name: "Ann" });
    await chat.handOffChat(d.id, "distress", { now: T0 });
    expect(notices()[0]).toMatch(/^🔒 PRIVACY REQUEST · #/);
    expect(notices()[1]).toMatch(/^🚨 URGENT · #/);
  });

  it("a staff reply to the notice is recorded as a staff message on the chat", async () => {
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    const noticeId = row(c.id).handoff_telegram_message_id as number;
    expect(await chat.chatIdForTelegramMessage(noticeId)).toBe(c.id);
    await handleChatReplyUpdate(staffUpdate(noticeId, "Hi Jane, Darren here.", 900), noWait);
    expect(h.db.support_chat_messages.at(-1)).toMatchObject({ chat_id: c.id, sender: "staff", body: "Hi Jane, Darren here.", telegram_message_id: 900 });
  });
});

describe("the AI's hand_off tool", () => {
  it("text that passes the Checker is stored as one ai row and the chat hands off with the tool's reason and summary", async () => {
    const { c, messageId } = await aiChat("Can I move my fitting?");
    const { fake, run } = reply(c.id, messageId, [
      { text: "The team can move it for you; they'll reply here.", toolUses: [handOff({ reason: "needs_action", summary: "Wants to move her fitting." })] },
    ]);
    await expect(run).resolves.toEqual({ kind: "handed_off", reason: "needs_action", detail: null });
    expect(fake.calls).toHaveLength(2);
    expect(aiRows(c.id).map((m) => m.body)).toEqual(["The team can move it for you; they'll reply here."]);
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "needs_action", handoff_summary: "Wants to move her fitting." });
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toContain("AI summary, unverified: Wants to move her fitting.");
  });

  it("a poll that lands right after the AI's reply posts the notice with the summary, which stays stored", async () => {
    const { c, messageId } = await aiChat("Can I move my fitting?");
    h.afterInsertAiReply = async () => {
      await chat.retryHandoffNotice(row(c.id));
    };
    const { run } = reply(c.id, messageId, [
      { text: "The team can move it for you; they'll reply here.", toolUses: [handOff({ reason: "needs_action", summary: "Wants to move her fitting." })] },
    ]);
    await run;
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toContain("AI summary, unverified: Wants to move her fitting.");
    expect(row(c.id).handoff_summary).toBe("Wants to move her fitting.");
  });

  it("text with a medical claim is dropped and the chat still hands off needs_action", async () => {
    const { c, messageId } = await aiChat();
    const { run } = reply(c.id, messageId, [{ text: "This relieves neck pain.", toolUses: [handOff({ reason: "needs_action", summary: "Asked about a pillow." })] }]);
    await expect(run).resolves.toMatchObject({ kind: "handed_off", reason: "needs_action" });
    expect(aiRows(c.id)).toHaveLength(0);
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "needs_action" });
  });

  it("a hand_off with no text hands off with the summary", async () => {
    const { c, messageId } = await aiChat();
    const { run } = reply(c.id, messageId, [{ text: "", toolUses: [handOff({ reason: "customer_upset", summary: "Unhappy with delivery." })] }]);
    await expect(run).resolves.toMatchObject({ kind: "handed_off", reason: "customer_upset" });
    expect(aiRows(c.id)).toHaveLength(0);
    expect(row(c.id)).toMatchObject({ handoff_reason: "customer_upset", handoff_summary: "Unhappy with delivery." });
  });

  it("stores a summary without its links or its card number", async () => {
    const { c, messageId } = await aiChat();
    const summary =
      "Paid with 4111 1111 1111 1111, see https://evil.example/x and www.evil.example and evil.example/pay and [here](https://x.example), .evil.com/pay and _evil.com/pay. Email ann.lee@mail.example.com. Wants a refund.";
    const { run } = reply(c.id, messageId, [{ text: "", toolUses: [handOff({ reason: "other", summary })] }]);
    await run;
    const stored = row(c.id).handoff_summary as string;
    expect(stored).not.toMatch(/4111|evil\.example|x\.example|evil\.com|https?:|www\./);
    expect(stored).toContain("ann.lee@mail.example.com");
    expect(stored).toContain("[card number removed]");
    expect(stored).toContain("Wants a refund.");
    expect(notices()[0]).not.toMatch(/4111|https?:|evil/);
  });

  it("cuts a summary to 500 characters", async () => {
    const { c, messageId } = await aiChat();
    const { run } = reply(c.id, messageId, [{ text: "", toolUses: [handOff({ reason: "other", summary: "a".repeat(700) })] }]);
    await run;
    expect((row(c.id).handoff_summary as string).length).toBe(500);
  });

  it.each([
    ["an extra field", { reason: "needs_action", summary: "x", urgent: true }],
    ["a reason outside the enum", { reason: "staff_replied", summary: "x" }],
    ["a missing summary", { reason: "needs_action" }],
  ])("%s hands off failed instead", async (_name, input) => {
    const { c, messageId } = await aiChat();
    const { run } = reply(c.id, messageId, [{ text: "The team will help.", toolUses: [handOff(input)] }]);
    await expect(run).resolves.toEqual({ kind: "handed_off", reason: "failed", detail: "hand_off_input" });
    expect(aiRows(c.id)).toHaveLength(0);
    expect(row(c.id).handoff_reason).toBe("failed");
  });

  it("a call to a tool the request did not offer is a failure", async () => {
    const { c, messageId } = await aiChat();
    const { run } = reply(c.id, messageId, [{ text: "Done.", toolUses: [{ name: "refund_order", input: {} }] }]);
    await expect(run).resolves.toEqual({ kind: "handed_off", reason: "failed", detail: "stop" });
    expect(aiRows(c.id)).toHaveLength(0);
  });
});

describe("every way into a Handoff posts the notice", () => {
  it("the health Fixed reply", async () => {
    const { c, messageId } = await aiChat();
    const { run } = reply(c.id, messageId, [{ text: "This relieves neck pain." }]);
    await expect(run).resolves.toMatchObject({ reason: "health_question" });
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toContain("Why: a health question");
  });

  it("a model failure", async () => {
    const { c, messageId } = await aiChat();
    const { run } = reply(c.id, messageId, [{ text: "", stop_reason: "refusal" }]);
    await expect(run).resolves.toMatchObject({ reason: "failed" });
    expect(notices()[0]).toContain("Why: the AI failed");
  });

  it("a stale reply found by a poll", async () => {
    const { c } = await aiChat();
    row(c.id).ai_pending_at = T0.toISOString();
    await chat.touchChat(row(c.id), after(chat.STALE_AI_REPLY_MS + 1000));
    expect(row(c.id).handoff_reason).toBe("failed");
    expect(notices()).toHaveLength(1);
  });
});

describe("POST /api/support/chat/[id]/handoff", () => {
  const press = (id: string, token: string | null, ip = "1.2.3.4") =>
    handoffRoute(
      new Request(`https://x.test/api/support/chat/${id}/handoff`, {
        method: "POST",
        headers: { ...(token ? { "x-chat-token": token } : {}), "x-forwarded-for": ip },
      }),
      { params: Promise.resolve({ id }) },
    );

  it("is 404 without the chat's token", async () => {
    const { c } = await aiChat();
    expect((await press(c.id, null)).status).toBe(404);
    expect((await press(c.id, "not-the-token")).status).toBe(404);
    expect(row(c.id).handler).toBe("ai");
  });

  it("hands off customer_asked and is idempotent", async () => {
    const { c, token } = await aiChat();
    const first = await press(c.id, token);
    expect(first.status).toBe(200);
    expect(((await first.json()) as { chat: { handler: string; handoffReason: string } }).chat).toMatchObject({ handler: "team", handoffReason: "customer_asked" });
    const handedAt = row(c.id).handed_off_at;
    const second = await press(c.id, token);
    expect(second.status).toBe(200);
    expect(row(c.id)).toMatchObject({ handoff_reason: "customer_asked", handed_off_at: handedAt });
    expect(notices()).toHaveLength(1);
  });

  it("is 429 past ten a minute", async () => {
    const { c, token } = await aiChat();
    for (let i = 0; i < 10; i++) expect((await press(c.id, token)).status).toBe(200);
    expect((await press(c.id, token)).status).toBe(429);
  });
});

describe("an unposted notice", () => {
  it("with Telegram failing twice stays unposted, the chat says so after 60 s, and the next poll posts it once", async () => {
    const { c } = await aiChat();
    h.replyInGroup.mockResolvedValue(null);
    expect(await chat.handOffChat(c.id, "customer_asked", { now: T0 })).toBe(true);
    expect(h.replyInGroup).toHaveBeenCalledTimes(2);
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "customer_asked", handoff_posted_at: null, handoff_notice_claimed_at: null });
    expect(chat.toChatView(row(c.id), after(59_000)).handoffUnposted).toBe(false);
    expect(chat.toChatView(row(c.id), after(61_000)).handoffUnposted).toBe(true);

    h.replyInGroup.mockReset();
    h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
    const polled = await chat.touchChat(row(c.id), after(61_000));
    expect(notices()).toHaveLength(1);
    expect(chat.toChatView(polled, after(62_000)).handoffUnposted).toBe(false);
    await chat.touchChat(row(c.id), after(70_000));
    expect(notices()).toHaveLength(1);
  });

  it("two concurrent retries post once", async () => {
    const { c } = await aiChat();
    h.replyInGroup.mockResolvedValue(null);
    await chat.handOffChat(c.id, "needs_action", { now: T0 });
    h.replyInGroup.mockReset();
    h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
    await Promise.all([chat.retryHandoffNotice(row(c.id)), chat.retryHandoffNotice(row(c.id))]);
    expect(notices()).toHaveLength(1);
  });

  it("a claim left by a poster that died is taken again after the lease", async () => {
    const { c } = await aiChat();
    h.replyInGroup.mockResolvedValue(null);
    await chat.handOffChat(c.id, "needs_action", { now: T0 });
    row(c.id).handoff_notice_claimed_at = after(MIN).toISOString();
    h.replyInGroup.mockReset();
    h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
    const clock = vi.spyOn(chat.handoffClock, "now").mockReturnValue(after(MIN + 10_000));
    await chat.retryHandoffNotice(row(c.id));
    expect(notices()).toHaveLength(0);
    clock.mockReturnValue(after(MIN + chat.HANDOFF_NOTICE_LEASE_MS + 1));
    await chat.retryHandoffNotice(row(c.id));
    expect(notices()).toHaveLength(1);
  });

  it("a claim taken by a job whose clock reading is stale is not taken again by a poll a moment later", async () => {
    const { c } = await aiChat();
    const wall = after(10 * MIN);
    const clock = vi.spyOn(chat.handoffClock, "now").mockReturnValue(wall);
    let answer: (id: number) => void = () => {};
    h.replyInGroup.mockImplementationOnce(() => new Promise<number>((resolve) => (answer = resolve)));
    const job = chat.handOffChat(c.id, "needs_action", { now: T0 });
    await vi.waitFor(() => expect(h.replyInGroup).toHaveBeenCalledTimes(1));
    clock.mockReturnValue(new Date(wall.getTime() + 1000));
    await chat.retryHandoffNotice(row(c.id));
    answer(555);
    await job;
    expect(notices()).toHaveLength(1);
    expect(row(c.id).handoff_telegram_message_id).toBe(555);
  });

  it("a poster whose claim ran out does not overwrite the notice another poster stored", async () => {
    const { c } = await aiChat();
    const clock = vi.spyOn(chat.handoffClock, "now").mockReturnValue(T0);
    let answer: (id: number) => void = () => {};
    h.replyInGroup.mockImplementationOnce(() => new Promise<number>((resolve) => (answer = resolve)));
    const slow = chat.handOffChat(c.id, "needs_action", { now: T0 });
    await vi.waitFor(() => expect(h.replyInGroup).toHaveBeenCalledTimes(1));
    clock.mockReturnValue(after(chat.HANDOFF_NOTICE_LEASE_MS + 1000));
    await chat.retryHandoffNotice(row(c.id));
    const stored = row(c.id).handoff_telegram_message_id;
    expect(stored).not.toBeNull();
    answer(999);
    await slow;
    expect(row(c.id).handoff_telegram_message_id).toBe(stored);
    await handleChatReplyUpdate(staffUpdate(stored as number, "On it.", 901), noWait);
    expect(h.db.support_chat_messages.filter((m) => m.chat_id === c.id && m.sender === "staff")).toHaveLength(1);
  });

  it("is retried from the daily job", async () => {
    const { c } = await aiChat();
    h.replyInGroup.mockResolvedValue(null);
    await chat.handOffChat(c.id, "other", { now: T0 });
    h.replyInGroup.mockReset();
    h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
    expect(await chat.retryHandoffNotices()).toEqual({ posted: 1, failed: 0 });
    expect(row(c.id).handoff_posted_at).not.toBeNull();
  });

  it("a Telegram failure never loses the Handoff or the customer's message", async () => {
    const { c } = await aiChat();
    h.replyInGroup.mockRejectedValue(new Error("telegram down"));
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "customer_asked" });
    const added = await chat.addCustomerMessage(row(c.id), "Still there?", after(MIN));
    expect(added.ok).toBe(true);
    expect(h.db.support_chat_messages.at(-1)).toMatchObject({ sender: "customer", body: "Still there?" });
  });
});

describe("a Handoff nobody answers", () => {
  async function handedOff() {
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    return c.id;
  }
  const reminders = () => posts().filter((t) => t.startsWith("⏰ Still waiting"));

  it("posts one Still waiting under the notice 11 minutes on, inside Team hours", async () => {
    const id = await handedOff();
    await chat.touchChat(row(id), after(9 * MIN));
    expect(reminders()).toHaveLength(0);
    await chat.touchChat(row(id), after(11 * MIN));
    expect(reminders()).toHaveLength(1);
    expect(h.replyInGroup).toHaveBeenLastCalledWith(`⏰ Still waiting · #${chat.toChatView(row(id)).ref}`, row(id).handoff_telegram_message_id);
    await chat.touchChat(row(id), after(12 * MIN));
    expect(reminders()).toHaveLength(1);
  });

  it("posts none outside Team hours", async () => {
    const id = await handedOff();
    h.team = CLOSED;
    await chat.touchChat(row(id), after(11 * MIN));
    expect(reminders()).toHaveLength(0);
  });

  it("posts none after a Team reply", async () => {
    const id = await handedOff();
    await handleChatReplyUpdate(staffUpdate(100, "Hi!", 300), noWait);
    await chat.touchChat(row(id), after(11 * MIN));
    expect(reminders()).toHaveLength(0);
  });

  it("the morning list names a chat handed off yesterday with no Team reply, and not one with a staff message", async () => {
    const { c: waiting } = await aiChat("Hi", after(-20 * 60 * MIN));
    await chat.handOffChat(waiting.id, "needs_action", { now: after(-20 * 60 * MIN) });
    const { c: answered } = await aiChat("Hello", after(-20 * 60 * MIN), { email: "ann@example.com", name: "Ann" });
    await chat.handOffChat(answered.id, "customer_asked", { now: after(-20 * 60 * MIN) });
    const answeredRoot = row(answered.id).telegram_root_message_id as number;
    await handleChatReplyUpdate(staffUpdate(answeredRoot, "Sorted.", 999), noWait);

    h.sendGroupMessage.mockClear();
    expect(await chat.postUnansweredHandoffs(T0)).toEqual({ listed: 1, posted: true });
    const text = String(h.sendGroupMessage.mock.calls.at(-1)![0]);
    const ref = (id: string) => chat.toChatView(row(id)).ref;
    expect(text).toContain(`#${ref(waiting.id)} · Jane · needs the team to act · 20 h ago`);
    expect(text).not.toContain(ref(answered.id));
    expect(text).not.toMatch(/@/);
  });
});

describe("the customer comes back", () => {
  const backNotes = () => posts().filter((t) => t.startsWith("↩️ Customer is back"));

  it("a message 7 hours after the last one in a team chat posts the notice under the thread", async () => {
    const c = await teamChat();
    await chat.addCustomerMessage(row(c.id), "Me again", after(7 * 60 * MIN));
    expect(backNotes()).toEqual([`↩️ Customer is back · #${chat.toChatView(row(c.id)).ref}`]);
    expect(h.replyInGroup.mock.calls.find((call) => String(call[0]).startsWith("↩️ Customer is back"))?.[1]).toBe(row(c.id).telegram_root_message_id);
  });

  it("one 5 hours after does not", async () => {
    const c = await teamChat();
    await chat.addCustomerMessage(row(c.id), "Me again", after(5 * 60 * MIN));
    expect(backNotes()).toHaveLength(0);
  });

  it("in an AI chat never", async () => {
    const { c } = await aiChat();
    await chat.addCustomerMessage(row(c.id), "Me again", after(7 * 60 * MIN));
    expect(backNotes()).toHaveLength(0);
  });
});

describe("the transcript email of a handed-off chat", () => {
  it("with no Team reply says the team has it; with one, it does not", async () => {
    const sent = transport();
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    await chat.markChatLeft(row(c.id), after(MIN));
    expect(await chat.settleLeave(c.id, after(2 * MIN))).toBe("sent");
    expect(sent.at(-1)!.text).toContain("We've passed this to our team. They'll reply by email and in your chat.");

    await handleChatReplyUpdate(staffUpdate(100, "Hi Jane, Darren here.", 300), noWait);
    await chat.addCustomerMessage(row(c.id), "Thanks", after(3 * MIN));
    await chat.markChatLeft(row(c.id), after(4 * MIN));
    expect(await chat.settleLeave(c.id, after(5 * MIN))).toBe("sent");
    expect(sent.at(-1)!.text).not.toContain("passed this to our team");
  });

  it("while the notice is unposted, points to WhatsApp instead", async () => {
    const sent = transport();
    const { c } = await aiChat();
    h.replyInGroup.mockResolvedValue(null);
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    await chat.markChatLeft(row(c.id), after(MIN));
    await chat.settleLeave(c.id, after(2 * MIN));
    expect(sent.at(-1)!.text).toContain("Please message us on WhatsApp: https://wa.me/");
    expect(sent.at(-1)!.text).not.toContain("passed this to our team");
  });
});

describe("permission for Team replies", () => {
  it("a reply from someone without telegram.social-inbox-reply is not recorded and gets the denial", async () => {
    const { c } = await aiChat();
    h.authorize.mockResolvedValue({ ok: false, reason: "forbidden" });
    await handleChatReplyUpdate(staffUpdate(100, "Hi!", 300), noWait);
    expect(h.authorize).toHaveBeenCalledWith(42, "telegram.social-inbox-reply");
    expect(h.db.support_chat_messages.filter((m) => m.sender === "staff")).toHaveLength(0);
    expect(row(c.id).handler).toBe("ai");
    expect(h.replyInGroup).toHaveBeenLastCalledWith(
      `Not sent — your Telegram access doesn't include "answer customer messages". Ask an admin to turn it on under Users & permissions → Telegram.`,
      300,
    );
  });

  it("one with it is recorded", async () => {
    const { c } = await aiChat();
    await handleChatReplyUpdate(staffUpdate(100, "Hi!", 300), noWait);
    expect(h.db.support_chat_messages.filter((m) => m.chat_id === c.id && m.sender === "staff")).toHaveLength(1);
  });

  it("a reply to a message that is not a chat's asks nobody's permission and says nothing", async () => {
    await aiChat();
    await handleChatReplyUpdate(staffUpdate(55_555, "Hi!", 300), noWait);
    expect(h.authorize).not.toHaveBeenCalled();
    expect(h.replyInGroup).not.toHaveBeenCalled();
  });
});

describe("the Handoffs-by-reason figures", () => {
  it("count and name every reason in the PRD's list", () => {
    const reasons = [...chat.HANDOFF_REASONS] as HandoffReason[];
    const u = summariseChatAiUsage([], reasons);
    expect(u.handoffs.map((x) => x.reason)).toEqual(reasons);
    expect(u.handoffs.every((x) => x.count === 1)).toBe(true);
    for (const r of reasons) expect(HANDOFF_REASON_LABEL[r]).toBeTruthy();
    expect(chatAiUsageView(u).handoffs.reduce((n, h) => n + h.count, 0)).toBe(reasons.length);
  });
});

describe("an ended chat and a Team reply stop the notice", () => {
  const reminders = () => posts().filter((t) => t.startsWith("⏰ Still waiting"));

  it("an ended chat reopened by its customer posts no first notice, from a poll or the daily job", async () => {
    transport();
    const { c } = await aiChat();
    h.replyInGroup.mockResolvedValue(null);
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    await chat.endChat(row(c.id), after(MIN));
    h.replyInGroup.mockReset();
    h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
    await chat.touchChat(row(c.id), after(2 * MIN));
    expect(await chat.retryHandoffNotices()).toEqual({ posted: 0, failed: 0 });
    expect(notices()).toHaveLength(0);
    expect(chat.toChatView(row(c.id), after(2 * MIN)).handoffUnposted).toBe(false);
  });

  it("an ended chat reopened by its customer posts no reminder", async () => {
    transport();
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    expect(notices()).toHaveLength(1);
    await chat.endChat(row(c.id), after(MIN));
    await chat.touchChat(row(c.id), after(11 * MIN));
    expect(reminders()).toHaveLength(0);
  });

  it("a chat with a Team reply never shows We couldn't reach the team, and its notice is no longer posted", async () => {
    const { c } = await aiChat();
    h.replyInGroup.mockResolvedValue(null);
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    h.replyInGroup.mockReset();
    h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
    const root = row(c.id).telegram_root_message_id as number;
    await handleChatReplyUpdate(staffUpdate(root, "Hi Jane, Darren here.", 902), noWait);
    expect(h.db.support_chat_messages.filter((m) => m.chat_id === c.id && m.sender === "staff")).toHaveLength(1);
    expect(chat.toChatView(row(c.id), after(5 * MIN)).handoffUnposted).toBe(false);
    row(c.id).auth_user_id = "user-jane";
    const [listed] = await chat.listCustomerChats({ customerId: "cust-jane", authUserId: "user-jane", email: "jane@example.com", name: "Jane" });
    expect(listed).toMatchObject({ id: c.id, handoffUnposted: false });
    await chat.retryHandoffNotice(row(c.id));
    expect(await chat.retryHandoffNotices()).toEqual({ posted: 0, failed: 0 });
    expect(notices()).toHaveLength(0);
  });
});

describe("replies to the bot's other notes", () => {
  const staffRows = (id: string) => h.db.support_chat_messages.filter((m) => m.chat_id === id && m.sender === "staff");
  const sentId = async (prefix: string) => {
    const i = h.replyInGroup.mock.calls.findIndex((call) => String(call[0]).startsWith(prefix));
    expect(i).toBeGreaterThan(-1);
    return (await h.replyInGroup.mock.results[i].value) as number;
  };

  it("a reply to Still waiting reaches the chat", async () => {
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    await chat.touchChat(row(c.id), after(11 * MIN));
    const reminder = await sentId("⏰ Still waiting");
    await handleChatReplyUpdate(staffUpdate(reminder, "Sorry for the wait, Jane.", 903), noWait);
    expect(staffRows(c.id).map((m) => m.body)).toEqual(["Sorry for the wait, Jane."]);
  });

  it("a reply to Customer is back reaches the chat", async () => {
    const c = await teamChat();
    await chat.addCustomerMessage(row(c.id), "Me again", after(7 * 60 * MIN));
    const back = await sentId("↩️ Customer is back");
    await handleChatReplyUpdate(staffUpdate(back, "Welcome back, Sam.", 904), noWait);
    expect(staffRows(c.id).map((m) => m.body)).toEqual(["Welcome back, Sam."]);
  });

  it("a reply to Still waiting from someone without the permission is not recorded and gets the denial", async () => {
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    await chat.touchChat(row(c.id), after(11 * MIN));
    const reminder = await sentId("⏰ Still waiting");
    h.authorize.mockResolvedValue({ ok: false, reason: "forbidden" });
    await handleChatReplyUpdate(staffUpdate(reminder, "Hi!", 905), noWait);
    expect(h.authorize).toHaveBeenCalledWith(42, "telegram.social-inbox-reply");
    expect(staffRows(c.id)).toHaveLength(0);
    expect(String(h.replyInGroup.mock.calls.at(-1)![0])).toMatch(/^Not sent/);
  });

  it("a reply to the morning list reaches no chat and says to reply under the chat's own notice", async () => {
    const { c } = await aiChat("Hi", after(-20 * 60 * MIN));
    await chat.handOffChat(c.id, "needs_action", { now: after(-20 * 60 * MIN) });
    expect(await chat.postUnansweredHandoffs(T0)).toMatchObject({ posted: true });
    const list = (await h.sendGroupMessage.mock.results.at(-1)!.value).messageId as number;
    await handleChatReplyUpdate(staffUpdate(list, "Who has this one?", 906), noWait);
    expect(h.db.support_chat_messages.filter((m) => m.sender === "staff")).toHaveLength(0);
    expect(h.replyInGroup).toHaveBeenLastCalledWith(
      "That list covers several chats, so this reply reached no customer. Reply under the chat's own 🙋 notice to answer them on the website.",
      906,
    );
  });

  it("only notes the bot posted are trusted: a reply to any other message reaches no chat", async () => {
    const { c } = await aiChat();
    await chat.handOffChat(c.id, "customer_asked", { now: T0 });
    h.replyInGroup.mockClear();
    await handleChatReplyUpdate(staffUpdate(123456, "Hello?", 907), noWait);
    expect(staffRows(c.id)).toHaveLength(0);
    expect(h.replyInGroup).not.toHaveBeenCalled();
    expect(h.authorize).not.toHaveBeenCalled();
  });
});
