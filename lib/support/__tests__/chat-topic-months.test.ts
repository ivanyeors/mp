import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { groupTopicMonths, runChatTopicMonths, topicLabel, type TopicMonthRow } from "../chat-topic-months";

const DEC = "2026-12-10T04:00:00.000Z";
const NOV = "2026-11-20T04:00:00.000Z";
const OCT = "2026-10-20T04:00:00.000Z";
const NOW = new Date("2026-12-15T02:00:00.000Z");

let n = 0;
const customer = (chat_id: string, topics: string[] | null, created_at = DEC) => ({
  id: ++n,
  chat_id,
  sender: "customer",
  body: `customer text ${n} (marker Q7Z)`,
  topics,
  generic_question: null,
  ai_expert: null,
  created_at,
});
const ai = (chat_id: string, ai_expert: string, created_at = DEC) => ({ id: ++n, chat_id, sender: "ai", body: "reply", topics: null, ai_expert, created_at });

function seeded(): FakeDb {
  return {
    support_chats: ["a", "b", "c", "d", "e"].map((id) => ({ id, email: `${id}@marker.test` })),
    support_chat_messages: [
      customer("a", ["delivery"]),
      ai("a", "orders"),
      customer("a", ["delivery"]),
      customer("b", ["delivery"]),
      customer("c", ["prices", "delivery"]),
      ai("c", "orders+product"),
      customer("d", null),
      ai("d", "fixed:health"),
      customer("e", null),
      customer("e", null),
      { id: ++n, chat_id: "e", sender: "staff", body: "Hello", topics: null, ai_expert: null, created_at: DEC },
    ],
    support_chat_topic_months: [],
  };
}

type Row = Record<string, unknown>;
const admin = (db: FakeDb) => {
  const fake = fakeSupabaseAdmin(db);
  return {
    from: (table: string) => {
      const q = fake.from(table) as ReturnType<typeof fake.from> & { upsert?: unknown };
      q.upsert = async (rows: Row[], o: { onConflict: string }) => {
        const keys = o.onConflict.split(",");
        const list = (db[table] ??= []);
        for (const row of rows) {
          const found = list.find((r) => keys.every((k) => r[k] === row[k]));
          if (found) Object.assign(found, row);
          else list.push({ ...row });
        }
        return { error: null };
      };
      return q;
    },
  } as unknown as SupabaseClient;
};
const stored = (db: FakeDb, month: string) =>
  (db.support_chat_topic_months as TopicMonthRow[])
    .filter((r) => r.month === month)
    .map(({ kind, key, messages, chats }) => ({ kind, key, messages, chats }));
const row = (db: FakeDb, month: string, kind: string, key: string) => stored(db, month).find((r) => r.kind === kind && r.key === key);

