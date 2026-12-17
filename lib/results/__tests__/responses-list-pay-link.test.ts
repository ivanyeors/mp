import { describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, writes: [] as string[] }));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const ins: Array<[string, unknown[]]> = [];
      const rows = () => (h.tables[table] ?? []).filter((r) => ins.every(([k, vs]) => vs.includes(r[k])));
      const q = {
        select: () => q,
        order: () => q,
        range: () => q,
        in: (k: string, vs: unknown[]) => (ins.push([k, vs]), q),
        update: () => (h.writes.push(table), q),
        insert: () => (h.writes.push(table), q),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: rows(), error: null, count: rows().length }),
      };
      return q;
    },
  }),
}));
vi.mock("@/lib/locations", () => ({ getLocations: vi.fn().mockResolvedValue([]) }));

const { listMpConfigResponses } = await import("@/lib/results/admin/responses-list");
const { bucketFor, resultStage } = await import("@/lib/results/result-stage");

const order = (id: string) => ({
  id,
  order_number: `MP-${id}`,
  status: "pending",
  total: 396,
  currency: "SGD",
  paid_at: null,
  shipped_at: null,
  delivered_at: null,
  tracking_number: null,
  needs_attention: false,
});

const result = (id: string, orderId: string) => ({
  id,
  status: "awaiting_payment",
  source: "manual",
  order_id: orderId,
  payment_intent_id: null,
  authorized_amount: null,
  created_at: "2026-12-17T06:00:00Z",
  updated_at: "2026-12-17T06:00:00Z",
});

describe("listMpConfigResponses tells Pay from Pay in-store", () => {
  it("returns when the Order's Payment link was sent, and only reads", async () => {
    h.tables = {
      mp_config_responses: [result("r-pay", "o-pay"), result("r-store", "o-store")],
      orders: [order("o-pay"), order("o-store")],
      order_payment_links: [
        { order_id: "o-pay", last_sent_at: "2026-12-17T06:01:00Z" },
        { order_id: "o-store", last_sent_at: null },
      ],
    };
    const res = await listMpConfigResponses();
    expect(res.status).toBe(200);
    if (res.status !== 200) return;
    const byId = new Map(res.body.rows.map((r) => [r.id, r]));
    expect(byId.get("r-pay")?.order?.payment_link_sent_at).toBe("2026-12-17T06:01:00Z");
    expect(byId.get("r-store")?.order?.payment_link_sent_at).toBeNull();
    expect(h.writes).toEqual([]);

    const tab = (id: string) => {
      const r = byId.get(id)!;
      const input = { ...(r as unknown as Parameters<typeof resultStage>[0]), order: r.order };
      return bucketFor({ ...resultStage(input), status: r.status as string, order: r.order });
    };
    expect(tab("r-pay")).toBe("waiting");
    expect(tab("r-store")).toBe("to_do");
  });
});
