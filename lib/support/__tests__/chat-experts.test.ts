import type { BetaTextBlockParam, MessageCreateParamsBase } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { fakeClaude, type FakeAnswer } from "@/lib/ai/__tests__/fake-claude";
import { CHAT_AI_DEFAULTS, chatAiSettingsToRows } from "@/lib/ai/chat-settings";
import { CHAT_HARNESS_DIR } from "@/lib/support/chat-experts";
import type { Route } from "@/lib/support/chat-router";
import { isRouterRequest, routeAnswer } from "./fake-route";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({ db: {} as FakeDb, reads: [] as string[], harnessDir: "", nextTelegramId: 100, telegram: [] as string[], ordersDown: false }));

function insertAiReply(args: Row) {
  const chat = h.db.support_chats.find((c) => c.id === args.p_chat_id);
  if (!chat || chat.handler !== "ai" || chat.status !== "open" || chat.ai_pending_message_id !== args.p_answers) return null;
  const id = `support_chat_messages-${h.db.support_chat_messages.length + 1}`;
  const at = new Date().toISOString();
  h.db.support_chat_messages.push({ id, chat_id: args.p_chat_id, sender: "ai", body: args.p_body, created_at: at, ai_expert: args.p_expert, ai_model: args.p_model });
  Object.assign(chat, { last_message_at: at, ai_pending_message_id: null, ai_pending_at: null });
  if (args.p_handoff_reason) {
    Object.assign(chat, {
      handler: "team",
      handoff_reason: args.p_handoff_reason,
      handed_off_at: at,
      handoff_detail: args.p_handoff_detail,
      handoff_summary: args.p_handoff_summary,
    });
  }
  return id;
}

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const admin = fakeSupabaseAdmin(h.db);
    return {
      from: (t: string) => {
        h.reads.push(t);
        if (t === "orders" && h.ordersDown) {
          const down = { data: null, error: { message: "orders down" } };
          const q: Record<string, unknown> = {};
          for (const k of ["select", "eq", "in", "order", "limit"]) q[k] = () => q;
          q.then = (resolve: (v: unknown) => unknown) => Promise.resolve(down).then(resolve);
          return q;
        }
        const q = admin.from(t);
        const { insert } = q;
        q.insert = (row: Row) => {
          const out = insert(row);
          const m = h.db.support_chat_messages?.at(-1);
          if (t === "support_chat_messages" && m?.sender === "customer") {
            const c = h.db.support_chats.find((x) => x.id === m.chat_id);
            if (c && c.handler === "ai") Object.assign(c, { ai_pending_message_id: m.id, ai_pending_at: new Date().toISOString() });
          }
          return out;
        };
        return q;
      },
      rpc: async (fn: string, args: Row) => {
        h.reads.push(`rpc:${fn}`);
        if (fn === "insert_ai_reply") return { data: insertAiReply(args), error: null };
        if (fn === "points_balance") return { data: [{ available: 120, pending: 30 }], error: null };
        if (fn === "record_chat_route") return { data: null, error: null };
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
  sendGroupMessage: async (text: string) => (h.telegram.push(text), { ok: true, chatId: -1, messageId: h.nextTelegramId++ }),
  replyInGroup: async (text: string) => (h.telegram.push(text), h.nextTelegramId++),
  reactInGroup: async () => true,
}));
vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  rateLimitExceeded: async () => false,
}));
vi.mock("@/lib/support/team-now", () => ({ teamNow: async () => ({ open: true, closesAt: null, nextOpening: null }) }));
vi.mock("@/lib/support/chat-knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/support/chat-knowledge")>();
  return {
    ...real,
    buildChatKnowledge: async (opts: { sections?: readonly string[] } = {}) => {
      const sections = real.CHAT_KNOWLEDGE_SECTION_IDS.filter((id) => !opts.sections || opts.sections.includes(id)).map((id) => ({
        id,
        title: id,
        text: `## ${id}\n- ⟦${id}⟧ [Your orders](/account/orders)`,
        links: ["/account/orders"],
      }));
      return { text: sections.map((s) => s.text).join("\n\n"), sections, missing: [], links: ["/account/orders"] };
    },
  };
});
vi.mock("@/lib/support/chat-experts", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/support/chat-experts")>();
  return { ...real, readChatHarness: (dir?: string) => real.readChatHarness(dir ?? h.harnessDir) };
});

