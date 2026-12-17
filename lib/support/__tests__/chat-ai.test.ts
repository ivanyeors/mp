import Anthropic from "@anthropic-ai/sdk";
import type { MessageCreateParamsBase } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailTransport, OutgoingEmail } from "@/lib/email/types";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { fakeClaude, type FakeAnswer } from "@/lib/ai/__tests__/fake-claude";
import { CHAT_AI_DEFAULTS, chatAiSettingsToRows, type ChatAiSettings } from "@/lib/ai/chat-settings";
import type { SupportChatRow } from "@/lib/support/chat";
import type { TeamNow } from "@/lib/support/team-hours";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  tables: [] as string[],
  sendGroupMessage: vi.fn(),
  replyInGroup: vi.fn(),
  reactInGroup: vi.fn(),
  rate: vi.fn(),
  nextTelegramId: 100,
  team: null as TeamNow | null,
}));

function insertAiReply(args: Row) {
  const chat = h.db.support_chats.find((c) => c.id === args.p_chat_id);
  const count = h.db.support_chat_messages.filter((m) => m.chat_id === args.p_chat_id).length;
  if (!chat || chat.handler !== "ai" || chat.status !== "open" || chat.ai_pending_message_id !== args.p_answers || count >= 200) {
    return null;
  }
  const id = `support_chat_messages-${h.db.support_chat_messages.length + 1}`;
  h.db.support_chat_messages.push({
    id,
    chat_id: args.p_chat_id,
    sender: "ai",
    body: args.p_body,
    staff_name: null,
    telegram_message_id: null,
    created_at: new Date().toISOString(),
    ai_expert: args.p_expert,
    ai_model: args.p_model,
    ai_input_tokens: args.p_in,
    ai_output_tokens: args.p_out,
  });
  Object.assign(chat, { last_message_at: new Date().toISOString(), ai_pending_message_id: null, ai_pending_at: null });
  return id;
}

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const admin = fakeSupabaseAdmin(h.db);
    return {
      from: (t: string) => {
        h.tables.push(t);
        return admin.from(t);
      },
      rpc: async (fn: string, args: Row) => {
        h.tables.push(`rpc:${fn}`);
        if (fn !== "insert_ai_reply") return { data: null, error: { message: `no rpc ${fn}` } };
        return { data: insertAiReply(args), error: null };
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
vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  rateLimitExceeded: h.rate,
}));
vi.mock("@/lib/support/team-now", () => ({ teamNow: async () => h.team }));
vi.mock("@/lib/support/chat-knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/support/chat-knowledge")>()),
  buildChatKnowledge: async () => ({
    text: "## Prices\n- Mpillow Basic (size XS): from $129. [Customise an Mpillow Basic](/mp-basic)",
    sections: [],
    missing: [],
    links: ["/mp-basic", "/appointments"],
  }),
}));

const { setEmailTransport } = await import("@/lib/email");
const chat = await import("@/lib/support/chat");
const { replyToCustomer, transcriptMessages, AI_DAY_BUCKET } = await import("@/lib/support/chat-ai");
const { FIXED_REPLIES } = await import("@/lib/support/chat-fixed-replies");
const { handleChatReplyUpdate } = await import("@/lib/support/chat-telegram");
const { MP_CONFIG_TELEGRAM_CHAT_ID } = await import("@/lib/telegram/notify");

const T0 = new Date("2026-12-17T06:05:00Z");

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

function settings(patch: Partial<ChatAiSettings> = {}) {
  const s = { ...CHAT_AI_DEFAULTS, enabled: true, testEmails: ["jane@example.com"], ...patch };
  h.db.site_settings = chatAiSettingsToRows(s);
  h.db.support_chat_ai_testers = [{ id: true, emails: s.testEmails }];
}

beforeEach(() => {
  h.db = { support_chats: [], support_chat_messages: [], support_chat_codes: [], site_settings: [], support_chat_ai_testers: [] };
  h.tables = [];
  h.nextTelegramId = 100;
  h.team = { open: true, closesAt: "2026-12-17T11:00:00.000Z", nextOpening: "2026-12-18T02:00:00.000Z" };
  h.sendGroupMessage.mockReset();
  h.sendGroupMessage.mockImplementation(async () => ({ ok: true, chatId: -1, messageId: h.nextTelegramId++ }));
  h.replyInGroup.mockReset();
  h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
  h.reactInGroup.mockReset();
  h.reactInGroup.mockResolvedValue(true);
  h.rate.mockReset();
  h.rate.mockResolvedValue(false);
  settings();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  setEmailTransport(null);
  vi.restoreAllMocks();
});

