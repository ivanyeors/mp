import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ sendGroupMessage: vi.fn() }));
vi.mock("@/lib/telegram/bot-api", () => ({ sendGroupMessage: h.sendGroupMessage }));

const { CHAT_HARNESS_DIR, parseChatHarness } = await import("../chat-experts");
const { isSingaporeMonday, lastSingaporeWeek, pickSampleReferences, postWeeklyAiSample, telegramPostLink, WEEKLY_SAMPLE_SIZE } =
  await import("../chat-weekly-sample");

const harness = parseChatHarness(CHAT_HARNESS_DIR);
const MONDAY_10AM_SGT = new Date("2026-12-14T02:00:00Z");
const IN_WEEK = "2026-12-10T04:00:00.000Z";

let n = 0;
const reply = (extra: Record<string, unknown> = {}) => ({
  id: ++n,
  chat_id: `${String(n).padStart(6, "0")}aa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
  sender: "ai",
  body: `Reply text ${n}`,
  ai_expert: "product",
  ai_model: "claude-opus-5-5",
  ai_customer_mark: null,
  ai_staff_mark: null,
  telegram_message_id: 5000 + n,
  created_at: IN_WEEK,
  ai_marked_at: extra.ai_customer_mark || extra.ai_staff_mark ? (extra.created_at ?? IN_WEEK) : null,
  ...extra,
});

beforeEach(() => {
  n = 0;
  h.sendGroupMessage.mockReset();
  h.sendGroupMessage.mockResolvedValue({ ok: true, chatId: -1, messageId: 1 });
});

const run = (db: FakeDb, now = MONDAY_10AM_SGT, random = () => 0.5) =>
  postWeeklyAiSample(now, { admin: fakeSupabaseAdmin(db) as unknown as SupabaseClient, random, harness });

describe("the weekly AI sample", () => {
  it("is posted on a Singapore Monday only", async () => {
    const db = { support_chat_messages: [reply()], support_chats: [] };
    for (const day of ["2026-12-15T02:00:00Z", "2026-12-13T02:00:00Z", "2026-12-14T16:30:00Z", "2026-12-13T15:59:00Z"]) {
      expect(await run(db, new Date(day))).toEqual({ posted: false, why: "not_monday" });
    }
    expect(h.sendGroupMessage).not.toHaveBeenCalled();
    expect(isSingaporeMonday(new Date("2026-12-13T16:00:00Z"))).toBe(true);
    expect(await run(db)).toEqual({ posted: true, references: 1 });
    expect(h.sendGroupMessage).toHaveBeenCalledTimes(1);
  });

  it("reads last week, Monday to Monday in Singapore", () => {
    expect(lastSingaporeWeek(MONDAY_10AM_SGT)).toEqual({ from: "2026-12-06T16:00:00.000Z", to: "2026-12-13T16:00:00.000Z" });
  });

  it("lists every wrong-marked reply first, then unhelpful, then random ones, ten at most", async () => {
    const randoms = Array.from({ length: 12 }, () => reply());
    const unhelpful = reply({ ai_customer_mark: "unhelpful", ai_expert: "orders" });
    const wrong = [reply({ ai_staff_mark: "wrong" }), reply({ ai_staff_mark: "wrong", ai_customer_mark: "unhelpful" })];
    const fixed = reply({ ai_model: null, ai_expert: "fixed:health" });
    const lastWeekBefore = reply({ ai_staff_mark: "wrong", created_at: "2026-12-06T15:59:00.000Z" });
    const db = {
      support_chat_messages: [...randoms, unhelpful, fixed, ...wrong, lastWeekBefore, { id: 999, chat_id: "c", sender: "customer", body: "hi", created_at: IN_WEEK }],
      support_chats: [{ id: "h1", handoff_expert: "orders", handoff_reason: "order_check", handoff_detail: null, handed_off_at: IN_WEEK }],
    };
    expect(await run(db)).toEqual({ posted: true, references: WEEKLY_SAMPLE_SIZE });
    const text = h.sendGroupMessage.mock.calls[0][0] as string;
    const refs = text.split("\n").filter((l) => /^\d+\. #/.test(l));
    expect(refs).toHaveLength(10);
    expect(refs[0]).toContain("marked wrong");
    expect(refs[1]).toContain("marked wrong");
    expect(refs[2]).toContain("Orders and delivery · marked unhelpful");
    expect(refs.slice(3).every((l) => l.includes(" · random · "))).toBe(true);
    expect(refs[0]).toBe(`1. #000014 · Product and sizing · marked wrong · ${telegramPostLink(wrong[0].telegram_message_id)}`);
    expect(text).not.toContain(String(lastWeekBefore.telegram_message_id));
    expect(text).not.toContain(String(fixed.telegram_message_id));
    expect(text).toContain("16 AI replies · 1 Handoff");
    expect(text).toContain("Product and sizing: 14 replies, 1 marked unhelpful by the customer, 2 marked wrong by the team");
    expect(text).toContain("Orders and delivery: 1 reply, 1 handed off (1 an order to check), 1 marked unhelpful by the customer");
    expect(text).not.toMatch(/Reply text/);
  });

  it("names both Experts of a marked two-part reply, and counts the mark under each", async () => {
    const two = reply({ ai_expert: "orders+product", ai_staff_mark: "wrong" });
    expect(await run({ support_chat_messages: [two], support_chats: [] })).toEqual({ posted: true, references: 1 });
    const text = h.sendGroupMessage.mock.calls[0][0] as string;
    expect(text).toContain(`1. #${two.chat_id.slice(0, 6)} · Orders and delivery + Product and sizing · marked wrong · `);
    expect(text).toContain("Orders and delivery: 1 reply, 1 marked wrong by the team");
    expect(text).toContain("Product and sizing: 1 reply, 1 marked wrong by the team");
  });

  it("lists every wrong mark, even past ten, before any random reply", () => {
    const rows = [...Array.from({ length: 5 }, () => reply()), ...Array.from({ length: 11 }, () => reply({ ai_staff_mark: "wrong" }))];
    const refs = pickSampleReferences(rows as never, () => 0);
    expect(refs).toHaveLength(10);
    expect(refs.every((r) => r.why === "marked wrong")).toBe(true);
  });

  it("links a reply to its post in the team's Telegram group", () => {
    expect(telegramPostLink(555)).toBe("https://t.me/c/1279910218/555");
  });

  it("posts nothing on a Monday after a week with no AI replies and no Handoffs", async () => {
    expect(await run({ support_chat_messages: [], support_chats: [] })).toEqual({ posted: false, why: "no_ai_activity" });
    expect(h.sendGroupMessage).not.toHaveBeenCalled();
  });

  for (const [kind, mark, why, line] of [
    ["customer's Not helpful", { ai_customer_mark: "unhelpful" }, "marked unhelpful", "1 marked unhelpful by the customer"],
    ["Staff's /wrong", { ai_staff_mark: "wrong" }, "marked wrong", "1 marked wrong by the team"],
  ] as const) {
    it(`lists a reply from an earlier week whose ${kind} landed this week, and counts the mark this week`, async () => {
      const MONDAY_7_DEC = new Date("2026-12-07T02:00:00Z");
      const late = reply({ ai_expert: "orders", created_at: "2026-11-27T04:00:00.000Z", ai_marked_at: "2026-12-01T04:00:00.000Z", ...mark });
      const inWeek = reply({ created_at: "2026-12-03T04:00:00.000Z" });
      const db = { support_chat_messages: [late, inWeek], support_chats: [] };

      expect(await run(db, MONDAY_7_DEC)).toEqual({ posted: true, references: 2 });
      const text = h.sendGroupMessage.mock.calls[0][0] as string;
      const refs = text.split("\n").filter((l) => /^\d+\. #/.test(l));
      expect(refs[0]).toBe(`1. #000001 · Orders and delivery · ${why} · ${telegramPostLink(late.telegram_message_id)}`);
      expect(refs[1]).toContain(" · random · ");
      expect(text).toContain("1 AI reply · 0 Handoffs");
      expect(text).toContain(`Orders and delivery: 0 replies, ${line}`);
      expect(text).not.toMatch(/Reply text/);
    });
  }

  it("says how many were marked when more than ten were, and that ten are listed", async () => {
    const wrong = Array.from({ length: 13 }, () => reply({ ai_staff_mark: "wrong", ai_marked_at: IN_WEEK }));
    const unhelpful = Array.from({ length: 2 }, () => reply({ ai_customer_mark: "unhelpful", ai_marked_at: IN_WEEK }));
    await run({ support_chat_messages: [...wrong, ...unhelpful, reply()], support_chats: [] });
    const text = h.sendGroupMessage.mock.calls[0][0] as string;
    expect(text).toContain("To read: 15 marked last week (13 wrong, 2 unhelpful), the first 10 listed, wrong first:");
    expect(text.split("\n").filter((l) => /^\d+\. #/.test(l))).toHaveLength(10);
  });
});

describe("the topics line on the first Monday of a month", () => {
  const FIRST_MONDAY = new Date("2026-12-07T02:00:00Z");
  const SECOND_MONDAY = new Date("2026-12-14T02:00:00Z");
  const topic = (month: string, key: string, messages: number) => ({ month, kind: "topic", key, messages, chats: messages });
  const seeded = (): FakeDb => ({
    support_chat_messages: [reply({ created_at: "2026-12-03T04:00:00.000Z" }), reply({ created_at: IN_WEEK })],
    support_chats: [],
    support_chat_topic_months: [
      topic("2026-11-01", "delivery", 31),
      topic("2026-11-01", "prices", 12),
      topic("2026-11-01", "sizing_and_fit", 40),
      topic("2026-11-01", "care", 5),
      topic("2026-11-01", "booking", 9),
      topic("2026-11-01", "payment", 2),
      topic("2026-11-01", "pillow_sprays", 0),
      topic("2026-12-01", "complaint", 99),
      { month: "2026-11-01", kind: "flag", key: "health", messages: 77, chats: 77 },
      { month: "2026-11-01", kind: "total", key: "customer_messages", messages: 500, chats: 200 },
    ],
  });

  it("adds last month's five largest topics with their counts on the first Monday", async () => {
    expect(await run(seeded(), FIRST_MONDAY)).toMatchObject({ posted: true });
    const text = h.sendGroupMessage.mock.calls[0][0] as string;
    expect(text).toContain(
      "Last month customers asked most about: Sizing and fit (40), Delivery (31), Prices (12), Booking (9), Care (5). See the Agents page.",
    );
    expect(text).not.toContain("Payment (2)");
    expect(text).not.toContain("Complaint");
    expect(text).not.toContain("77");
  });

  it("has no topics line on the second Monday", async () => {
    expect(await run(seeded(), SECOND_MONDAY)).toMatchObject({ posted: true });
    const text = h.sendGroupMessage.mock.calls[0][0] as string;
    expect(text).not.toContain("asked most about");
  });

  it("names a retired topic id as retired, and adds no line when last month has no topics", async () => {
    const db = seeded();
    db.support_chat_topic_months = [topic("2026-11-01", "pillow_sprays", 3)];
    await run(db, FIRST_MONDAY);
    expect(h.sendGroupMessage.mock.calls[0][0]).toContain("pillow_sprays (retired) (3)");
    db.support_chat_topic_months = [];
    await run(db, FIRST_MONDAY);
    expect(h.sendGroupMessage.mock.calls[1][0]).not.toContain("asked most about");
  });
});
