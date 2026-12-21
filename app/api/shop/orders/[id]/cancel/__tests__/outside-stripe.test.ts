import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  refundPayment: vi.fn(),
  timeline: vi.fn(),
  couponBack: vi.fn(async () => {}),
  stats: vi.fn(async () => {}),
  labelCancel: vi.fn(),
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => null }));
vi.mock("@/lib/stripe/refunds", () => ({ refundPayment: h.refundPayment }));
vi.mock("@/lib/stripe/client", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: h.timeline }));
vi.mock("@/lib/ecommerce/discounts", () => ({ decrementCouponUsage: h.couponBack }));
vi.mock("@/lib/ecommerce/customers", () => ({ updateCustomerStats: h.stats }));
vi.mock("@/lib/shipping/schedule-labels", () => ({ scheduleLabelCancel: h.labelCancel }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const cancel = (await import("@/app/api/shop/orders/[id]/cancel/route")).POST;

const ctx = { params: Promise.resolve({ id: "o1" }) };
const post = () => new Request("https://x.test/api/shop/orders/o1/cancel", { method: "POST" });
const order = () => h.db.orders[0];

beforeEach(() => {
  vi.clearAllMocks();
  h.db = {
    orders: [
      {
        id: "o1",
        order_number: "MP-1",
        status: "delivered",
        paid_at: "2026-11-23T04:00:00.000Z",
        payment_method: "cash",
        payment_reference: null,
        stripe_session_id: null,
        currency: "SGD",
        total: 108,
        amount_captured: 108,
        amount_refunded: 0,
        shipped_at: null,
        delivered_at: "2026-11-23T04:00:00.000Z",
        refund_request_status: null,
      },
    ],
    order_items: [],
  };
});

describe("an order paid outside Stripe", () => {
  it("is not cancelled as if nobody had paid for it", async () => {
    const res = await cancel(post(), ctx);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("Record refund");
    expect(order().status).toBe("delivered");
    expect(h.refundPayment).not.toHaveBeenCalled();
    expect(h.timeline).not.toHaveBeenCalled();
  });
});

describe("a free order", () => {
  beforeEach(() => {
    Object.assign(order(), {
      status: "confirmed",
      payment_method: "free",
      total: 0,
      amount_captured: 0,
      delivered_at: null,
      coupon_id: "co-1",
      customer_id: "cu-1",
    });
  });

  it("is cancelled with no money moved, its coupon use, customer stats and label undone as a refund would", async () => {
    const res = await cancel(post(), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, refunded: false });
    expect(order()).toMatchObject({ status: "cancelled", paid_at: "2026-11-23T04:00:00.000Z" });
    expect(order().cancelled_at).toEqual(expect.any(String));
    expect(h.refundPayment).not.toHaveBeenCalled();
    expect(h.couponBack).toHaveBeenCalledWith("co-1");
    expect(h.stats).toHaveBeenCalledWith("cu-1");
    expect(h.labelCancel).toHaveBeenCalledWith(expect.anything(), "o1");
    expect(h.timeline).toHaveBeenCalledWith(
      "o1",
      "cancelled",
      "Staff cancelled a free order — no money moved. Its stock was taken out when it was confirmed: restock what comes back.",
      {},
    );
  });

  it("is not cancelled twice", async () => {
    await cancel(post(), ctx);
    const again = await cancel(post(), ctx);
    expect(again.status).toBe(400);
    expect(h.timeline).toHaveBeenCalledTimes(1);
    expect(h.couponBack).toHaveBeenCalledTimes(1);
  });
});