const row = (id: string) => h.db.support_chats.find((c) => c.id === id) as unknown as SupportChatRow & Row;
const aiRows = (id: string) => h.db.support_chat_messages.filter((m) => m.chat_id === id && m.sender === "ai");

async function aiChat(body = "Which size fits me?") {
  const { chat: c, message } = await chat.startChat({ body, verifiedEmail: "Jane@Example.com", now: T0 });
  expect(c.handler).toBe("ai");
  return { c, messageId: h.db.support_chat_messages.at(-1)!.id as string, message };
}

const reply = (id: string, messageId: string, answers: FakeAnswer[], extra: { now?: () => Date; deadlineMs?: number } = {}) => {
  const fake = fakeClaude(answers);
  return { fake, run: replyToCustomer(id, messageId, { client: fake.client, now: () => T0, ...extra }) };
};

describe("the off switch and the Handler", () => {
  it("makes no model call while off, and hands the chat off switched_off", async () => {
    const { c, messageId } = await aiChat();
    settings({ enabled: false });
    const { fake, run } = reply(c.id, messageId, [{ text: "Hi" }]);
    await expect(run).resolves.toMatchObject({ kind: "handed_off", reason: "switched_off" });
    expect(fake.calls).toHaveLength(0);
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "switched_off", ai_pending_at: null });
    expect(aiRows(c.id)).toHaveLength(0);
  });

  it("makes no call and changes nothing in a chat the team handles", async () => {
    settings({ enabled: false });
    const { chat: c } = await chat.startChat({ body: "Hi", verifiedEmail: "jane@example.com", now: T0 });
    settings();
    const before = JSON.stringify(row(c.id));
    const { fake, run } = reply(c.id, h.db.support_chat_messages[0].id as string, [{ text: "Hi" }]);
    await expect(run).resolves.toEqual({ kind: "not_claimed" });
    expect(fake.calls).toHaveLength(0);
    expect(JSON.stringify(row(c.id))).toBe(before);
  });
});

describe("a reply", () => {
  it("is stored with its usage, posted under the customer's Telegram message, and clears the pending pair", async () => {
    const { c, messageId } = await aiChat();
    const { run } = reply(c.id, messageId, [
      { text: "Most side sleepers pick **Mpillow Basic**. [Customise an Mpillow Basic](/mp-basic)", usage: { input_tokens: 1200, output_tokens: 60 } },
    ]);
    await expect(run).resolves.toMatchObject({ kind: "replied" });
    expect(aiRows(c.id)).toEqual([
      expect.objectContaining({ ai_expert: "general", ai_model: "claude-opus-5-5", ai_input_tokens: 1200, ai_output_tokens: 60 }),
    ]);
    expect(row(c.id)).toMatchObject({ handler: "ai", ai_pending_message_id: null, ai_pending_at: null, handoff_reason: null });
    const [text, replyTo] = h.replyInGroup.mock.calls[0];
    expect(text.startsWith(`🤖 #${chat.toChatView(c).ref} · AI assistant\nMost side sleepers pick Mpillow Basic. `)).toBe(true);
    expect(text).toMatch(/Customise an Mpillow Basic: https?:\/\/\S+\/mp-basic$/);
    expect(text).not.toContain("**");
    expect(replyTo).toBe(h.db.support_chat_messages[0].telegram_message_id);
    expect(aiRows(c.id)[0].telegram_message_id).toBe(101);
  });

  it("sums cached tokens into the input count", async () => {
    const { c, messageId } = await aiChat();
    const fake = fakeClaude([
      { text: "Yes.", usage: { input_tokens: 10, cache_read_input_tokens: 3000, cache_creation_input_tokens: 5, output_tokens: 4 } },
    ]);
    await replyToCustomer(c.id, messageId, { client: fake.client, now: () => T0 });
    expect(aiRows(c.id)[0]).toMatchObject({ ai_input_tokens: 3015, ai_output_tokens: 4 });
  });

  it("a staff reply to the AI's Telegram post is recorded on the same chat and takes it over", async () => {
    const { c, messageId } = await aiChat();
    await reply(c.id, messageId, [{ text: "We open at 10am." }]).run;
    const aiTelegramId = aiRows(c.id)[0].telegram_message_id as number;
    await expect(chat.chatIdForTelegramMessage(aiTelegramId)).resolves.toBe(c.id);

    await handleChatReplyUpdate(
      {
        message: {
          message_id: 900,
          chat: { id: MP_CONFIG_TELEGRAM_CHAT_ID },
          from: { id: 1, first_name: "Darren" },
          text: "Darren here, I'll take it from here.",
          reply_to_message: { message_id: aiTelegramId },
        },
      },
      { wait: async () => {} },
    );
    expect(h.db.support_chat_messages.at(-1)).toMatchObject({ chat_id: c.id, sender: "staff", staff_name: "Darren" });
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "staff_replied" });
  });
});

