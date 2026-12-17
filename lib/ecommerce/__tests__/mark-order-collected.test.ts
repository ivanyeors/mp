import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const deductStockWhenSold = vi.fn<(...args: unknown[]) => Promise<null>>(async () => null);
const sendShippingEmail = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
const sendEmail = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
vi.mock("@/lib/ecommerce/order-stock", () => ({ deductStockWhenSold }));
vi.mock("@/lib/email", () => ({ sendShippingEmail, sendEmail }));

const { markOrderCollected } = await import("../fulfilment");
const { fulfilmentAction } = await import("../fulfilment-action");

const ORDER = "00000000-0000-4000-8000-00000c011001";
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

const seed = (status: string, shipping_address: unknown = SELF_COLLECT): FakeDb => ({
  orders: [{ id: ORDER, status, shipping_address, delivered_at: null }],
  order_items: [{ id: "line-1", order_id: ORDER, customization_snapshot: null }],
  order_timeline: [],
});
const run = (db: FakeDb) => markOrderCollected(fakeSupabaseAdmin(db) as unknown as SupabaseClient, ORDER);

beforeEach(() => {
  deductStockWhenSold.mockClear();
  sendShippingEmail.mockClear();
  sendEmail.mockClear();
});

describe("which fulfilment button an Order shows", () => {
  it("shows Mark as collected, not Mark as shipped, on a paid Self-collect Order", () => {
    for (const status of ["confirmed", "processing", "shipped"]) {
      expect(fulfilmentAction({ status, shipping_address: SELF_COLLECT })).toBe("collect");
    }
  });

  it("shows Mark as shipped, not Mark as collected, on a paid courier Order", () => {
    expect(fulfilmentAction({ status: "confirmed", shipping_address: COURIER })).toBe("ship");
    expect(fulfilmentAction({ status: "processing", shipping_address: COURIER })).toBe("ship");
  });

  it("shows no collected button on an unpaid, delivered or cancelled Order", () => {
    for (const address of [SELF_COLLECT, COURIER]) {
      expect(fulfilmentAction({ status: "pending", shipping_address: address })).toBe("await_payment");
      expect(fulfilmentAction({ status: "payment_failed", shipping_address: address })).toBe("await_payment");
    }
    expect(fulfilmentAction({ status: "delivered", shipping_address: SELF_COLLECT })).toBeNull();
    expect(fulfilmentAction({ status: "cancelled", shipping_address: SELF_COLLECT })).toBeNull();
    expect(fulfilmentAction({ status: "delivered", shipping_address: COURIER })).not.toBe("collect");
    expect(fulfilmentAction({ status: "cancelled", shipping_address: COURIER })).not.toBe("collect");
  });
});

describe("markOrderCollected", () => {
  it("delivers a paid Self-collect Order now, takes its stock, writes one order_collected event and sends no email", async () => {
    const db = seed("confirmed");
    const t0 = Date.now();
    const res = await run(db);

    expect(res.ok).toBe(true);
    expect(db.orders[0].status).toBe("delivered");
    const deliveredAt = Date.parse(String(db.orders[0].delivered_at));
    expect(deliveredAt).toBeGreaterThanOrEqual(t0 - 1);
    expect(deliveredAt).toBeLessThanOrEqual(Date.now() + 1);
    expect(db.order_timeline).toHaveLength(1);
    expect(db.order_timeline[0]).toMatchObject({
      order_id: ORDER,
      event_type: "order_collected",
      message: "Collected by the customer at Mpillow Studio Tai Seng.",
    });
    expect(deductStockWhenSold).toHaveBeenCalledWith(expect.anything(), ORDER, "confirmed", "delivered");
    expect(sendShippingEmail).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("refuses a second tap and writes nothing", async () => {
    const db = seed("confirmed");
    await run(db);
    const deliveredAt = db.orders[0].delivered_at;
    deductStockWhenSold.mockClear();

    const again = await run(db);
    expect(again).toMatchObject({ ok: false, status: 409 });
    expect(db.orders[0].delivered_at).toBe(deliveredAt);
    expect(db.order_timeline).toHaveLength(1);
    expect(deductStockWhenSold).not.toHaveBeenCalled();
  });

  it("writes nothing when another tap delivered the Order between the read and the update", async () => {
    const db = seed("confirmed");
    const admin = fakeSupabaseAdmin(db);
    const racing = {
      from(table: string) {
        const q = admin.from(table);
        if (table !== "orders") return q;
        const update = q.update;
        q.update = (patch: Record<string, unknown>) => {
          db.orders[0].status = "delivered";
          return update(patch);
        };
        return q;
      },
    };
    const res = await markOrderCollected(racing as unknown as SupabaseClient, ORDER);
    expect(res).toMatchObject({ ok: false, status: 409 });
    expect(db.order_timeline).toHaveLength(0);
    expect(deductStockWhenSold).not.toHaveBeenCalled();
  });

  it("refuses a courier Order", async () => {
    const db = seed("confirmed", COURIER);
    const res = await run(db);
    expect(res).toMatchObject({ ok: false, status: 409 });
    expect(!res.ok && res.error).toMatch(/Mark as shipped/);
    expect(db.orders[0]).toMatchObject({ status: "confirmed", delivered_at: null });
    expect(db.order_timeline).toHaveLength(0);
  });

  for (const status of ["pending", "payment_failed", "cancelled", "delivered"]) {
    it(`refuses a Self-collect Order that is ${status}`, async () => {
      const db = seed(status);
      const res = await run(db);
      expect(res).toMatchObject({ ok: false, status: 409 });
      expect(db.orders[0]).toMatchObject({ status, delivered_at: null });
      expect(db.order_timeline).toHaveLength(0);
      expect(deductStockWhenSold).not.toHaveBeenCalled();
    });
  }

  it("answers 404 for an Order that does not exist", async () => {
    const res = await run({ orders: [], order_timeline: [] });
    expect(res).toMatchObject({ ok: false, status: 404 });
  });
});
