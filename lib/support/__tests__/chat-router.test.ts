import Anthropic from "@anthropic-ai/sdk";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { fakeClaude, type FakeAnswer } from "@/lib/ai/__tests__/fake-claude";
import { CHAT_AI_DEFAULTS, chatAiSettingsToRows, type ChatAiSettings } from "@/lib/ai/chat-settings";
import type { SupportChatRow } from "@/lib/support/chat";
import type { Route } from "@/lib/support/chat-router";
import { CHAT_HARNESS_DIR } from "@/lib/support/chat-experts";
import { FLAG_PRIORITY, type FlagId } from "@/lib/support/chat-fixed-replies";
import { ROUTE_PRODUCT, routeAnswer } from "./fake-route";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  harnessDir: "",
  replyInGroup: vi.fn(),
  nextTelegramId: 100,
  failTagWrite: false,
  onTagWrite: null as null | (() => void),
}));

function markAiPending(message: Row) {
  if (message.sender !== "customer") return;
  const c = h.db.support_chats.find((x) => x.id === message.chat_id);
  if (c && c.handler === "ai" && c.status === "open") {
    Object.assign(c, { ai_pending_message_id: message.id, ai_pending_at: new Date().toISOString(), ai_intent: null });
  }
}

function insertAiReply(args: Row) {
  const chat = h.db.support_chats.find((c) => c.id === args.p_chat_id);
  if (!chat || chat.handler !== "ai" || chat.status !== "open" || chat.ai_pending_message_id !== args.p_answers) return null;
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
    Object.assign(chat, { handler: "team", handoff_reason: args.p_handoff_reason, handed_off_at: at, handoff_detail: args.p_handoff_detail });
  }
  return id;
}

function recordChatRoute(args: Row) {
  const chat = h.db.support_chats.find((c) => c.id === args.p_chat_id);
  if (!chat) return;
  chat.ai_router_input_tokens = Number(chat.ai_router_input_tokens ?? 0) + Number(args.p_in ?? 0);
  chat.ai_router_output_tokens = Number(chat.ai_router_output_tokens ?? 0) + Number(args.p_out ?? 0);
  if (args.p_intent && chat.handler === "ai" && chat.status === "open" && chat.ai_pending_message_id === args.p_answers) chat.ai_intent = args.p_intent;
}

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const admin = fakeSupabaseAdmin(h.db);
    return {
      from: (t: string) => {
        const q = admin.from(t);
        const { insert, update } = q;
        q.insert = (row: Row) => {
          const out = insert(row);
          if (t === "support_chat_messages") markAiPending(h.db.support_chat_messages.at(-1)!);
          return out;
        };
        q.update = (patch: Row) => {
          if (t === "support_chat_messages" && "topics" in patch && h.failTagWrite) throw new Error("database down");
          if (t === "support_chat_messages" && "topics" in patch) h.onTagWrite?.();
          return update(patch);
        };
        return q;
      },
      rpc: async (fn: string, args: Row) => {
        if (fn === "record_chat_route") return { data: recordChatRoute(args) ?? null, error: null };
        if (fn === "insert_ai_reply") return { data: insertAiReply(args), error: null };
        return { data: null, error: { message: `no rpc ${fn}` } };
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
  sendGroupMessage: async () => ({ ok: true, chatId: -1, messageId: h.nextTelegramId++ }),
  replyInGroup: h.replyInGroup,
  reactInGroup: async () => true,
}));
vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  rateLimitExceeded: async () => false,
}));
vi.mock("@/lib/support/team-now", () => ({ teamNow: async () => ({ open: true, closesAt: null, nextOpening: null }) }));
vi.mock("@/lib/support/chat-knowledge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/support/chat-knowledge")>()),
  buildChatKnowledge: async () => ({ text: "## Delivery\n- Islandwide delivery in 3 to 5 working days.", sections: [], missing: [], links: [] }),
}));
vi.mock("@/lib/support/chat-experts", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/support/chat-experts")>();
  return { ...real, readChatHarness: (dir?: string) => real.readChatHarness(dir ?? h.harnessDir) };
});