describe("failure is a Handoff", () => {
  const cases: [string, FakeAnswer, string][] = [
    ["an API error", { text: "", error: new Anthropic.APIError(500, undefined, "overloaded", undefined) }, "model_error"],
    ["the deadline", { text: "", hang: true }, "deadline"],
    ["a refusal", { text: "I can't help with that.", stop_reason: "refusal" }, "stop"],
    ["max_tokens", { text: "Most people", stop_reason: "max_tokens" }, "stop"],
    ["an empty text", { text: "   " }, "length"],
    ["a heading", { text: "# Sizes\nXS fits most" }, "format"],
    ["an unknown price", { text: "That one is $99." }, "price"],
    ["an invented page", { text: "[Get a free pillow](/free-pillow)" }, "link"],
  ];
  for (const [name, answer, detail] of cases) {
    it(`${name} leaves no ai row and hands off failed (${detail})`, async () => {
      const { c, messageId } = await aiChat();
      const { run } = reply(c.id, messageId, [answer], { deadlineMs: 20 });
      await expect(run).resolves.toEqual({ kind: "handed_off", reason: "failed", detail });
      expect(aiRows(c.id)).toHaveLength(0);
      expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "failed", handoff_detail: detail, ai_pending_at: null });
      expect(row(c.id).handed_off_at).toBeTruthy();
    });
  }

  it("asks for at most 20 seconds and one retry, and aborts at the job's deadline", async () => {
    const { c, messageId } = await aiChat();
    const { fake, run } = reply(c.id, messageId, [{ text: "", hang: true }], { deadlineMs: 20 });
    await run;
    expect(fake.options[0]).toMatchObject({ timeout: 20_000, maxRetries: 1 });
    expect(fake.options[0]?.signal?.aborted).toBe(true);
  });

  it("a database error mid-job still hands off failed", async () => {
    const { c, messageId } = await aiChat();
    h.replyInGroup.mockRejectedValueOnce(new Error("telegram exploded"));
    await expect(reply(c.id, messageId, [{ text: "Yes, we do." }]).run).resolves.toMatchObject({ kind: "handed_off", reason: "failed" });
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "failed" });
  });
});

describe("health", () => {
  it("stores the health Fixed reply instead of a medical claim and hands off health_question", async () => {
    const { c, messageId } = await aiChat();
    await expect(reply(c.id, messageId, [{ text: "Mpillow Premium relieves neck pain for most people." }]).run).resolves.toMatchObject({
      kind: "handed_off",
      reason: "health_question",
    });
    expect(aiRows(c.id)).toEqual([
      expect.objectContaining({
        body: FIXED_REPLIES.health,
        ai_expert: "fixed:health",
        ai_model: null,
        ai_input_tokens: null,
        ai_output_tokens: null,
      }),
    ]);
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "health_question" });
    expect(h.replyInGroup.mock.calls[0][0]).toContain(FIXED_REPLIES.health);
  });
});

