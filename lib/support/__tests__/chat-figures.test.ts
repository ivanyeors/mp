import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { CHAT_HARNESS_DIR, parseChatHarness } from "../chat-experts";
import { chatExpertFigureLines, chatExpertFigures, chatExpertTopics, discardRule, monthRange, singaporeMonth } from "../chat-figures";

const IN = "2026-12-10T04:00:00.000Z";
const NOVEMBER = "2026-11-30T15:59:00.000Z";
const JANUARY = "2026-12-31T16:00:00.000Z";

let n = 0;
const reply = (ai_expert: string, created_at = IN) => ({ id: ++n, chat_id: `c${n}`, sender: "ai", body: "x", ai_expert, created_at });
const handoff = (handoff_expert: string | null, handoff_reason: string, handoff_detail: string | null, handed_off_at = IN) => ({
  id: `chat-${++n}`,
  handoff_expert,
  handoff_reason,
  handoff_detail,
  handed_off_at,
});

function seeded(): FakeDb {
  return {
    support_chat_messages: [
      reply("product"),
      reply("product"),
      reply("fixed:health"),
      { id: ++n, chat_id: "c", sender: "customer", body: "hi", ai_expert: null, created_at: IN },
      reply("product", NOVEMBER),
      reply("product", JANUARY),
    ],
    support_chats: [
      handoff("orders", "order_check", "needs_team"),
      handoff("product", "failed", "price"),
      handoff("fixed:health", "health_question", "flag", NOVEMBER),
      handoff(null, "cap_reached", "replies_per_chat"),
    ],
  };
}

const read = (db: FakeDb) => chatExpertFigures("2026-12", fakeSupabaseAdmin(db) as unknown as SupabaseClient);

describe("chatExpertFigures", () => {
  it("counts two product replies, one orders order_check Handoff, one fixed:health reply and one price discard, each once under its name", async () => {
    const figures = await read(seeded());
    expect(figures).toEqual([
      { name: "fixed:health", replies: 1, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0 },
      { name: "orders", replies: 0, unhelpful: 0, wrong: 0, handoffs: { order_check: 1 }, discards: {}, routerFlags: 0 },
      { name: "product", replies: 2, unhelpful: 0, wrong: 0, handoffs: { failed: 1 }, discards: { price: 1 }, routerFlags: 0 },
    ]);
  });

  it("reads the Singapore month: a row a minute before it starts or at the next month's start is left out", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-11-30T16:00:00.000Z", to: "2026-12-31T16:00:00.000Z" });
    expect(singaporeMonth(new Date("2026-11-30T16:00:00Z"))).toBe("2026-12");
    expect(singaporeMonth(new Date("2026-11-30T15:59:59Z"))).toBe("2026-11");
    expect(() => monthRange("2026-13")).toThrow(/YYYY-MM/);
  });

  it("a Checker discard is read from handoff_detail; other details are not discards", () => {
    expect(discardRule("price")).toBe("price");
    expect(discardRule("claims+order_check")).toBe("claims");
    expect(discardRule("no_orders")).toBe("no_orders");
    for (const d of ["orders_empty", "needs_team", "flag", "paused", "second_part", "tool_rounds", "expert", "expert+order_check", null]) {
      expect(discardRule(d)).toBeNull();
    }
  });

  it("the General panel's lines name each Expert and Flag in plain words", async () => {
    const harness = parseChatHarness(CHAT_HARNESS_DIR);
    expect(chatExpertFigureLines(await read(seeded()), harness)).toEqual([
      "Product and sizing: 2 replies, 1 handed off (1 the AI failed), 1 discarded by the Checker (1 price)",
      "Orders and delivery: 0 replies, 1 handed off (1 an order to check)",
      "Health Flag: 1 reply",
    ]);
  });

  it("names the two code-sent replies in plain words", () => {
    const harness = parseChatHarness(CHAT_HARNESS_DIR);
    const lines = chatExpertFigureLines(
      [
        { name: "fixed:order_check", replies: 1, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0 },
        { name: "fixed:clarify", replies: 2, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0 },
      ],
      harness,
    );
    expect(lines).toEqual(["Clarify line: 2 replies", "Order the chat cannot see: 1 reply"]);
  });

  it("counts one unhelpful and one wrong under the Expert whose reply was marked, and none under the others", async () => {
    const db = seeded();
    db.support_chat_messages.push(
      { ...reply("orders"), ai_customer_mark: "unhelpful" },
      { ...reply("product"), ai_staff_mark: "wrong" },
      { ...reply("orders", NOVEMBER), ai_staff_mark: "wrong" },
    );
    const figures = await read(db);
    expect(figures.map((f) => [f.name, f.replies, f.unhelpful, f.wrong])).toEqual([
      ["fixed:health", 1, 0, 0],
      ["orders", 1, 1, 0],
      ["product", 3, 0, 1],
    ]);
    expect(chatExpertFigureLines(figures, parseChatHarness(CHAT_HARNESS_DIR))).toEqual([
      "Product and sizing: 3 replies, 1 handed off (1 the AI failed), 1 discarded by the Checker (1 price), 1 marked wrong by the team",
      "Orders and delivery: 1 reply, 1 handed off (1 an order to check), 1 marked unhelpful by the customer",
      "Health Flag: 1 reply",
    ]);
    expect(chatExpertTopics(figures, parseChatHarness(CHAT_HARNESS_DIR))).toEqual([
      { name: "Product and sizing", replies: 3, toTeam: 1, toTeamWhy: "1 the AI failed", blocked: 1, blockedWhy: "1 price", unhelpful: 0, wrong: 1, sentAsTwo: null },
      { name: "Orders and delivery", replies: 1, toTeam: 1, toTeamWhy: "1 an order to check", blocked: 0, blockedWhy: "", unhelpful: 1, wrong: 0, sentAsTwo: null },
      { name: "Health Flag", replies: 1, toTeam: 0, toTeamWhy: "", blocked: 0, blockedWhy: "", unhelpful: 0, wrong: 0, sentAsTwo: null },
    ]);
  });
});