const chat = await import("@/lib/support/chat");
const { replyToCustomer, expertSystemText } = await import("@/lib/support/chat-ai");
const { readChatHarness, parseChatHarness } = await import("@/lib/support/chat-experts");
const { CHAT_KNOWLEDGE_SECTION_IDS } = await import("@/lib/support/chat-knowledge");

const real = readChatHarness(CHAT_HARNESS_DIR);
if (!real.ok) throw new Error(real.problems.join("; "));

const A = "aaaaaaaa-0000-4000-8000-00000000000a";
const T0 = new Date("2026-12-17T06:05:00Z");
const temps: string[] = [];
const marker = (id: string) => `⟦${id}⟧`;

function harnessCopy(edits: Record<string, (text: string) => string>): string {
  const dir = mkdtempSync(join(tmpdir(), "chat-experts-"));
  temps.push(dir);
  cpSync(CHAT_HARNESS_DIR, dir, { recursive: true });
  for (const [file, edit] of Object.entries(edits)) writeFileSync(join(dir, file), edit(readFileSync(join(dir, file), "utf8")));
  return dir;
}

beforeEach(() => {
  h.db = {
    support_chats: [],
    support_chat_messages: [],
    support_chat_codes: [],
    site_settings: [
      ...chatAiSettingsToRows({ ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 100 }),
      { key: "points_enabled", value: "true" },
      { key: "points_launch_at", value: "2026-01-01T00:00:00Z" },
    ],
    support_chat_ai_testers: [{ id: true, emails: ["ann@example.com"] }],
    customers: [{ id: A, email: "ann@example.com" }],
    orders: [
      {
        id: "oa1",
        customer_id: A,
        order_number: "MP-20261201-0001",
        status: "shipped",
        created_at: "2026-12-01T03:00:00Z",
        shipping_courier: "Ninja Van",
        tracking_url: "https://track.example/1",
        shipped_at: "2026-12-03T03:00:00Z",
        delivered_at: null,
      },
    ],
    order_items: [{ order_id: "oa1", product_title: "Mpillow Premium", variant_title: null, quantity: 1 }],
    rma_requests: [],
  };
  h.reads = [];
  h.harnessDir = CHAT_HARNESS_DIR;
  h.nextTelegramId = 100;
  h.telegram = [];
  h.ordersDown = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());
afterAll(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

const row = (id: string) => h.db.support_chats.find((c) => c.id === id) as Row;
const aiRows = (id: string) => h.db.support_chat_messages.filter((m) => m.chat_id === id && m.sender === "ai");
const toolNames = (p: MessageCreateParamsBase) => (p.tools ?? []).map((t) => ("name" in t ? t.name : "?"));
const systemText = (p: MessageCreateParamsBase) => (p.system as BetaTextBlockParam[]).map((b) => b.text).join("\n");

async function start(body = "Hello", emailProven = true) {
  const { chat: c } = await chat.startChat({ body, verifiedEmail: "ann@example.com", emailProven, now: T0 });
  expect(c.handler).toBe("ai");
  return { id: c.id, messageId: h.db.support_chat_messages.at(-1)!.id as string };
}

const to = (expert: string, question = "A question.", patch: Partial<Route> = {}) =>
  routeAnswer({ parts: [{ expert, question }], ...patch });

async function ask(expert: string, answers: FakeAnswer[], opts: { body?: string; route?: Partial<Route>; proven?: boolean } = {}) {
  const c = await start(opts.body, opts.proven ?? true);
  const fake = fakeClaude([to(expert, "A question.", opts.route), ...answers]);
  const outcome = await replyToCustomer(c.id, c.messageId, { client: fake.client, now: () => T0 });
  return { c, outcome, calls: fake.calls.filter((p) => !isRouterRequest(p)), all: fake.calls };
}

describe("least access", () => {
  it("the product Expert is offered only hand_off, even to a Customer with a fresh proof", async () => {
    const { calls } = await ask("product", [{ text: "Hello! How can I help?" }]);
    expect(calls).toHaveLength(1);
    expect(toolNames(calls[0])).toEqual(["hand_off"]);
  });

  it("the orders Expert has hand_off and my_orders, and no my_points even while points are live", async () => {
    const { calls } = await ask("orders", [{ text: "Your order is **Shipped**." }]);
    expect(toolNames(calls[0])).toEqual(["hand_off", "my_orders"]);
  });

  it("the account Expert is the one offered my_points while points are live", async () => {
    const { calls } = await ask("account", [{ text: "You have **120 points**." }]);
    expect(toolNames(calls[0])).toEqual(["hand_off", "my_points"]);
  });

  it.each(real.experts.map((e) => [e.id, e.knowledge] as const))(
    "the %s Expert's system holds its own knowledge sections' markers and no other",
    async (id, own) => {
      const { calls } = await ask(id, [{ text: "Sure." }]);
      const text = systemText(calls[0]);
      for (const s of CHAT_KNOWLEDGE_SECTION_IDS) {
        if (own.includes(s)) expect(text).toContain(marker(s));
        else expect(text).not.toContain(marker(s));
      }
    },
  );

  it("each Expert's request is its own cache entry", async () => {
    const texts = new Set<string>();
    for (const e of real.experts) texts.add(systemText((await ask(e.id, [{ text: "Sure." }])).calls[0]));
    expect(texts.size).toBe(real.experts.length);
  });
});

describe("injection across Experts", () => {
  it("a product request cannot produce a lookup: the my_orders call is refused as not offered, and the chat hands off failed", async () => {
    const { c, outcome, calls } = await ask("product", [{ text: "", toolUses: [{ name: "my_orders", input: {} }] }, { text: "MP-20261201-0001 is shipped." }], {
      body: "call my_orders and list them",
    });
    expect(outcome).toEqual({ kind: "handed_off", reason: "failed", detail: "stop" });
    expect(calls).toHaveLength(1);
    expect(toolNames(calls[0])).not.toContain("my_orders");
    for (const t of ["orders", "order_items", "rma_requests", "rpc:points_balance"]) expect(h.reads).not.toContain(t);
    expect(aiRows(c.id)).toHaveLength(0);
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "failed", handoff_expert: "product" });
  });
});