const chat = await import("@/lib/support/chat");
const { replyToCustomer } = await import("@/lib/support/chat-ai");
const { readChatHarness } = await import("@/lib/support/chat-experts");
const { tagCustomerMessage } = await import("@/lib/support/chat-router");

const real = readChatHarness(CHAT_HARNESS_DIR);
if (!real.ok) throw new Error(real.problems.join("; "));
const FLAGS = real.flags;
const LINES = real.lines;

const T0 = new Date("2026-12-17T06:05:00Z");
const temps: string[] = [];

function harnessCopy(edit: (flags: string) => string): string {
  const dir = mkdtempSync(join(tmpdir(), "chat-harness-"));
  temps.push(dir);
  cpSync(CHAT_HARNESS_DIR, dir, { recursive: true });
  const file = join(dir, "flags.md");
  writeFileSync(file, edit(readFileSync(file, "utf8")));
  return dir;
}

function settings(patch: Partial<ChatAiSettings> = {}) {
  const s = { ...CHAT_AI_DEFAULTS, enabled: true, testEmails: ["jane@example.com"], ...patch };
  h.db.site_settings = chatAiSettingsToRows(s);
  h.db.support_chat_ai_testers = [{ id: true, emails: s.testEmails }];
}

beforeEach(() => {
  h.db = { support_chats: [], support_chat_messages: [], support_chat_codes: [], site_settings: [], support_chat_ai_testers: [], customers: [], orders: [] };
  h.harnessDir = CHAT_HARNESS_DIR;
  h.nextTelegramId = 100;
  h.failTagWrite = false;
  h.onTagWrite = null;
  h.replyInGroup.mockReset();
  h.replyInGroup.mockImplementation(async () => h.nextTelegramId++);
  settings();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());
afterAll(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

const row = (id: string) => h.db.support_chats.find((c) => c.id === id) as unknown as SupportChatRow & Row;
const aiRows = (id: string) => h.db.support_chat_messages.filter((m) => m.chat_id === id && m.sender === "ai");
const message = (id: string) => h.db.support_chat_messages.find((m) => m.id === id)!;

async function aiChat(body = "How long does delivery take?", email = "jane@example.com") {
  const { chat: c } = await chat.startChat({ body, verifiedEmail: email, now: T0 });
  return { c, messageId: h.db.support_chat_messages.at(-1)!.id as string };
}

async function next(c: { id: string }, body: string) {
  await chat.addCustomerMessage(row(c.id), body, T0);
  return h.db.support_chat_messages.at(-1)!.id as string;
}

function run(chatId: string, messageId: string, answers: FakeAnswer[], extra: { deadlineMs?: number } = {}) {
  const fake = fakeClaude(answers);
  return { fake, done: replyToCustomer(chatId, messageId, { client: fake.client, now: () => T0, ...extra }) };
}

const route = (patch: Partial<Route>) => routeAnswer(patch);
const EXPERT = { text: "Islandwide delivery takes 3 to 5 working days." };

describe("a Flag", () => {
  for (const id of FLAG_PRIORITY) {
    it(`${id}: stores its Fixed reply, hands off ${FLAGS[id].reason}, makes only the Router's call and tags nothing`, async () => {
      const { c, messageId } = await aiChat();
      const { fake, done } = run(c.id, messageId, [
        route({ flags: [id], topics: ["sizing_and_fit"], generic_question: "Which size suits a side sleeper?" }),
        EXPERT,
      ]);
      await expect(done).resolves.toMatchObject({ kind: "handed_off", reason: FLAGS[id].reason });
      expect(fake.calls).toHaveLength(1);
      expect(aiRows(c.id)).toEqual([expect.objectContaining({ body: FLAGS[id].reply, ai_expert: `fixed:${id}`, ai_model: null })]);
      expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: FLAGS[id].reason });
      expect(message(messageId)).not.toHaveProperty("topics");
      expect(message(messageId).generic_question ?? null).toBeNull();
    });
  }

  it("takes distress over language, whatever order the Router lists them in", async () => {
    const { c, messageId } = await aiChat();
    await run(c.id, messageId, [route({ flags: ["language", "distress"] as FlagId[] })]).done;
    expect(aiRows(c.id).map((r) => r.body)).toEqual([FLAGS.distress.reply]);
    expect(row(c.id).handoff_reason).toBe("distress");
  });

  it("beats a part: health with a part for product stores the health reply and makes no Expert call", async () => {
    const { c, messageId } = await aiChat("My neck hurts, which size fits me?");
    const { fake, done } = run(c.id, messageId, [route({ flags: ["health"], parts: ROUTE_PRODUCT.parts }), EXPERT]);
    await expect(done).resolves.toMatchObject({ reason: "health_question" });
    expect(fake.calls).toHaveLength(1);
    expect(aiRows(c.id).map((r) => r.ai_expert)).toEqual(["fixed:health"]);
  });
});