describe("the request", () => {
  it("ends with a system line giving the Singapore date and time, outside the cached block", async () => {
    const one = await aiChat();
    const first = reply(one.c.id, one.messageId, [{ text: "Yes." }]);
    await first.run;
    const two = await aiChat("Second chat");
    const second = reply(two.c.id, two.messageId, [{ text: "Yes." }], { now: () => new Date(T0.getTime() + 60_000) });
    await second.run;

    const a = first.fake.calls[0];
    const b = second.fake.calls[0];
    expect(a.messages.at(-1)).toEqual({ role: "system", content: "Now: Thursday, 17 December 2026 at 14:05, Singapore time. Team: open." });
    expect(b.messages.at(-1)?.content).toContain("14:06");
    expect(JSON.stringify(a.system)).toBe(JSON.stringify(b.system));
    expect(JSON.stringify(a.system)).not.toMatch(/14:0|December|Thursday/);
  });

  it("says when the team is back, outside Team hours", async () => {
    h.team = { open: false, closesAt: null, nextOpening: "2026-12-18T02:00:00.000Z" };
    const { c, messageId } = await aiChat();
    const { fake, run } = reply(c.id, messageId, [{ text: "Yes." }]);
    await run;
    expect(fake.calls[0].messages.at(-1)?.content).toMatch(/Team: closed, back tomorrow at 10am\.$/);
  });

  it("carries the Chat knowledge in one cached system block, offers no tools and reads no personal table", async () => {
    const { c } = await aiChat();
    await chat.addCustomerMessage(row(c.id), "And for a back sleeper?", T0);
    h.tables = [];
    const { fake, run } = reply(c.id, h.db.support_chat_messages.at(-1)!.id as string, [{ text: "Yes." }]);
    await run;
    const params = fake.calls[0];
    expect(params).toMatchObject({ model: "claude-opus-5-5", max_tokens: 2000, output_config: { effort: "low" }, fallbacks: "default" });
    expect((params as unknown as { betas: string[] }).betas).toEqual(["server-side-fallback-2026-07-01"]);
    const system = params.system as { type: string; text: string; cache_control?: unknown }[];
    expect(system).toHaveLength(1);
    expect(system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(system[0].text).toContain("Mpillow Basic (size XS): from $129");
    expect(params.tools).toBeUndefined();
    expect(params.messages.slice(0, -1)).toEqual([{ role: "user", content: "Which size fits me?\n\nAnd for a back sleeper?" }]);
    expect(JSON.stringify(params.messages)).not.toMatch(/staff|jane@example\.com/i);
    expect(new Set(h.tables)).toEqual(new Set(["support_chats", "support_chat_messages", "site_settings", "support_chat_ai_testers", "rpc:insert_ai_reply"]));
  });

  it("turns the transcript into alternating turns that start with the customer, and refuses a Team reply", () => {
    const m = (sender: "customer" | "ai" | "staff", body: string) => ({ sender, body });
    expect(transcriptMessages([m("ai", "stray"), m("customer", "a"), m("customer", "b"), m("ai", "c"), m("customer", "d")])).toEqual([
      { role: "user", content: "a\n\nb" },
      { role: "assistant", content: "c" },
      { role: "user", content: "d" },
    ]);
    expect(() => transcriptMessages([m("customer", "a"), m("staff", "b")])).toThrow(/Team reply/);
  });
});

describe("ceilings", () => {
  it("hands off cap_reached with no call once the chat has repliesPerChat AI replies", async () => {
    settings({ repliesPerChat: 2 });
    const { c } = await aiChat();
    for (const body of ["One", "Two"]) h.db.support_chat_messages.push({ id: `x-${body}`, chat_id: c.id, sender: "ai", body, created_at: T0.toISOString() });
    await chat.addCustomerMessage(row(c.id), "Three?", T0);
    const { fake, run } = reply(c.id, h.db.support_chat_messages.at(-1)!.id as string, [{ text: "Yes." }]);
    await expect(run).resolves.toMatchObject({ reason: "cap_reached", detail: "replies_per_chat" });
    expect(fake.calls).toHaveLength(0);
    expect(h.rate).not.toHaveBeenCalled();
  });

  it("hands off cap_reached with no call when the site's daily cap is spent", async () => {
    const { c, messageId } = await aiChat();
    h.rate.mockImplementation(async (o: { key: string }) => o.key === "all");
    const { fake, run } = reply(c.id, messageId, [{ text: "Yes." }]);
    await expect(run).resolves.toMatchObject({ reason: "cap_reached", detail: "attempts_per_day" });
    expect(fake.calls).toHaveLength(0);
  });

  it("hands off cap_reached with no call when this email's daily cap is spent", async () => {
    settings({ attemptsPerEmailPerDay: 7 });
    const { c, messageId } = await aiChat();
    h.rate.mockImplementation(async (o: { key: string }) => o.key === "jane@example.com");
    const { fake, run } = reply(c.id, messageId, [{ text: "Yes." }]);
    await expect(run).resolves.toMatchObject({ reason: "cap_reached", detail: "attempts_per_email" });
    expect(fake.calls).toHaveLength(0);
    expect(h.rate).toHaveBeenCalledWith({ bucket: AI_DAY_BUCKET, key: "jane@example.com", windowMs: 86_400_000, max: 7 });
  });

  it("counts a failed attempt in both daily buckets", async () => {
    settings({ attemptsPerDay: 300, attemptsPerEmailPerDay: 40 });
    const { c, messageId } = await aiChat();
    await reply(c.id, messageId, [{ text: "", stop_reason: "refusal" }]).run;
    expect(row(c.id).handoff_reason).toBe("failed");
    expect(h.rate.mock.calls.map((call) => call[0])).toEqual([
      { bucket: "support-chat-ai-day", key: "all", windowMs: 86_400_000, max: 300 },
      { bucket: "support-chat-ai-day", key: "jane@example.com", windowMs: 86_400_000, max: 40 },
    ]);
  });

  it("hands off cap_reached with no call when the chat holds 198 messages", async () => {
    const { c } = await aiChat();
    for (let i = 0; i < 196; i++) h.db.support_chat_messages.push({ id: `fill-${i}`, chat_id: c.id, sender: "customer", body: "x", created_at: T0.toISOString() });
    await chat.addCustomerMessage(row(c.id), "Last?", T0);
    expect(h.db.support_chat_messages.filter((m) => m.chat_id === c.id)).toHaveLength(198);
    const { fake, run } = reply(c.id, h.db.support_chat_messages.at(-1)!.id as string, [{ text: "Yes." }]);
    await expect(run).resolves.toMatchObject({ reason: "cap_reached", detail: "chat_full" });
    expect(fake.calls).toHaveLength(0);
  });
});

function gatedClient() {
  const gates: (() => void)[] = [];
  const calls: MessageCreateParamsBase[] = [];
  const client = {
    beta: {
      messages: {
        create: async (params: MessageCreateParamsBase) => {
          calls.push(params);
          const n = calls.length;
          await new Promise<void>((resolve) => gates.push(resolve));
          return { model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: `Answer ${n}` }] };
        },
      },
    },
  } as unknown as Anthropic;
  const waitForCall = async (n: number) => {
    while (gates.length < n) await new Promise((r) => setTimeout(r, 0));
  };
  return { client, gates, calls, waitForCall };
}

