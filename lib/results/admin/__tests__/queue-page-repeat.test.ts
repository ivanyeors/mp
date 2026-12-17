import { describe, expect, it, vi } from "vitest";

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const result = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  status: "declined",
  source: "online_purchase",
  payment_intent_id: null,
  order_id: null,
  paired_build_id: null,
  created_at: ago(1),
  ...extra,
});
const TO_DO_NEW = result("to-do-new", { status: "held", payment_intent_id: "pi_1" });
const TO_DO_OLD = result("to-do-old", { status: "held", payment_intent_id: "pi_2", created_at: ago(6) });
const PAGES: Record<string, unknown[]> = {
  "0": [result("dropped-a"), TO_DO_NEW],
  "2": [TO_DO_NEW, result("dropped-b")],
  "4": [TO_DO_OLD],
};

vi.mock("@/lib/results/admin/responses-list", () => ({
  listMpConfigResponses: async ({ offset }: { offset: string }) => ({
    status: 200,
    body: { ok: true, rows: PAGES[offset] ?? [], locations: [], count: 5, limit: 2, offset: Number(offset) },
  }),
}));

const { listQueuePage } = await import("@/lib/results/admin/queue-page");
const { countQueue } = await import("@/lib/results/queue-counts");

describe("paging the Results list while a Result is written between reads", () => {
  it("lists a row the next page repeats once, and keeps paging until the old To do row is listed", async () => {
    const list = await listQueuePage({ to_do: 2, waiting: 0, done: 0, dropped: 2, archived: 0 }, 2);
    if (list.status !== 200) throw new Error(String(list.status));
    const ids = list.body.rows.map((r) => r.id);
    expect(ids).toEqual(["dropped-a", "to-do-new", "dropped-b", "to-do-old"]);
    expect(countQueue(list.body.rows as never).to_do).toBe(2);
  });
});
