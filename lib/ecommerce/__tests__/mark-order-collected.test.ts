import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const sendShippingEmail = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
const sendEmail = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
vi.mock("@/lib/email", () => ({ sendShippingEmail, sendEmail }));
vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const { markOrderCollected } = await import("../fulfilment");
const { fulfilmentAction } = await import("../fulfilment-action");

const admin = f.fakeAdmin as unknown as SupabaseClient;
const ORDER = "00000000-0000-4000-8000-00000c011001";
const VARIANT = "00000000-0000-4000-8000-00000c01b001";
const STUDIO = { id: "00000000-0000-4000-8000-00000c01a001", name: "Mpillow Studio Tai Seng" };
const SELF_COLLECT = {
  recipient: "Mei Tan",
  line1: "18 Tai Seng Street",
  city: "Singapore",
  postal_code: "539775",
  country: "SG",
  collect_location: STUDIO,
};
const COURIER = { recipient: "Mei Tan", line1: "5 Fernbrook Road", city: "Singapore", postal_code: "534999", country: "SG" };
const TAKEN_AT = "2026-12-17T03:00:00.000Z";
const DELIVERED_AT = "2026-12-16T03:00:00.000Z";

function seed(status: string, opts: { address?: unknown; deductedAt?: string | null; deliveredAt?: string | null } = {}) {
  f.resetDb({
    orders: [
      {
        id: ORDER,
        status,
        shipping_address: opts.address ?? SELF_COLLECT,
        delivered_at: opts.deliveredAt ?? null,
        needs_attention: false,
        inventory_deducted_at: opts.deductedAt === undefined ? TAKEN_AT : opts.deductedAt,
      },
    ],
    order_items: [{ id: "line-1", order_id: ORDER, kind: "goods", variant_id: VARIANT, quantity: 2, customization_snapshot: null }],
    product_variants: [{ id: VARIANT, pillow_product_id: null, item_id: 900, track_inventory: true, stock_quantity: 0, option1: null }],
  });
}
const order = () => f.row("orders", ORDER)!;
const timeline = () => f.rows("order_timeline");
const sales = () => f.rows("inventory_transactions").filter((t) => t.reason === "sale");
const run = () => markOrderCollected(admin, ORDER);

beforeEach(() => {
  sendShippingEmail.mockClear();
  sendEmail.mockClear();
});

describe("which fulfilment button an Order shows", () => {
  it("shows Mark as collected, not Mark as shipped, on a paid Self-collect Order", () => {
    for (const status of ["confirmed", "processing", "shipped", "partially_refunded"]) {
      expect(fulfilmentAction({ status, shipping_address: SELF_COLLECT })).toBe("collect");
    }
  });

  it("shows Mark as shipped, not Mark as collected, on a paid courier Order", () => {
    for (const status of ["confirmed", "processing", "partially_refunded"]) {
      expect(fulfilmentAction({ status, shipping_address: COURIER })).toBe("ship");
    }
  });

  it("shows no collected button on an unpaid, delivered, cancelled, refunded or disputed Order", () => {
    for (const address of [SELF_COLLECT, COURIER]) {
      expect(fulfilmentAction({ status: "pending", shipping_address: address })).toBe("await_payment");
      expect(fulfilmentAction({ status: "payment_failed", shipping_address: address })).toBe("await_payment");
    }
    expect(fulfilmentAction({ status: "partially_refunded", delivered_at: DELIVERED_AT, shipping_address: SELF_COLLECT })).toBeNull();
    for (const status of ["delivered", "cancelled", "refunded", "disputed"]) {
      expect(fulfilmentAction({ status, shipping_address: SELF_COLLECT })).toBeNull();
      expect(fulfilmentAction({ status, shipping_address: COURIER })).not.toBe("collect");
    }
  });
});

