import { describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, failing: null as string | null, writes: [] as string[], reads: [] as string[] }));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      h.reads.push(table);
      const ins: Array<[string, unknown[]]> = [];
      let columns: string[] = [];
      const rows = () =>
        (h.tables[table] ?? [])
          .filter((r) => ins.every(([k, vs]) => vs.includes(r[k])))
          .map((r) => Object.fromEntries(columns.filter((c) => c in r).map((c) => [c, r[c]])));
      const q = {
        select: (cols: string) => ((columns = cols.split(",").map((c) => c.trim())), q),
        order: () => q,
        range: () => q,
        in: (k: string, vs: unknown[]) => (ins.push([k, vs]), q),
        update: () => (h.writes.push(table), q),
        insert: () => (h.writes.push(table), q),
        then: (resolve: (v: unknown) => unknown) =>
          resolve(
            h.failing === table
              ? { data: null, error: { message: `${table} read failed` }, count: null }
              : { data: rows(), error: null, count: rows().length },
          ),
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
  assigned_at: "2026-12-17T06:00:00Z",
});

const tables = () => ({
  mp_config_responses: [result("r-pay", "o-pay"), result("r-store", "o-store"), result("r-late", "o-late")],
  orders: [order("o-pay"), order("o-store"), order("o-late")],
  order_payment_links: [
    { order_id: "o-pay", last_sent_at: "2026-12-17T06:01:00Z", expires_at: "2099-01-01T00:00:00Z" },
    { order_id: "o-store", last_sent_at: null, expires_at: "2099-01-01T00:00:00Z" },
    { order_id: "o-late", last_sent_at: "2026-12-01T06:01:00Z", expires_at: "2026-12-08T06:01:00Z" },
  ],
});

describe("listMpConfigResponses tells Pay from Pay in-store", () => {
  it("returns when the link was sent and when it expires, and the Result's assigned_at", async () => {
    h.failing = null;
    h.reads = [];
    h.tables = tables();
    const res = await listMpConfigResponses();
    expect(h.reads.filter((t) => t === "order_payment_links")).toHaveLength(1);
    expect(res.status).toBe(200);
    if (res.status !== 200) return;
    const late = res.body.rows.find((r) => r.id === "r-late")!;
    expect(late.order?.payment_link_expires_at).toBe("2026-12-08T06:01:00Z");
    expect(late.assigned_at).toBe("2026-12-17T06:00:00Z");
    const pay = res.body.rows.find((r) => r.id === "r-pay")!;
    expect(pay.reminders?.via).toBe("payment_link_reminder");
    expect(late.reminders).toBeNull();
  });

  it("fails the list when the Payment link read fails, rather than moving every Pay Result to To do", async () => {
    h.tables = tables();
    h.failing = "order_payment_links";
    const res = await listMpConfigResponses();
    h.failing = null;
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "order_payment_links read failed" });
  });

  it("fails the list when the linked Orders read fails, rather than reading every unpaid Result as To do", async () => {
    h.tables = tables();
    h.failing = "orders";
    const res = await listMpConfigResponses();
    h.failing = null;
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "orders read failed" });
  });

  it("returns when the Order's Payment link was sent, and only reads", async () => {
    h.failing = null;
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

  it("marks a Result whose Order carries a Payment link, so a paid Staff-device Result still reads In store", async () => {
    h.failing = null;
    h.tables = {
      mp_config_responses: [
        { ...result("r-instore", "o-instore"), status: "captured", source: "online_purchase" },
        { ...result("r-online", "o-online"), status: "captured", source: "online_purchase", payment_intent_id: "pi_1" },
      ],
      orders: [{ ...order("o-instore"), status: "delivered", paid_at: "2026-12-17T07:00:00Z" }, { ...order("o-online"), status: "confirmed", paid_at: "2026-12-17T07:00:00Z" }],
      order_payment_links: [{ order_id: "o-instore", last_sent_at: "2026-12-17T06:01:00Z", expires_at: "2099-01-01T00:00:00Z" }],
    };
    const { rowChannel } = await import("@/lib/results/queue-row");
    const res = await listMpConfigResponses();
    expect(res.status).toBe(200);
    if (res.status !== 200) return;
    const byId = new Map(res.body.rows.map((r) => [r.id, r]));
    expect(byId.get("r-instore")?.has_payment_link).toBe(true);
    expect(byId.get("r-online")?.has_payment_link).toBe(false);
    expect(rowChannel(byId.get("r-instore") as never)).toBe("In store");
    expect(rowChannel(byId.get("r-online") as never)).toBe("Online");
  });
});