describe("unclear", () => {
  it("sends the clarify line once and keeps the AI, then hands the next unclear message off outside_knowledge", async () => {
    const { c, messageId } = await aiChat("hmm");
    const first = run(c.id, messageId, [route({ unclear: true, parts: [] }), EXPERT]);
    await expect(first.done).resolves.toMatchObject({ kind: "replied" });
    expect(first.fake.calls).toHaveLength(1);
    expect(aiRows(c.id)).toEqual([expect.objectContaining({ body: LINES.clarify.reply, ai_expert: "fixed:clarify", ai_model: null })]);
    expect(row(c.id)).toMatchObject({ handler: "ai", handoff_reason: null });

    const second = await next(c, "the thing");
    await expect(run(c.id, second, [route({ unclear: true, parts: [] }), EXPERT]).done).resolves.toMatchObject({
      kind: "handed_off",
      reason: "outside_knowledge",
    });
    expect(aiRows(c.id)).toHaveLength(1);
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "outside_knowledge" });
  });

  it("treats no part and no Flag as unclear", async () => {
    const { c, messageId } = await aiChat("…");
    await run(c.id, messageId, [route({ parts: [] })]).done;
    expect(aiRows(c.id).map((r) => r.body)).toEqual([LINES.clarify.reply]);
  });
});

describe("parts", () => {
  it.each([
    ["three parts", [1, 2, 3].map((n) => ({ expert: "product", question: `q${n}` }))],
    ["two parts for one Expert", [1, 2].map((n) => ({ expert: "product", question: `q${n}` }))],
  ])("%s hand off failed with no ai row", async (_label, parts) => {
    const { c, messageId } = await aiChat();
    const { fake, done } = run(c.id, messageId, [route({ parts }), EXPERT]);
    await expect(done).resolves.toEqual({ kind: "handed_off", reason: "failed", detail: "router_parts" });
    expect(fake.calls).toHaveLength(1);
    expect(aiRows(c.id)).toHaveLength(0);
    expect(message(messageId).topics ?? null).toBeNull();
  });

  it("more: tells the one Expert to answer the first two things, so the more_questions line that ends the reply is true", async () => {
    const { c, messageId } = await aiChat("Delivery time, fees, and do you ship overseas?");
    const { fake, done } = run(c.id, messageId, [route({ more: true }), EXPERT]);
    await expect(done).resolves.toMatchObject({ kind: "replied" });
    expect(LINES.more_questions.reply).toContain("your first two questions");
    expect(aiRows(c.id).map((r) => r.body)).toEqual([`${EXPERT.text}\n\n${LINES.more_questions.reply}`]);
    const told = String(fake.calls[1].messages.at(-1)?.content);
    expect(told).toContain("Answer the first two things they ask and nothing after them");
    expect(told).not.toMatch(/only the first thing/i);
  });

  it("one part and no more: the reply is the Expert's text alone", async () => {
    const { c, messageId } = await aiChat();
    const { fake, done } = run(c.id, messageId, [route({}), EXPERT]);
    await done;
    expect(aiRows(c.id).map((r) => r.body)).toEqual([EXPERT.text]);
    expect(String(fake.calls[1].messages.at(-1)?.content)).not.toContain("first two things");
  });
});