describe("runChatTopicMonths", () => {
  it("counts each topic, each Flag and the totals of the month", async () => {
    const db = seeded();
    expect(await runChatTopicMonths(admin(db), NOW)).toEqual({ months: 2 });
    expect(row(db, "2026-12-01", "topic", "delivery")).toEqual({ kind: "topic", key: "delivery", messages: 4, chats: 3 });
    expect(row(db, "2026-12-01", "topic", "prices")).toMatchObject({ messages: 1, chats: 1 });
    expect(row(db, "2026-12-01", "flag", "health")).toMatchObject({ messages: 1, chats: 1 });
    expect(row(db, "2026-12-01", "total", "customer_messages")).toMatchObject({ messages: 7, chats: 5 });
    expect(row(db, "2026-12-01", "total", "tagged")).toMatchObject({ messages: 4, chats: 3 });
    expect(stored(db, "2026-12-01").filter((r) => r.kind === "topic").map((r) => r.key).sort()).toEqual(["delivery", "prices"]);
  });

  it("stores counts only: no message text, chat id or email", async () => {
    const db = seeded();
    await runChatTopicMonths(admin(db), NOW);
    const json = JSON.stringify(db.support_chat_topic_months);
    for (const m of ["marker", "Q7Z", '"a"', "@", "reply"]) expect(json).not.toContain(m);
    for (const r of db.support_chat_topic_months) expect(Object.keys(r).sort()).toEqual(["chats", "key", "kind", "messages", "month", "updated_at"]);
  });

  it("counts a flagged message by its Flag and under no topic", async () => {
    const db: FakeDb = {
      support_chat_messages: [customer("p", null), ai("p", "fixed:privacy")],
      support_chat_topic_months: [],
    };
    await runChatTopicMonths(admin(db), NOW);
    expect(row(db, "2026-12-01", "flag", "privacy")).toMatchObject({ messages: 1, chats: 1 });
    expect(stored(db, "2026-12-01").filter((r) => r.kind === "topic")).toEqual([]);
    expect(row(db, "2026-12-01", "total", "tagged")).toMatchObject({ messages: 0 });
    expect(row(db, "2026-12-01", "total", "customer_messages")).toMatchObject({ messages: 1 });
  });

  it("writes the current and the previous Singapore month only", async () => {
    const db = seeded();
    db.support_chat_messages.push(customer("n", ["care"], NOV), customer("o", ["booking"], OCT));
    db.support_chat_messages.push(customer("edge", ["payment"], "2026-11-30T16:30:00.000Z"));
    await runChatTopicMonths(admin(db), NOW);
    expect(row(db, "2026-11-01", "topic", "care")).toMatchObject({ messages: 1 });
    expect(row(db, "2026-12-01", "topic", "payment")).toMatchObject({ messages: 1 });
    expect(row(db, "2026-11-01", "topic", "payment")).toBeUndefined();
    expect(stored(db, "2026-10-01")).toEqual([]);
  });

  it("keeps a stored month unchanged after its chats are deleted", async () => {
    const db = seeded();
    await runChatTopicMonths(admin(db), NOW);
    const december = structuredClone(db.support_chat_topic_months.filter((r) => r.month === "2026-12-01"));
    expect(december.length).toBeGreaterThan(0);
    db.support_chats = [];
    db.support_chat_messages = [];
    expect(await runChatTopicMonths(admin(db), new Date("2027-02-15T02:00:00.000Z"))).toEqual({ months: 2 });
    expect(db.support_chat_topic_months.filter((r) => r.month === "2026-12-01")).toEqual(december);
    expect(row(db, "2027-01-01", "total", "customer_messages")).toMatchObject({ messages: 0 });
  });

  it("leaves the same rows after two runs on the same day", async () => {
    const db = seeded();
    await runChatTopicMonths(admin(db), NOW);
    const first = structuredClone(db.support_chat_topic_months);
    await runChatTopicMonths(admin(db), new Date(NOW.getTime() + 3_600_000));
    const counts = (rows: Record<string, unknown>[]) => rows.map((r) => [r.month, r.kind, r.key, r.messages, r.chats]);
    expect(counts(db.support_chat_topic_months)).toEqual(counts(first));
    expect(db.support_chat_topic_months).toHaveLength(first.length);
  });

  it("sets a topic that no longer has messages this month to zero rather than leaving its old count", async () => {
    const db = seeded();
    db.support_chat_topic_months.push({ month: "2026-12-01", kind: "topic", key: "care", messages: 3, chats: 2, updated_at: "x" });
    await runChatTopicMonths(admin(db), NOW);
    expect(row(db, "2026-12-01", "topic", "care")).toMatchObject({ messages: 0, chats: 0 });
  });

  it("returns { error } and never throws when a read fails", async () => {
    const broken = {
      from: () => {
        const q: Record<string, unknown> = {};
        for (const m of ["select", "in", "gte", "lt", "order", "eq"]) q[m] = () => q;
        q.range = async () => ({ data: null, error: { message: "connection reset" } });
        return q;
      },
    } as unknown as SupabaseClient;
    const result = await runChatTopicMonths(broken, NOW);
    expect(result).toHaveProperty("error");
    expect((result as { error: string }).error).toContain("connection reset");
  });

  it("returns { error } when the write fails", async () => {
    const db = seeded();
    const real = admin(db);
    const failing = {
      from: (table: string) => {
        const q = real.from(table) as unknown as Record<string, unknown>;
        if (table === "support_chat_topic_months") q.upsert = async () => ({ error: { message: "disk full" } });
        return q;
      },
    } as unknown as SupabaseClient;
    expect(await runChatTopicMonths(failing, NOW)).toEqual({ error: "Could not store the topic figures of 2026-12: disk full" });
  });
});

describe("groupTopicMonths and topicLabel", () => {
  it("groups newest first, drops zero topics, orders by messages and names a retired id", () => {
    const months = groupTopicMonths([
      { month: "2026-11-01", kind: "topic", key: "care", messages: 2, chats: 2 },
      { month: "2026-12-01", kind: "topic", key: "care", messages: 1, chats: 1 },
      { month: "2026-12-01", kind: "topic", key: "delivery", messages: 5, chats: 4 },
      { month: "2026-12-01", kind: "topic", key: "prices", messages: 0, chats: 0 },
      { month: "2026-12-01", kind: "flag", key: "health", messages: 2, chats: 2 },
      { month: "2026-12-01", kind: "total", key: "customer_messages", messages: 9, chats: 6 },
      { month: "2026-12-01", kind: "total", key: "tagged", messages: 6, chats: 5 },
    ]);
    expect(months.map((m) => m.month)).toEqual(["2026-12", "2026-11"]);
    expect(months[0].topics.map((t) => t.key)).toEqual(["delivery", "care"]);
    expect(months[0].flags.health.messages).toBe(2);
    expect(months[0].flags.privacy.messages).toBe(0);
    expect(months[0]).toMatchObject({ customerMessages: 9, tagged: 6 });
    expect(topicLabel("delivery")).toBe("Delivery");
    expect(topicLabel("pillow_sprays")).toBe("pillow_sprays (retired)");
  });
});