describe("two-part replies (slice 16)", () => {
  const two = (ai_expert: string, ai_note: string | null = null) => ({ ...reply(ai_expert), ai_note });

  it("a marked two-part reply counts as unhelpful or wrong under both of its Experts, not under Two-part replies", async () => {
    const db: FakeDb = {
      support_chat_messages: [
        { ...two("orders+product"), ai_customer_mark: "unhelpful" },
        { ...two("product+returns"), ai_staff_mark: "wrong" },
      ],
      support_chats: [],
    };
    const figures = await read(db);
    expect(figures.map((f) => [f.name, f.unhelpful, f.wrong])).toEqual([
      ["orders", 1, 0],
      ["product", 1, 1],
      ["returns", 0, 1],
      ["two_part", 0, 0],
    ]);
  });

  it("counts a two-part reply once under each Expert and once under Two-part replies, with the share that fell back", async () => {
    const db: FakeDb = {
      support_chat_messages: [two("orders+product"), two("orders+product", "composer_fallback"), two("fittings+product"), two("product+returns"), reply("product")],
      support_chats: [handoff("orders+product", "failed", "job_error"), handoff("product", "failed", "price; open: Which size fits me?")],
    };
    const figures = await read(db);
    expect(figures).toEqual([
      { name: "fittings", replies: 1, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0 },
      { name: "orders", replies: 2, unhelpful: 0, wrong: 0, handoffs: { failed: 1 }, discards: {}, routerFlags: 0 },
      { name: "product", replies: 5, unhelpful: 0, wrong: 0, handoffs: { failed: 2 }, discards: { price: 1 }, routerFlags: 0 },
      { name: "returns", replies: 1, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0 },
      { name: "two_part", replies: 4, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, fellBack: 1, routerFlags: 0 },
    ]);
    const harness = parseChatHarness(CHAT_HARNESS_DIR);
    expect(chatExpertFigureLines(figures, harness)).toContain("Two-part replies: 4 replies, 1 sent as the two answers (25%)");
    expect(chatExpertFigureLines(figures, harness)).toContain("Product and sizing: 5 replies, 2 handed off (2 the AI failed), 1 discarded by the Checker (1 price)");
    expect(chatExpertTopics(figures, harness).find((t) => t.name === "Two-part replies")).toMatchObject({ replies: 4, sentAsTwo: 1 });
  });

  it("an open part's detail keeps the failing part's Checker rule in front of its question", () => {
    expect(discardRule("open: Which size fits me?")).toBeNull();
    expect(discardRule("paused; open: Which size fits me?")).toBeNull();
    expect(discardRule("price; open: Which size fits me?")).toBe("price");
    expect(discardRule("link; open: Is it price; open: or not?")).toBe("link");
    expect(discardRule("needs_team; open: Which size fits me?")).toBeNull();
  });

  it("a Flag or claims cut short by the deadline: only claims counts as a Checker discard", () => {
    expect(discardRule("claims+deadline")).toBe("claims");
    expect(discardRule("claims+order_check+deadline")).toBe("claims");
    expect(discardRule("expert+deadline")).toBeNull();
    expect(discardRule("expert+order_check+deadline")).toBeNull();
  });

  it("an order outcome that wins over a part the Checker failed still counts that discard under the failed part's Expert", async () => {
    const figures = await read({
      support_chat_messages: [],
      support_chats: [
        handoff("orders", "order_check", "needs_team; discarded: product/price; open: Which size fits me?"),
        handoff("orders", "order_check", "orders_empty; discarded: returns/link; open: Can I return it?"),
        handoff("orders", "order_check", "orders_empty; open: Which size fits me?"),
      ],
    });
    expect(figures.map((f) => [f.name, f.handoffs, f.discards])).toEqual([
      ["orders", { order_check: 3 }, {}],
      ["product", {}, { price: 1 }],
      ["returns", {}, { link: 1 }],
    ]);
    expect(discardRule("needs_team; discarded: product/price; open: Which size fits me?")).toBeNull();
  });

  it("a money-status turn that sent both answers without the Composer counts as sent as the two answers", async () => {
    const figures = await read({
      support_chat_messages: [two("orders+product", "composer_fallback"), two("orders+product")],
      support_chats: [handoff("orders", "order_check", "needs_team")],
    });
    expect(figures.find((f) => f.name === "two_part")).toEqual({ name: "two_part", replies: 2, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0, fellBack: 1 });
  });
});