describe("a Router failure is a Handoff, never silence", () => {
  const cases: [string, FakeAnswer, string][] = [
    ["a refusal", routeAnswer({}, { stop_reason: "refusal" }), "router_stop"],
    ["a reply cut off at max_tokens", routeAnswer({}, { stop_reason: "max_tokens" }), "router_stop"],
    ["a timeout", { text: "", error: new Anthropic.APIConnectionTimeoutError() }, "router_timeout"],
    ["an API error", { text: "", error: new Anthropic.APIError(500, undefined, "overloaded", undefined) }, "router_error"],
    ["invalid JSON", { text: "{ not json" }, "router_output"],
    ["an unknown Expert id", route({ parts: [{ expert: "billing", question: "q" }] }), "router_output"],
    ["an unknown Flag", route({ flags: ["refund" as FlagId] }), "router_output"],
    ["a missing field", { text: JSON.stringify({ intent: "x", parts: [] }) }, "router_output"],
  ];
  for (const [name, answer, detail] of cases) {
    it(`${name} hands off failed (${detail}) with no ai row and no Expert call`, async () => {
      const { c, messageId } = await aiChat();
      const { fake, done } = run(c.id, messageId, [answer, EXPERT]);
      await expect(done).resolves.toEqual({ kind: "handed_off", reason: "failed", detail });
      expect(fake.calls).toHaveLength(1);
      expect(aiRows(c.id)).toHaveLength(0);
      expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "failed", ai_pending_message_id: null });
      expect(message(messageId).topics ?? null).toBeNull();
    });
  }

  it("the job's deadline during the Router hands off failed", async () => {
    const { c, messageId } = await aiChat();
    const { fake, done } = run(c.id, messageId, [{ text: "", hang: true }], { deadlineMs: 20 });
    await expect(done).resolves.toEqual({ kind: "handed_off", reason: "failed", detail: "router_deadline" });
    expect(fake.options[0]).toMatchObject({ timeout: 8_000, maxRetries: 1 });
  });
});