describe("the newer message wins", () => {
  it("discards the older job's reply and keeps exactly one AI reply", async () => {
    const { c, messageId: first } = await aiChat("Which size?");
    const g = gatedClient();
    const job1 = replyToCustomer(c.id, first, { client: g.client, now: () => T0 });
    await g.waitForCall(1);

    await chat.addCustomerMessage(row(c.id), "Also, the price?", T0);
    const second = h.db.support_chat_messages.at(-1)!.id as string;
    const job2 = replyToCustomer(c.id, second, { client: g.client, now: () => T0 });
    await g.waitForCall(2);

    g.gates[1]();
    await expect(job2).resolves.toMatchObject({ kind: "replied" });
    g.gates[0]();
    await expect(job1).resolves.toEqual({ kind: "discarded" });

    expect(aiRows(c.id).map((r) => r.body)).toEqual(["Answer 2"]);
    expect(row(c.id)).toMatchObject({ handler: "ai", ai_pending_message_id: null });
  });

  it("discards a reply that lands after the team took the chat", async () => {
    const { c, messageId } = await aiChat();
    const g = gatedClient();
    const job = replyToCustomer(c.id, messageId, { client: g.client, now: () => T0 });
    await g.waitForCall(1);
    await chat.handOffChat(c.id, "staff_replied");
    g.gates[0]();
    await expect(job).resolves.toEqual({ kind: "discarded" });
    expect(aiRows(c.id)).toHaveLength(0);
    expect(h.replyInGroup).not.toHaveBeenCalled();
  });
});