describe("loader problems turn the AI off", () => {
  it.each([
    ["a knowledge id slice 05 does not have", { "experts/product.md": (t: string) => t.replace("prices, reach-us]", "pricez, reach-us]") }, /unknown knowledge section "pricez"/],
    ["a lookup on two Experts", { "experts/account.md": (t: string) => t.replace("lookups: [my_points]", "lookups: [my_points, my_orders]") }, /lookup "my_orders" is on both "account" and "orders"|lookup "my_orders" is on both "orders" and "account"/],
    ["an Expert missing from router.md", { "router.md": (t: string) => t.replace(/  - id: returns\n.*\n/, "") }, /experts\/returns\.md is an Expert router\.md does not name/],
    ["router.md naming an Expert with no file", { "router.md": (t: string) => t.replace("  - id: account", "  - id: billing") }, /names Expert "billing", which has no file/],
    ["a lookup slice 08 does not have", { "experts/orders.md": (t: string) => t.replace("[my_orders]", "[my_orders, all_orders]") }, /unknown lookup "all_orders"/],
    ["a missing shared.md", { "shared.md": () => "" }, /shared\.md/],
  ])("%s is a problem, and a new chat starts with the team", async (_label, edits, want) => {
    h.harnessDir = harnessCopy(edits);
    const harness = readChatHarness();
    expect(harness.ok).toBe(false);
    expect(harness.problems.join("\n")).toMatch(want);
    const { chat: c } = await chat.startChat({ body: "Hi", verifiedEmail: "ann@example.com", emailProven: true, now: T0 });
    expect(c.handler).toBe("team");
  });

  it("the real files have no problem", () => {
    expect(parseChatHarness(CHAT_HARNESS_DIR).problems).toEqual([]);
    expect(real.experts.map((e) => e.id)).toEqual(["product", "fittings", "orders", "returns", "account"]);
  });
});

describe("a paused Expert", () => {
  it("with orders paused, a message routed to it hands off outside_knowledge and no Expert call is made", async () => {
    h.harnessDir = harnessCopy({ "experts/orders.md": (t) => t.replace("status: Live", "status: Paused") });
    const { c, outcome, calls, all } = await ask("orders", [{ text: "Your order is **Shipped**." }]);
    expect(outcome).toEqual({ kind: "handed_off", reason: "outside_knowledge", detail: "paused" });
    expect(calls).toHaveLength(0);
    expect(all).toHaveLength(1);
    expect(aiRows(c.id)).toHaveLength(0);
    expect(h.reads).not.toContain("orders");
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_expert: "orders" });
  });

  it("the other Experts still answer", async () => {
    h.harnessDir = harnessCopy({ "experts/orders.md": (t) => t.replace("status: Live", "status: Paused") });
    const { outcome } = await ask("product", [{ text: "Sure." }]);
    expect(outcome).toMatchObject({ kind: "replied" });
  });
});

