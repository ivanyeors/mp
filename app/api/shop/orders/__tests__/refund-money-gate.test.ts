import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const ORDER = "0e0e0e0e-0000-4000-8000-0000000012a1";
const LINE = "0e0e0e0e-1000-4000-8000-0000000012a1";
const REQUEST = "0e0e0e0e-2000-4000-8000-0000000012a1";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  refundPayment: vi.fn(async () => ({ id: "re_1", amount: 12000, status: "succeeded" })),
  record: vi.fn(async () => ({ ok: true as const, amount: 30, fullyRefunded: false })),
  timeline: vi.fn(async () => undefined),
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn(async () => undefined) }));
vi.mock("@/lib/stripe/refunds", () => ({
  refundPayment: h.refundPayment,
  intentRefundableBalances: async () => [{ paymentIntentId: "pi_1", refundableCents: 12000 }],
}));
vi.mock("@/lib/stripe/client", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: h.timeline }));
vi.mock("@/lib/ecommerce/discounts", () => ({ decrementCouponUsage: vi.fn(async () => undefined) }));
vi.mock("@/lib/ecommerce/customers", () => ({ updateCustomerStats: vi.fn(async () => undefined) }));
vi.mock("@/lib/ecommerce/outside-refund", async (orig) => ({
  ...(await orig<typeof import("@/lib/ecommerce/outside-refund")>()),
  recordOutsideRefund: h.record,
}));
vi.mock("@/lib/shipping/schedule-labels", () => ({ scheduleLabelCancel: vi.fn() }));
vi.mock("@/lib/staff-orders/points", () => ({ releaseCancelledOrderPoints: vi.fn(async () => undefined) }));
vi.mock("@/lib/commissions/ledger", () => ({ voidCommissionsForItems: vi.fn(async () => undefined) }));
vi.mock("@/lib/results/staff-work-record", () => ({
  currentStaff: async () => null,
  recordResultWork: vi.fn(async () => undefined),
  resultIdsOfOrder: async () => [],
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        ...client,
        from: (table: string) => {
          const q = client.from(table);
          if (table !== "orders") return q;
          const single = q.single;
          return Object.assign(q, {
            single: async () => {
              const r = await single();
              const row = r.data as { id: string } | null;
              return row ? { ...r, data: { ...row, items: (h.db.order_items ?? []).filter((i) => i.order_id === row.id) } } : r;
            },
          });
        },
      };
    },
  };
});

const refund = (await import("@/app/api/shop/orders/[id]/refund/route")).POST;
const refundRequest = (await import("@/app/api/shop/orders/[id]/refund-request/route")).POST;
const cancel = (await import("@/app/api/shop/orders/[id]/cancel/route")).POST;
const recordRefund = (await import("@/app/api/shop/orders/[id]/record-refund/route")).POST;

const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({ id, email: `${id}@x.test`, role_id: roleId, is_active: true, auth_user_id: `auth-${id}` });
const role = (id: string, permissions: string[]) => ({ id, key: id, name: id, is_system: false, grants_all: false, permissions });
const ctx = { params: Promise.resolve({ id: ORDER }) };
const post = (path: string, body?: unknown) =>
  new Request(`https://x.test/api/shop/orders/${ORDER}/${path}`, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

const RESULT_SNAPSHOT = { result_id: "res-1", product_type: "pillow", build_lines: [{ item_id: 1, quantity: 1, role: "cover" }] };
const PAID = {
  id: ORDER,
  order_number: "MP-12A1",
  status: "delivered",
  payment_method: "stripe",
  payment_reference: "pi_1",
  paid_at: "2026-12-01T03:00:00.000Z",
  stripe_session_id: null,
  currency: "SGD",
  subtotal: 120,
  shipping_amount: 0,
  total: 120,
  amount_captured: 120,
  amount_refunded: 0,
  shipped_at: "2026-12-02T03:00:00.000Z",
  delivered_at: "2026-12-03T03:00:00.000Z",
  refund_request_status: null as string | null,
  coupon_id: null,
  customer_id: null,
  partner_id: null,
};
const UNPAID = { ...PAID, status: "pending", payment_reference: null, paid_at: null, amount_captured: 0, shipped_at: null, delivered_at: null };
const FREE = { ...PAID, status: "confirmed", payment_method: "free", payment_reference: null, total: 0, amount_captured: 0, shipped_at: null, delivered_at: null };

const seed = (order: Record<string, unknown>, snapshot: unknown = null) => {
  h.db = {
    admin_roles: [
      role("r-view", ["orders"]),
      role("r-edit", ["orders", "orders-edit"]),
      role("r-refund", ["orders", "orders-edit", "orders-refund"]),
    ],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit"), member("refunder", "r-refund")],
    orders: [{ ...order }],
    order_items: [
      { id: LINE, order_id: ORDER, product_title: "Silk cover", quantity: 1, kind: "goods", total_price: 120, customization_snapshot: snapshot },
    ],
    order_payments: [{ id: "pay-1", order_id: ORDER, type: "charge", stripe_object_id: "pi_1" }],
  };
};
const order = () => h.db.orders[0]!;

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  vi.clearAllMocks();
  seed(PAID);
});