describe("markOrderCollected", () => {
  it("delivers a paid Self-collect Order now, writes one order_collected event and sends no email", async () => {
    seed("confirmed");
    const t0 = Date.now();
    const res = await run();

    expect(res.ok).toBe(true);
    expect(order().status).toBe("delivered");
    const deliveredAt = Date.parse(String(order().delivered_at));
    expect(deliveredAt).toBeGreaterThanOrEqual(t0 - 1);
    expect(deliveredAt).toBeLessThanOrEqual(Date.now() + 1);
    expect(timeline()).toEqual([
      expect.objectContaining({
        order_id: ORDER,
        event_type: "order_collected",
        message: "Collected by the customer at Mpillow Studio Tai Seng.",
      }),
    ]);
    expect(order().needs_attention).toBe(false);
    expect(sendShippingEmail).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("collects a partially refunded Self-collect Order", async () => {
    seed("partially_refunded");
    const res = await run();
    expect(res.ok).toBe(true);
    expect(order().status).toBe("delivered");
    expect(timeline()).toHaveLength(1);
  });

  it("keeps confirmed collectable even with an old delivered_at, as after a dropdown move back", () => {
    expect(fulfilmentAction({ status: "confirmed", delivered_at: DELIVERED_AT, shipping_address: SELF_COLLECT })).toBe("collect");
  });

  it("refuses a partially refunded Order that was already delivered, and changes nothing", async () => {
    seed("partially_refunded", { deliveredAt: DELIVERED_AT, deductedAt: null });
    const res = await run();
    expect(res).toMatchObject({ ok: false, status: 409 });
    expect(order()).toMatchObject({ status: "partially_refunded", delivered_at: DELIVERED_AT });
    expect(timeline()).toHaveLength(0);
    expect(sales()).toHaveLength(0);
  });

  it("writes nothing when a partially refunded Order is delivered between the read and the update", async () => {
    seed("partially_refunded", { deductedAt: null });
    const racing = {
      from(table: string) {
        if (table === "orders" && !order().delivered_at && f.db.log.some((l) => l.table === "orders")) {
          order().delivered_at = DELIVERED_AT;
        }
        return f.fakeAdmin.from(table);
      },
    };
    const res = await markOrderCollected(racing as unknown as SupabaseClient, ORDER);
    expect(res).toMatchObject({ ok: false, status: 409 });
    expect(order().delivered_at).toBe(DELIVERED_AT);
    expect(timeline()).toHaveLength(0);
    expect(sales()).toHaveLength(0);
  });

  it("takes the stock when it was not taken at payment", async () => {
    seed("confirmed", { deductedAt: null });
    expect((await run()).ok).toBe(true);
    expect(sales()).toEqual([
      expect.objectContaining({ item_id: 900, quantity_signed: -2, metadata: { order_id: ORDER } }),
    ]);
    expect(order().inventory_deducted_at).toBeTruthy();
  });

  it("takes no stock a second time when it was taken at payment", async () => {
    seed("confirmed");
    expect((await run()).ok).toBe(true);
    expect(sales()).toEqual([]);
    expect(order().inventory_deducted_at).toBe(TAKEN_AT);
  });

  it("flags the Order for attention when the timeline event cannot be written", async () => {
    seed("confirmed");
    f.db.faults.push({ table: "order_timeline", op: "insert", error: { code: "XX000", message: "connection reset" } });
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await run();
    errorLog.mockRestore();

    expect(res.ok).toBe(true);
    expect(order().status).toBe("delivered");
    expect(order().needs_attention).toBe(true);
    expect(timeline()).toEqual([]);
  });

  it("refuses a second tap and writes nothing", async () => {
    seed("confirmed", { deductedAt: null });
    await run();
    const deliveredAt = order().delivered_at;

    const again = await run();
    expect(again).toMatchObject({ ok: false, status: 409 });
    expect(order().delivered_at).toBe(deliveredAt);
    expect(timeline()).toHaveLength(1);
    expect(sales()).toHaveLength(1);
  });

  it("writes nothing when another tap delivered the Order between the read and the update", async () => {
    seed("confirmed", { deductedAt: null });
    const racing = {
      from(table: string) {
        if (table === "orders" && order().status === "confirmed" && f.db.log.some((l) => l.table === "orders")) {
          order().status = "delivered";
        }
        return f.fakeAdmin.from(table);
      },
    };
    const res = await markOrderCollected(racing as unknown as SupabaseClient, ORDER);
    expect(res).toMatchObject({ ok: false, status: 409 });
    expect(timeline()).toHaveLength(0);
    expect(sales()).toHaveLength(0);
  });

  it("refuses a courier Order", async () => {
    seed("confirmed", { address: COURIER });
    const res = await run();
    expect(res).toMatchObject({ ok: false, status: 409 });
    expect(!res.ok && res.error).toMatch(/Mark as shipped/);
    expect(order()).toMatchObject({ status: "confirmed", delivered_at: null });
    expect(timeline()).toHaveLength(0);
  });

  for (const status of ["pending", "payment_failed", "cancelled", "delivered", "refunded", "disputed"]) {
    it(`refuses a Self-collect Order that is ${status}`, async () => {
      seed(status, { deductedAt: null });
      const res = await run();
      expect(res).toMatchObject({ ok: false, status: 409 });
      expect(order()).toMatchObject({ status, delivered_at: null });
      expect(timeline()).toHaveLength(0);
      expect(sales()).toHaveLength(0);
    });
  }

  it("answers 404 for an Order that does not exist", async () => {
    f.resetDb({ orders: [] });
    expect(await run()).toMatchObject({ ok: false, status: 404 });
  });
});