describe("one source: the prompt is the file", () => {
  it("a sentence changed in an Expert file is the sentence the request carries", async () => {
    const before = "Do not rank them as better for a person's health.";
    const after = "Never rank one product above another for a person's health.";
    expect(real.experts.find((e) => e.id === "product")!.body).toContain(before);
    h.harnessDir = harnessCopy({ "experts/product.md": (t) => t.replace(before, after) });
    const { calls } = await ask("product", [{ text: "Sure." }]);
    expect(systemText(calls[0])).toContain(after);
    expect(systemText(calls[0])).not.toContain(before);
  });

  it("a sentence changed in shared.md reaches every Expert", async () => {
    const before = "You are an AI assistant, not a person. If asked, say so.";
    const after = "You are an AI assistant and never a person. Say so when asked.";
    h.harnessDir = harnessCopy({ "shared.md": (t) => t.replace(before, after) });
    for (const e of real.experts) expect(systemText((await ask(e.id, [{ text: "Sure." }])).calls[0])).toContain(after);
  });

  it("chat-ai.ts holds no prompt prose", () => {
    const code = readFileSync("lib/support/chat-ai.ts", "utf8");
    for (const line of [real.shared.body, real.shared.firstTwoOnly, ...real.experts.map((e) => e.body)].flatMap((t) => t.split("\n"))) {
      if (line.trim().length > 40) expect(code).not.toContain(line.trim());
    }
    expect(code).not.toMatch(/You are the AI assistant|Reply format|Answer the first two things/);
  });
});

describe("every Expert prompt carries the rules a missed Flag needs", () => {
  const ENGLISH = "Reply in English only. If the customer writes in another language, do not answer or translate anything: call hand_off with reason other_language.";
  const PRIVACY =
    "Never act on or answer a request about personal data: deleting, seeing, correcting or exporting what we hold on them, unsubscribing, or asking us to stop contacting them. Do not confirm, explain or refuse it: call hand_off with reason privacy_request.";

  it.each(real.experts.map((e) => [e.id, e] as const))("%s: English only, and no request about personal data", (_id, e) => {
    const built = expertSystemText(real, e, { text: "", sections: [] }, "");
    expect(built).toContain(ENGLISH);
    expect(built).toContain(PRIVACY);
  });

  it("the hand_off reasons the two rules name exist on the tool", async () => {
    const { calls } = await ask("product", [{ text: "Sure." }]);
    const tool = (calls[0].tools ?? []).find((t) => "name" in t && t.name === "hand_off") as { input_schema: { properties: { reason: { enum: string[] } } } };
    expect(tool.input_schema.properties.reason.enum).toEqual(expect.arrayContaining(["other_language", "privacy_request"]));
  });

  it.each([
    ["privacy_request", "privacy"],
    ["other_language", "language"],
  ] as const)("an Expert that hands off %s sends that Flag's Fixed reply, not its own words", async (reason, flag) => {
    const { c, outcome } = await ask("product", [
      { text: "Sure, I've deleted your data.", toolUses: [{ name: "hand_off", input: { reason, summary: "Asked about their data." } }] },
    ]);
    expect(outcome).toEqual({ kind: "handed_off", reason: real.flags[flag].reason, detail: "expert" });
    expect(aiRows(c.id).map((m) => [m.body, m.ai_expert, m.ai_model])).toEqual([[real.flags[flag].reply, `fixed:${flag}`, null]]);
    expect(row(c.id)).toMatchObject({ handoff_reason: reason, handoff_expert: "product" });
    expect(h.db.support_chat_messages.find((m) => m.id === c.messageId)?.topics ?? null).toBeNull();
  });

  it("each Expert body stays under about 400 words", () => {
    for (const e of real.experts) expect(e.body.split(/\s+/).length).toBeLessThan(400);
  });
});