describe("leaving the page while a reply is pending", () => {
  it("waits for the reply, then emails one transcript that includes it", async () => {
    const sent = transport();
    const { c, messageId } = await aiChat("Do you ship to Malaysia?");
    const g = gatedClient();
    const job = replyToCustomer(c.id, messageId, { client: g.client, now: () => new Date() });
    await g.waitForCall(1);
    await chat.markChatLeft(row(c.id));

    await expect(chat.settleLeave(c.id)).resolves.toBe("skipped");
    expect(sent).toHaveLength(0);

    g.gates[0]();
    await job;
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("Do you ship to Malaysia?");
    expect(sent[0].text).toContain("AI assistant (mpillow)");
    expect(sent[0].text).toContain("Answer 1");

    await expect(chat.settleLeave(c.id)).resolves.toBe("nothing_new");
    expect(sent).toHaveLength(1);
  });
});

describe("a stale pending reply", () => {
  const pendingSince = (id: string, at: Date) => Object.assign(row(id), { ai_pending_message_id: "m", ai_pending_at: at.toISOString() });
  const after = (s: number) => new Date(T0.getTime() + s * 1000);

  it("is handed off failed once on a poll 91 s later, and not at 89 s", async () => {
    const { c } = await aiChat();
    pendingSince(c.id, T0);
    expect((await chat.touchChat(row(c.id), after(89))).handler).toBe("ai");
    expect(chat.toChatView(row(c.id), after(89)).aiTyping).toBe(true);

    const swept = await chat.touchChat(row(c.id), after(91));
    expect(swept).toMatchObject({ handler: "team", handoff_reason: "failed", ai_pending_at: null });
    const first = row(c.id).handed_off_at;
    await chat.touchChat(row(c.id), after(120));
    expect(row(c.id).handed_off_at).toBe(first);
    expect(row(c.id).handoff_detail).toBe("stale");
  });

  it("is handed off by the daily job when nobody polls", async () => {
    const { c } = await aiChat();
    const { c: fresh } = await aiChat("Another");
    pendingSince(c.id, T0);
    pendingSince(fresh.id, after(100));
    await expect(chat.sweepStaleAiReplies(after(120))).resolves.toEqual({ handedOff: 1 });
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "failed" });
    expect(row(fresh.id).handler).toBe("ai");
  });
});

describe("the chat view", () => {
  it("shows the AI typing while a reply is pending, and the Handoff once made", async () => {
    const { c, messageId } = await aiChat();
    const g = gatedClient();
    const job = replyToCustomer(c.id, messageId, { client: g.client, now: () => new Date() });
    await g.waitForCall(1);
    expect(chat.toChatView(row(c.id))).toMatchObject({ aiTyping: true, handoffReason: null, handedOffAt: null });
    g.gates[0]();
    await job;
    expect(chat.toChatView(row(c.id)).aiTyping).toBe(false);
    await chat.handOffChat(c.id, "cap_reached", { now: T0 });
    expect(chat.toChatView(row(c.id))).toMatchObject({ aiTyping: false, handoffReason: "cap_reached", handedOffAt: T0.toISOString() });
  });
});

describe("masking", () => {
  it("stores and posts a card number and an NRIC masked, in every chat", async () => {
    settings({ enabled: false });
    const { chat: c } = await chat.startChat({ body: "Card 4111 1111 1111 1111, NRIC s1234567d", verifiedEmail: "jane@example.com", now: T0 });
    await chat.addCustomerMessage(row(c.id), "Again 4111-1111-1111-1111", T0);
    const bodies = h.db.support_chat_messages.map((m) => m.body);
    expect(bodies).toEqual(["Card [card number removed], NRIC [NRIC removed]", "Again [card number removed]"]);
    expect(row(c.id).preview).toBe("Card [card number removed], NRIC [NRIC removed]");
    const posted = h.sendGroupMessage.mock.calls.map((call) => call[0] as string).join("\n");
    expect(posted).not.toMatch(/4111|s1234567d/i);
    expect(posted).toContain("[card number removed]");
  });
});

describe("the Telegram root notice", () => {
  it("tells the team the AI is answering an AI chat", async () => {
    await aiChat();
    expect(h.sendGroupMessage.mock.calls[0][0]).toContain(
      "🤖 The AI assistant is answering. Reply to any message from this chat to take it over.",
    );
  });
});