describe("what the Router sees", () => {
  it("no tools, at most 20 messages, none of the customer record, and the shape the issue names", async () => {
    h.db.customers.push({ id: "cust-1", email: "jane@example.com", name: "MARKER-CUSTOMER-NAME", phone: "MARKER-PHONE", notes: "MARKER-CRM-NOTE" });
    h.db.orders.push({ id: "ord-1", customer_id: "cust-1", order_number: "MARKER-ORDER-1", shipping_address: "MARKER-ADDRESS" });
    const { c } = await aiChat("Question 0");
    Object.assign(row(c.id), { customer_id: "cust-1" });
    for (let i = 1; i < 15; i++) {
      const at = (s: number) => new Date(T0.getTime() + s * 1000);
      h.db.support_chat_messages.push({ id: `ai-${i}`, chat_id: c.id, sender: "ai", body: `Answer ${i}`, created_at: at(2 * i - 1).toISOString() });
      await chat.addCustomerMessage(row(c.id), `Question ${i}`, at(2 * i));
    }
    const last = h.db.support_chat_messages.at(-1)!.id as string;
    const { fake, done } = run(c.id, last, [route({}), EXPERT]);
    await done;
    const req = fake.calls[0] as unknown as Record<string, unknown> & { messages: { role: string; content: string }[] };
    expect(req.tools).toBeUndefined();
    expect(req.messages.length).toBeLessThanOrEqual(20);
    expect(req.messages[0]).toEqual({ role: "user", content: "Question 5" });
    expect(req.messages).toHaveLength(19);
    expect(req.messages.at(-1)).toEqual({ role: "user", content: "Question 14" });
    expect(JSON.stringify(req)).not.toMatch(/Question [0-4]"|Answer [1-4]"/);
    expect(JSON.stringify(req)).not.toMatch(/MARKER|jane@example\.com/);
    expect(req).toMatchObject({
      model: "claude-opus-5-5",
      max_tokens: 500,
      fallbacks: "default",
      betas: ["server-side-fallback-2026-07-01"],
      output_config: { effort: "low", format: { type: "json_schema" } },
    });
    const system = req.system as { text: string; cache_control?: unknown }[];
    expect(system).toHaveLength(1);
    expect(system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(fake.options[0]).toMatchObject({ timeout: 8_000, maxRetries: 1 });
  });

  it("a second message whose Router times out hands off with no Asked about line from the first message", async () => {
    const { c, messageId } = await aiChat();
    await run(c.id, messageId, [route({ intent: "Wants delivery times." }), EXPERT]).done;
    expect(row(c.id).ai_intent).toBe("Wants delivery times.");
    const second = await next(c, "I can't breathe");
    expect(row(c.id).ai_intent).toBeNull();
    await expect(run(c.id, second, [{ text: "", error: new Anthropic.APIConnectionTimeoutError() }]).done).resolves.toMatchObject({
      reason: "failed",
    });
    const notice = h.replyInGroup.mock.calls.map((call) => String(call[0])).at(-1);
    expect(notice).toBeDefined();
    expect(notice).not.toContain("Asked about");
    expect(notice).not.toContain("Wants delivery times.");
  });

  it("a second message handed off by a gate before the Router carries no Asked about line", async () => {
    const { c, messageId } = await aiChat();
    await run(c.id, messageId, [route({ intent: "Wants delivery times." }), EXPERT]).done;
    const second = await next(c, "And to Malaysia?");
    settings({ repliesPerChat: 1 });
    const { fake, done } = run(c.id, second, [route({}), EXPERT]);
    await expect(done).resolves.toMatchObject({ kind: "handed_off", reason: "cap_reached" });
    expect(fake.calls).toHaveLength(0);
    const notice = h.replyInGroup.mock.calls.map((call) => String(call[0])).at(-1);
    expect(notice).toBeDefined();
    expect(notice).not.toContain("Asked about");
  });

  it("stores the intent for the Handoff notice and sums the Router's tokens on the chat", async () => {
    const { c, messageId } = await aiChat();
    await run(c.id, messageId, [route({ intent: "Wants delivery times." }), EXPERT]).done;
    const second = await next(c, "I want to talk to a person");
    await run(c.id, second, [route({ intent: "Wants a person.", flags: ["wants_person"] })]).done;
    expect(row(c.id)).toMatchObject({ ai_intent: "Wants a person.", ai_router_input_tokens: 1800, ai_router_output_tokens: 80 });
    const notice = h.replyInGroup.mock.calls.map((call) => String(call[0])).find((t) => t.startsWith("🙋 NEEDS A PERSON"));
    expect(notice).toContain("Asked about (written by the AI): Wants a person.");
  });
});

describe("a broken or unapproved company/chat", () => {
  it("a flags.md missing the privacy reply has problems, and a new chat goes to the team", async () => {
    h.harnessDir = harnessCopy((t) => t.replace(/(  - id: privacy[\s\S]*?)    reply: .*\n/, "$1"));
    expect(readChatHarness().problems).toEqual([expect.stringContaining("flags.md: flags.1.reply")]);
    settings({ sharePercent: 100 });
    const { c } = await aiChat("Hi", "jane@example.com");
    expect(row(c.id).handler).toBe("team");
  });

  it.each([
    ["an unknown reason", (t: string) => t.replace("reason: other_language", "reason: lost_in_translation"), /unknown reason "lost_in_translation"/],
    ["a repeated id", (t: string) => t.replace("  - id: language", "  - id: health"), /Flag "health" appears twice/],
    ["a missing Fixed line", (t: string) => t.replace("  - id: more_questions", "  - id: more_question"), /Fixed line "more_questions" is missing/],
  ])("%s is a problem", (_label, edit, want) => {
    h.harnessDir = harnessCopy(edit);
    expect(readChatHarness().problems.join("\n")).toMatch(want);
  });

  it("an AI chat whose files broke after it started hands off failed, with no model call", async () => {
    const { c, messageId } = await aiChat();
    h.harnessDir = harnessCopy((t) => t.replace("reason: distress", "reason: panic"));
    const { fake, done } = run(c.id, messageId, [route({}), EXPERT]);
    await expect(done).resolves.toEqual({ kind: "handed_off", reason: "failed", detail: "harness" });
    expect(fake.calls).toHaveLength(0);
  });

  it("one unapproved entry: a test email still gets the AI, another address at share 100 gets the team", async () => {
    h.harnessDir = harnessCopy((t) => t.replace(/(  - id: wants_person[\s\S]*?approved: )true/, "$1false"));
    const harness = readChatHarness();
    expect(harness.ok && harness.unapproved).toEqual(["wants_person"]);
    settings({ sharePercent: 100 });
    expect((await aiChat("Hi", "jane@example.com")).c.handler).toBe("ai");
    expect((await aiChat("Hi", "someone@example.com")).c.handler).toBe("team");
  });
});

describe("tags on the customer's message", () => {
  it("a fixed topic stores the id alone, even when the Router wrote a sentence", async () => {
    const { c, messageId } = await aiChat();
    await run(c.id, messageId, [route({ topics: ["delivery"], generic_question: "How long does delivery take?" }), EXPERT]).done;
    expect(message(messageId)).toMatchObject({ topics: ["delivery"], generic_question: null });
  });

  it("'other' keeps the clean sentence; the ai row and the chat row carry neither", async () => {
    const { c, messageId } = await aiChat("Do you sell pillow sprays?");
    await run(c.id, messageId, [route({ topics: ["delivery", "other"], generic_question: "Do you sell pillow sprays?" }), EXPERT]).done;
    expect(message(messageId)).toMatchObject({ topics: ["delivery", "other"], generic_question: "Do you sell pillow sprays?" });
    for (const r of [...aiRows(c.id), row(c.id) as Row]) {
      expect(r).not.toHaveProperty("topics");
      expect(r).not.toHaveProperty("generic_question");
    }
  });

  it("'other' with an email in the sentence stores the topics and no sentence", async () => {
    const { c, messageId } = await aiChat();
    await run(c.id, messageId, [route({ topics: ["other"], generic_question: "Can jane@example.com change it?" }), EXPERT]).done;
    expect(message(messageId)).toMatchObject({ topics: ["other"], generic_question: null });
  });

  it("drops a topic id not in CHAT_TOPICS and keeps the known one", async () => {
    const { c, messageId } = await aiChat();
    await run(c.id, messageId, [route({ topics: ["delivery", "pillow_sprays"] }), EXPERT]).done;
    expect(message(messageId)).toMatchObject({ topics: ["delivery"] });
  });

  it("are written once: the first message keeps its own topics, and a second write for it changes nothing", async () => {
    const { c, messageId: first } = await aiChat();
    await run(c.id, first, [route({ topics: ["delivery"] }), EXPERT]).done;
    const second = await next(c, "And can I pay by instalments?");
    await run(c.id, second, [route({ topics: ["payment"] }), EXPERT]).done;
    expect(message(first).topics).toEqual(["delivery"]);
    expect(message(second).topics).toEqual(["payment"]);
    await tagCustomerMessage(c.id, first, { ...ROUTE_PRODUCT, topics: ["complaint"] });
    expect(message(first).topics).toEqual(["delivery"]);
    expect(row(c.id)).not.toHaveProperty("topics");
  });

  it.each([
    ["three topics", { topics: ["delivery", "payment", "prices"] }],
    ["a repeated topic", { topics: ["delivery", "delivery"] }],
    ["no topic", { topics: [] }],
  ] as [string, Partial<Route>][])("%s stores no tags and the reply is still sent", async (_label, patch) => {
    const { c, messageId } = await aiChat();
    await expect(run(c.id, messageId, [route(patch), EXPERT]).done).resolves.toMatchObject({ kind: "replied" });
    expect(message(messageId).topics ?? null).toBeNull();
    expect(row(c.id).handler).toBe("ai");
  });

  it("a turn that ends in the health Fixed reply through the Checker stores no tags", async () => {
    const { c, messageId } = await aiChat("Which pillow is best for me?");
    const { fake, done } = run(c.id, messageId, [
      route({ topics: ["sizing_and_fit", "other"], generic_question: "Which pillow is best for me?" }),
      { text: "Our pillow relieves neck pain." },
    ]);
    await expect(done).resolves.toMatchObject({ kind: "handed_off", reason: "health_question", detail: "claims" });
    expect(fake.calls).toHaveLength(2);
    expect(aiRows(c.id).map((r) => r.ai_expert)).toEqual(["fixed:health"]);
    expect(message(messageId).topics ?? null).toBeNull();
    expect(message(messageId).generic_question ?? null).toBeNull();
  });

  it.each(["customer_asked", "customer_upset"])("an Expert hand-off for %s, a reason a Flag uses, stores no tags (slice 19)", async (reason) => {
    const { c, messageId } = await aiChat("Can a manager look at my order?");
    const { done } = run(c.id, messageId, [
      route({ topics: ["order_status", "other"], generic_question: "Can a manager look at an order?" }),
      { text: "", stop_reason: "tool_use", toolUses: [{ name: "hand_off", input: { reason, summary: "Wants a manager to look at an order." } }] },
    ]);
    await expect(done).resolves.toMatchObject({ kind: "handed_off", reason });
    expect(message(messageId).topics ?? null).toBeNull();
    expect(message(messageId).generic_question ?? null).toBeNull();
  });

  it("an Expert hand-off for a reason no Flag uses still stores the tags", async () => {
    const { c, messageId } = await aiChat("Can I change the filling of my pillow?");
    const { done } = run(c.id, messageId, [
      route({ topics: ["warranty_and_adjustments"] }),
      { text: "", stop_reason: "tool_use", toolUses: [{ name: "hand_off", input: { reason: "needs_action", summary: "Wants the filling changed." } }] },
    ]);
    await expect(done).resolves.toMatchObject({ kind: "handed_off", reason: "needs_action" });
    expect(message(messageId).topics).toEqual(["warranty_and_adjustments"]);
  });

  it("an Expert reply that is stored is tagged, after the reply", async () => {
    const { c, messageId } = await aiChat();
    let storedFirst = false;
    h.onTagWrite = () => {
      storedFirst = aiRows(c.id).length === 1;
    };
    await run(c.id, messageId, [route({ topics: ["delivery"] }), EXPERT]).done;
    expect(message(messageId).topics).toEqual(["delivery"]);
    expect(storedFirst).toBe(true);
  });

  it("a job whose reply write did not land (the team took the chat meanwhile) tags nothing", async () => {
    const { c, messageId } = await aiChat();
    const fake = fakeClaude([route({ topics: ["delivery"] }), EXPERT]);
    const create = fake.client.beta.messages.create.bind(fake.client.beta.messages);
    fake.client.beta.messages.create = ((params: Parameters<typeof create>[0], options?: Parameters<typeof create>[1]) => {
      if (fake.calls.length === 1) Object.assign(row(c.id), { handler: "team", handoff_reason: "staff_replied", ai_pending_message_id: null, ai_pending_at: null });
      return create(params, options);
    }) as typeof create;
    await expect(replyToCustomer(c.id, messageId, { client: fake.client, now: () => T0 })).resolves.toEqual({ kind: "discarded" });
    expect(aiRows(c.id)).toHaveLength(0);
    expect(message(messageId).topics ?? null).toBeNull();
  });

  it("a tag write that throws stores no tags and the reply is still sent", async () => {
    const { c, messageId } = await aiChat();
    h.failTagWrite = true;
    await expect(run(c.id, messageId, [route({ topics: ["delivery"] }), EXPERT]).done).resolves.toMatchObject({ kind: "replied" });
    expect(message(messageId).topics ?? null).toBeNull();
    expect(row(c.id)).toMatchObject({ handler: "ai", handoff_reason: null });
    expect(aiRows(c.id)).toHaveLength(1);
  });
});