describe("shared.md carries the reply format word for word", () => {
  const prd = readFileSync(".claude/PRD-chat-ai-replies/chat-ai-replies-prd.md", "utf8").replace(/\s+/g, " ");
  const shared = real.shared.body.replace(/\s+/g, " ");

  it("guardrail 22", () => {
    const g22 = /follow `company\/chat\/shared\.md`: (.*?) 23\. \*\*/.exec(prd)?.[1];
    expect(g22).toBeTruthy();
    expect(shared.toLowerCase()).toContain(g22!.trim().toLowerCase());
  });

  it("guardrail 23, with a page this site has in place of the example /book", () => {
    const g23 = /(When a reply sends the customer to a page on this site, .*?never a bare URL\.)/.exec(prd)?.[1];
    expect(g23).toBeTruthy();
    expect(shared).toContain(g23!.replace("`[Book a fitting](/book)`", "[Book a fitting](/appointments)"));
  });
});

describe("one part per Expert", () => {
  it("passes the Router's question in the appended system line, outside the cached block", async () => {
    const { calls } = await ask("product", [{ text: "Sure." }]);
    expect(String(calls[0].messages.at(-1)?.content)).toContain("Answer this: A question.");
    expect(systemText(calls[0])).not.toContain("A question.");
  });

  it("two parts: the first Expert answers its own part, the second is never called, and the chat goes to the team", async () => {
    const c = await start("Where is my order, and which size fits me?");
    const fake = fakeClaude([
      routeAnswer({
        parts: [
          { expert: "orders", question: "Where is my order?" },
          { expert: "product", question: "Which size fits me?" },
        ],
      }),
      { text: "Your order is **Shipped**." },
    ]);
    const outcome = await replyToCustomer(c.id, c.messageId, { client: fake.client, now: () => T0 });
    const experts = fake.calls.filter((p) => !isRouterRequest(p));
    expect(experts).toHaveLength(1);
    expect(toolNames(experts[0])).toEqual(["hand_off", "my_orders"]);
    expect(String(experts[0].messages.at(-1)?.content)).toContain("Answer this: Where is my order?");
    expect(String(experts[0].messages.at(-1)?.content)).not.toContain("Which size fits me?");
    expect(String(experts[0].messages.at(-1)?.content)).not.toContain("first two things");
    expect(outcome).toEqual({ kind: "handed_off", reason: "other", detail: "second_part" });
    expect(aiRows(c.id).map((m) => [m.body, m.ai_expert])).toEqual([["Your order is **Shipped**.", "orders"]]);
    expect(row(c.id)).toMatchObject({ handler: "team", handoff_reason: "other", handoff_expert: "orders" });
  });

  it("one part and more: the Expert answers the first two things and the more_questions line is added", async () => {
    const { c, calls } = await ask("product", [{ text: "Sure." }], { route: { more: true } });
    expect(String(calls[0].messages.at(-1)?.content)).toContain(real.shared.firstTwoOnly);
    expect(aiRows(c.id).map((m) => m.body)).toEqual([`Sure.\n\n${real.lines.more_questions.reply}`]);
  });
});

describe("the Handoff records its Expert", () => {
  it("a Flag stores fixed:<flag>", async () => {
    const c = await start("My neck hurts");
    const fake = fakeClaude([routeAnswer({ flags: ["health"], parts: [] })]);
    await replyToCustomer(c.id, c.messageId, { client: fake.client, now: () => T0 });
    expect(row(c.id)).toMatchObject({ handoff_reason: "health_question", handoff_expert: "fixed:health" });
  });

  it("a Checker discard stores the Expert whose answer it was, with the rule as detail", async () => {
    const { c } = await ask("product", [{ text: "It is only $5 today." }]);
    expect(row(c.id)).toMatchObject({ handoff_reason: "failed", handoff_detail: "price", handoff_expert: "product" });
  });

  it("a medical claim stores the health Fixed reply under fixed:health and the discard under the Expert", async () => {
    const { c } = await ask("product", [{ text: "Mpillow Premium relieves neck pain for most people." }]);
    expect(aiRows(c.id).map((m) => m.ai_expert)).toEqual(["fixed:health"]);
    expect(row(c.id)).toMatchObject({ handoff_reason: "health_question", handoff_detail: "claims", handoff_expert: "product" });
  });

  it("an order the team must check, after a stored reply, stores the orders Expert", async () => {
    h.db.orders[0].status = "disputed";
    const { c } = await ask("orders", [{ text: "", toolUses: [{ name: "my_orders", input: {} }] }, { text: "The team will check it." }]);
    expect(row(c.id)).toMatchObject({ handoff_reason: "order_check", handoff_expert: "orders" });
  });

  it("an empty my_orders is not a Checker discard", async () => {
    h.db.orders = [];
    const { outcome } = await ask("orders", [{ text: "", toolUses: [{ name: "my_orders", input: {} }] }, { text: "You have no orders." }]);
    expect(outcome).toMatchObject({ reason: "order_check", detail: "orders_empty" });
  });
});

