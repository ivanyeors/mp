import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { destructiveSql } from "@/.claude/hooks/guard.mjs";
import { runSupportChatRetention, supportChatCutoff } from "@/lib/support/chat-retention";
import { IN_CHUNK } from "@/lib/supabase/select-all";

type Chat = { id: string; created_at: string; last_message_at: string };
type Message = { id: number; chat_id: string };

function fakeAdmin(chats: Chat[], messages: Message[], failDeleteCall = 0) {
  const db = { chats, messages, deleteCalls: 0, inLengths: [] as number[] };
  const query = (mode: "select" | "delete") => {
    const filters: ((c: Chat) => boolean)[] = [];
    let order: keyof Chat | null = null;
    let limit = Infinity;
    const rows = () => {
      let out = db.chats.filter((c) => filters.every((f) => f(c)));
      if (order) out = [...out].sort((a, b) => a[order!].localeCompare(b[order!]));
      return out.slice(0, limit);
    };
    const run = () => {
      if (mode === "select") return { data: rows().map((c) => ({ id: c.id })), error: null };
      db.deleteCalls++;
      if (db.deleteCalls === failDeleteCall) return { data: null, error: { message: "connection reset" } };
      const gone = new Set(rows().map((c) => c.id));
      db.chats = db.chats.filter((c) => !gone.has(c.id));
      db.messages = db.messages.filter((m) => !gone.has(m.chat_id));
      return { data: [...gone].map((id) => ({ id })), error: null };
    };
    const q = {
      lt: (col: keyof Chat, v: string) => (filters.push((c) => c[col] < v), q),
      in: (col: keyof Chat, vs: string[]) => (db.inLengths.push(vs.length), filters.push((c) => vs.includes(c[col])), q),
      order: (col: keyof Chat) => ((order = col), q),
      limit: (n: number) => ((limit = n), q),
      select: () => q,
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return q;
  };
  const admin = {
    from: (table: string) => {
      if (table !== "support_chats") throw new Error(`unexpected table ${table}`);
      return { select: () => query("select"), delete: () => query("delete") };
    },
  } as unknown as SupabaseClient;
  return { admin, db };
}

const NOW = new Date("2026-12-17T02:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const monthsBefore = (n: number) => {
  const d = new Date(NOW);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d;
};
const iso = (d: Date) => d.toISOString();

describe("runSupportChatRetention", () => {
  it("deletes only chats whose last message is more than 12 months old, with their messages", async () => {
    const chats: Chat[] = [
      { id: "m11", created_at: iso(monthsBefore(11)), last_message_at: iso(monthsBefore(11)) },
      { id: "m12-minus-day", created_at: iso(monthsBefore(13)), last_message_at: iso(new Date(monthsBefore(12).getTime() + DAY)) },
      { id: "m12-plus-day", created_at: iso(monthsBefore(13)), last_message_at: iso(new Date(monthsBefore(12).getTime() - DAY)) },
      { id: "m13", created_at: iso(monthsBefore(13)), last_message_at: iso(monthsBefore(13)) },
      { id: "old-but-active", created_at: iso(monthsBefore(36)), last_message_at: iso(new Date(NOW.getTime() - 7 * DAY)) },
    ];
    const messages: Message[] = chats.flatMap((c, i) => [
      { id: i * 10 + 1, chat_id: c.id },
      { id: i * 10 + 2, chat_id: c.id },
    ]);
    const { admin, db } = fakeAdmin(chats, messages);

    expect(await runSupportChatRetention(admin, NOW)).toEqual({ deleted: 2 });
    expect(db.chats.map((c) => c.id).sort()).toEqual(["m11", "m12-minus-day", "old-but-active"]);
    expect([...new Set(db.messages.map((m) => m.chat_id))].sort()).toEqual(["m11", "m12-minus-day", "old-but-active"]);
    expect(db.messages).toHaveLength(6);
  });

  it("deletes at most 500 a run, oldest first, so three runs clear 1,200", async () => {
    const chats: Chat[] = Array.from({ length: 1200 }, (_, i) => ({
      id: `c${i}`,
      created_at: iso(monthsBefore(30)),
      last_message_at: iso(new Date(monthsBefore(13).getTime() - i * 60_000)),
    }));
    const { admin, db } = fakeAdmin(chats, []);

    expect(await runSupportChatRetention(admin, NOW)).toEqual({ deleted: 500 });
    expect(db.chats).toHaveLength(700);
    expect(db.chats.some((c) => c.id === "c1199")).toBe(false);
    expect(db.chats.some((c) => c.id === "c0")).toBe(true);
    expect(await runSupportChatRetention(admin, NOW)).toEqual({ deleted: 500 });
    expect(await runSupportChatRetention(admin, NOW)).toEqual({ deleted: 200 });
    expect(db.chats).toHaveLength(0);
    expect(await runSupportChatRetention(admin, NOW)).toEqual({ deleted: 0 });
    expect(db.inLengths.length).toBeGreaterThan(0);
    expect(Math.max(...db.inLengths)).toBeLessThanOrEqual(IN_CHUNK);
    expect(db.inLengths.reduce((a, b) => a + b, 0)).toBe(1200);
  });

  it("reports how many were deleted before a chunk failed", async () => {
    const chats: Chat[] = Array.from({ length: 300 }, (_, i) => ({
      id: `c${i}`,
      created_at: iso(monthsBefore(30)),
      last_message_at: iso(new Date(monthsBefore(13).getTime() - i * 60_000)),
    }));
    const { admin, db } = fakeAdmin(chats, [], 3);
    expect(await runSupportChatRetention(admin, NOW)).toEqual({
      error: "Could not delete expired website chats: connection reset",
      deleted: 2 * IN_CHUNK,
    });
    expect(db.chats).toHaveLength(300 - 2 * IN_CHUNK);
  });

  it("on 29 February never deletes a chat before it is 12 months old", async () => {
    const leapNow = new Date("2028-02-29T02:00:00.000Z");
    expect(supportChatCutoff(leapNow).toISOString()).toBe("2027-02-28T02:00:00.000Z");
    const { admin, db } = fakeAdmin(
      [
        { id: "mar-1", created_at: "2027-01-01T00:00:00.000Z", last_message_at: "2027-03-01T01:00:00.000Z" },
        { id: "feb-28", created_at: "2027-01-01T00:00:00.000Z", last_message_at: "2027-02-28T01:00:00.000Z" },
      ],
      [],
    );
    expect(await runSupportChatRetention(admin, leapNow)).toEqual({ deleted: 1 });
    expect(db.chats.map((c) => c.id)).toEqual(["mar-1"]);
  });

  it("keeps the time of day and handles a cutoff in the previous year", () => {
    expect(supportChatCutoff(new Date("2027-01-31T23:59:59.999Z")).toISOString()).toBe("2026-01-31T23:59:59.999Z");
    expect(supportChatCutoff(new Date("2026-12-17T02:00:00.000Z")).toISOString()).toBe("2025-12-17T02:00:00.000Z");
  });

  it("returns an error instead of throwing when the delete fails", async () => {
    const { admin, db } = fakeAdmin(
      [{ id: "x", created_at: iso(monthsBefore(20)), last_message_at: iso(monthsBefore(20)) }],
      [],
      1,
    );
    expect(await runSupportChatRetention(admin, NOW)).toEqual({
      error: "Could not delete expired website chats: connection reset",
      deleted: 0,
    });
    expect(db.chats).toHaveLength(1);
  });

  it("returns an error when the client throws", async () => {
    const admin = {
      from: () => {
        throw new Error("boom");
      },
    } as unknown as SupabaseClient;
    expect(await runSupportChatRetention(admin, NOW)).toEqual({ error: "Could not delete expired website chats: boom", deleted: 0 });
  });
});

describe("the retention migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20261217160000_support_chat_retention.sql"),
    "utf8",
  );

  it("passes the guard: it deletes nothing", () => {
    expect(destructiveSql(sql)).toBeNull();
  });

  it("indexes last_message_at and documents the rule on both tables", () => {
    expect(sql).toMatch(/create index if not exists \w+\s+on public\.support_chats \(last_message_at\)/);
    expect(sql).toMatch(/comment on table public\.support_chats is\s+'[^']*12 months after last_message_at/);
    expect(sql).toMatch(/comment on table public\.support_chat_messages is/);
  });
});
