import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

vi.mock("@/lib/ecommerce/order-stock", () => ({ deductStockWhenSold: vi.fn(async () => {}) }));
vi.mock("@/lib/email", () => ({ sendShippingEmail: vi.fn(async () => {}) }));

const { markOrderShipped } = await import("../fulfilment");

const ORDER = "00000000-0000-4000-8000-0000005e0001";
const RESULT = "00000000-0000-4000-8000-0000005e9001";

const seed = (status: string): FakeDb => ({
  orders: [{ id: ORDER, status, shipped_at: null }],
  order_items: [
    {
      id: "line-1",
      order_id: ORDER,
      customization_snapshot: { result_id: RESULT, product_type: "pillow", build_lines: [] },
    },
  ],
  mp_config_responses: [{ id: RESULT, order_id: ORDER, status: "awaiting_payment" }],
  order_timeline: [],
});

describe("Mark as shipped on an Order paid through a Result", () => {
  for (const status of ["pending", "payment_failed"]) {
    it(`is refused while the Order is ${status}, and nothing changes`, async () => {
      const db = seed(status);
      const res = await markOrderShipped(fakeSupabaseAdmin(db) as unknown as SupabaseClient, ORDER, {
        trackingNumber: "POS1",
      });
      expect(res).toMatchObject({ ok: false, status: 409 });
      expect(!res.ok && res.error).toMatch(/paid by its Payment link or Mark as paid/);
      expect(db.orders[0]).toMatchObject({ status, shipped_at: null });
      expect(db.order_timeline).toHaveLength(0);
    });
  }

  it("ships once the Order is paid", async () => {
    const db = seed("confirmed");
    const res = await markOrderShipped(fakeSupabaseAdmin(db) as unknown as SupabaseClient, ORDER, {
      trackingNumber: "POS1",
    });
    expect(res.ok).toBe(true);
    expect(db.orders[0].status).toBe("shipped");
  });
});