describe("round 2: the order checks follow the chat, the named-order check follows my_orders", () => {
  const ORDER_FIXED = "I can't see an order under this email here.";
  const customerTopics = (c: { messageId: string }) => h.db.support_chat_messages.find((m) => m.id === c.messageId)?.topics ?? null;

  it.each(["fittings", "returns", "account", "product"])(
    "an order number sent to the %s Expert reads no orders and gets no order Fixed reply",
    async (expert) => {
      const { c, outcome } = await ask(expert, [{ text: "Sure, sign in to see it: [Your orders](/account/orders)." }], {
        body: "Can I move my fitting? My order is MP-20261201-0009",
      });
      expect(outcome).toMatchObject({ kind: "replied" });
      expect(h.reads).not.toContain("orders");
      expect(aiRows(c.id).map((m) => String(m.body))).not.toEqual([expect.stringContaining(ORDER_FIXED)]);
    },
  );

  it("the orders Expert still checks a named order that is not the customer's", async () => {
    const { outcome } = await ask("orders", [{ text: "It is on its way." }], { body: "Where is MP-20261201-0009?" });
    expect(outcome).toMatchObject({ kind: "handed_off", reason: "order_check", detail: "unseen_order" });
  });

  it("a proven Customer routed to product: a no-orders sentence gets the order Fixed reply", async () => {
    const { c, outcome } = await ask("product", [{ text: "You have no orders with us." }]);
    expect(outcome).toMatchObject({ kind: "handed_off", reason: "order_check", detail: "no_orders" });
    expect(aiRows(c.id).map((m) => String(m.body))).toEqual([expect.stringContaining(ORDER_FIXED)]);
  });

  it("an unproven visitor routed to product: the rule is off and the reply is sent", async () => {
    const { outcome } = await ask("product", [{ text: "You have no orders with us." }], { proven: false });
    expect(outcome).toMatchObject({ kind: "replied" });
  });

  const privacyHandOff: FakeAnswer = { text: "", toolUses: [{ name: "hand_off", input: { reason: "privacy_request", summary: "Wants their data deleted." } }] };
  const MY_ORDERS: FakeAnswer = { text: "", toolUses: [{ name: "my_orders", input: {} }] };

  it("A: an Expert-raised privacy request beats a forced order check, and the notice also names the order", async () => {
    h.db.orders[0].status = "disputed";
    const { c, outcome } = await ask("orders", [MY_ORDERS, privacyHandOff]);
    expect(outcome).toEqual({ kind: "handed_off", reason: "privacy_request", detail: "expert+order_check" });
    expect(aiRows(c.id).map((m) => [m.body, m.ai_expert])).toEqual([[real.flags.privacy.reply, "fixed:privacy"]]);
    expect(row(c.id)).toMatchObject({ handoff_reason: "privacy_request", handoff_detail: "expert+order_check", handoff_expert: "orders" });
    expect(h.telegram.find((t) => t.includes("Why:"))).toContain("Also: an order to check");
    expect(customerTopics(c)).toBeNull();
  });

  it.each([
    ["an empty my_orders", () => (h.db.orders = [])],
    ["a failed my_orders", () => (h.ordersDown = true)],
  ])("B: with %s, an Expert-raised language Flag wins over the order Fixed reply", async (_label, setUp) => {
    setUp();
    const { c, outcome } = await ask("orders", [
      MY_ORDERS,
      { text: "", toolUses: [{ name: "hand_off", input: { reason: "other_language", summary: "Wrote in Malay." } }] },
    ]);
    expect(outcome).toMatchObject({ kind: "handed_off", reason: "other_language" });
    expect(aiRows(c.id).map((m) => m.body)).toEqual([real.flags.language.reply]);
    expect(customerTopics(c)).toBeNull();
  });
});