describe("Refund on an Order needs orders-refund", () => {
  const full = () => refund(post("refund", { request_id: REQUEST, mode: "full", reason: "charged_in_error" }), ctx);

  it("answers 403 to Orders Edit without Refund money, and Stripe is not asked", async () => {
    signIn("editor");
    expect((await full()).status).toBe(403);
    expect(h.refundPayment).not.toHaveBeenCalled();
    expect(order().status).toBe("delivered");
  });

  it("refunds for Refund money", async () => {
    signIn("refunder");
    const res = await full();
    expect(res.status).toBe(200);
    expect(h.refundPayment).toHaveBeenCalledTimes(1);
  });
});

describe("a customer's refund request: Approve needs orders-refund, Reject needs orders-edit", () => {
  beforeEach(() => seed({ ...PAID, refund_request_status: "requested" }, RESULT_SNAPSHOT));
  const decide = (action: "approve" | "reject") =>
    refundRequest(post("refund-request", { action, in_person_return_acknowledged: true }), ctx);

  it("answers 403 to Orders Edit approving it, and nothing changes", async () => {
    signIn("editor");
    const before = JSON.stringify(h.db.orders);
    expect((await decide("approve")).status).toBe(403);
    expect(h.refundPayment).not.toHaveBeenCalled();
    expect(h.timeline).not.toHaveBeenCalled();
    expect(JSON.stringify(h.db.orders)).toBe(before);
  });

  it("lets Orders Edit reject it, with no money moved", async () => {
    signIn("editor");
    const res = await decide("reject");
    expect(res.status).toBe(200);
    expect(order().refund_request_status).toBe("rejected");
    expect(h.refundPayment).not.toHaveBeenCalled();
  });

  it("answers 403 to Orders without Edit rejecting it", async () => {
    signIn("viewer");
    expect((await decide("reject")).status).toBe(403);
    expect(order().refund_request_status).toBe("requested");
  });

  it("lets Refund money approve it", async () => {
    signIn("refunder");
    const res = await decide("approve");
    expect(res.status).toBe(200);
    expect(h.refundPayment).toHaveBeenCalledTimes(1);
    expect(order().refund_request_status).toBe("approved");
  });
});

describe("Cancel order: a paid one needs orders-refund, an unpaid or free one orders-edit", () => {
  const cancelIt = () => cancel(post("cancel"), ctx);

  it("answers 403 to Orders Edit cancelling a paid order, and it stays paid", async () => {
    signIn("editor");
    expect((await cancelIt()).status).toBe(403);
    expect(h.refundPayment).not.toHaveBeenCalled();
    expect(h.timeline).not.toHaveBeenCalled();
    expect(order().status).toBe("delivered");
  });

  it("cancels and refunds a paid order for Refund money", async () => {
    signIn("refunder");
    const res = await cancelIt();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, refunded: true });
    expect(h.refundPayment).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an unpaid", UNPAID],
    ["a free", FREE],
  ])("lets Orders Edit cancel %s order, with no money moved", async (_what, row) => {
    seed(row);
    signIn("editor");
    const res = await cancelIt();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, refunded: false });
    expect(order().status).toBe("cancelled");
    expect(h.refundPayment).not.toHaveBeenCalled();
  });

  it("answers 403 to Orders without Edit cancelling an unpaid order", async () => {
    seed(UNPAID);
    signIn("viewer");
    expect((await cancelIt()).status).toBe(403);
    expect(order().status).toBe("pending");
  });
});

describe("Record refund (money sent back outside Stripe) needs orders-refund", () => {
  const recordIt = () => recordRefund(post("record-refund", { amount: 30, note: "PayNow sent back" }), ctx);

  it("answers 403 to Orders Edit, and records nothing", async () => {
    signIn("editor");
    expect((await recordIt()).status).toBe(403);
    expect(h.record).not.toHaveBeenCalled();
  });

  it("records it for Refund money", async () => {
    signIn("refunder");
    expect((await recordIt()).status).toBe(200);
    expect(h.record).toHaveBeenCalledTimes(1);
  });
});
