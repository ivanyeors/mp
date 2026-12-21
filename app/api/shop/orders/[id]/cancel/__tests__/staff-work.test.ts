import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  failAudit: false,
  timeline: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async () => null,
  getAdminContext: async () => ({ userId: "auth-solo", email: "solo@mpillow.test", memberId: "m-solo" }),
}));
vi.mock("@/lib/stripe/refunds", () => ({ refundPayment: vi.fn() }));
vi.mock("@/lib/stripe/client", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: h.timeline }));
vi.mock("@/lib/ecommerce/discounts", () => ({ decrementCouponUsage: vi.fn(async () => {}) }));
vi.mock("@/lib/ecommerce/customers", () => ({ updateCustomerStats: vi.fn(async () => {}) }));
vi.mock("@/lib/shipping/schedule-labels", () => ({ scheduleLabelCancel: vi.fn() }));
vi.mock("@/lib/staff-orders/points", () => ({ releaseCancelledOrderPoints: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  type Q = ReturnType<ReturnType<typeof fakeSupabaseAdmin>["from"]>;
  const reopenResultsOfUnpaidOrder = (orderId: unknown) => {
    for (const r of h.db.mp_config_responses ?? []) {
      if (r.order_id === orderId && r.status === "awaiting_payment") Object.assign(r, { status: "held", order_id: null, final_amount: null });
    }
  };
  const withReopenTrigger = (q: Q) => {
    let cancelling = false;
    const update = q.update;
    const maybeSingle = q.maybeSingle;
    return Object.assign(q, {
      update: (patch: Record<string, unknown>) => ((cancelling = patch.status === "cancelled"), update(patch)),
      maybeSingle: async () => {
        const res = await maybeSingle();
        if (cancelling && res.data && res.data.paid_at == null) reopenResultsOfUnpaidOrder(res.data.id);
        return res;
      },
    });
  };
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          const q = client.from(table);
          if (table === "orders") return withReopenTrigger(q);
          if (table !== "admin_audit_log" || !h.failAudit) return q;
          return { ...q, insert: () => Promise.resolve({ data: null, error: { message: "insert refused" } }) };
        },
      };
    },
  };
});

const cancel = (await import("@/app/api/shop/orders/[id]/cancel/route")).POST;

const SOLO = "11111111-1111-4111-8111-111111111111";
const BUILD = "a1a1a1a1-0000-4000-8000-000000000001";
const PARTNER = "a1a1a1a1-0000-4000-8000-000000000002";
const OTHER = "a1a1a1a1-0000-4000-8000-000000000003";

const ctx = { params: Promise.resolve({ id: "o1" }) };
const post = () => cancel(new Request("https://x.test/api/shop/orders/o1/cancel", { method: "POST" }), ctx);
const work = () => h.db.admin_audit_log ?? [];
const result = (id: string) => h.db.mp_config_responses!.find((r) => r.id === id)!;

beforeEach(() => {
  vi.clearAllMocks();
  h.failAudit = false;
  h.db = {
    mp_staff: [{ id: SOLO, name: "Solo", admin_user_id: "m-solo", archived_at: null }],
    orders: [
      {
        id: "o1",
        order_number: "MP-1",
        status: "pending",
        paid_at: null,
        payment_method: null,
        payment_reference: null,
        stripe_session_id: null,
        currency: "SGD",
        total: 888,
        amount_captured: 0,
        amount_refunded: 0,
      },
    ],
    mp_config_responses: [
      { id: BUILD, status: "awaiting_payment", order_id: "o1", final_amount: 444 },
      { id: PARTNER, status: "awaiting_payment", order_id: "o1", final_amount: 444 },
      { id: OTHER, status: "captured", order_id: "o2", final_amount: 300 },
    ],
    admin_audit_log: [],
  };
});

describe("cancelling an unpaid in-store Order records the Results it dropped", () => {
  it("writes result.dropped_by_order_cancel for each Result the cancel sent back to Dropped", async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(h.db.orders[0]).toMatchObject({ status: "cancelled" });
    expect(result(BUILD)).toMatchObject({ status: "held", order_id: null });
    expect(result(PARTNER)).toMatchObject({ status: "held", order_id: null });
    expect(work().map((r) => r.entity_id).sort()).toEqual([BUILD, PARTNER].sort());
    for (const row of work()) {
      expect(row).toMatchObject({
        action: "result.dropped_by_order_cancel",
        entity_type: "mp_config_response",
        actor_id: "auth-solo",
        actor_email: "solo@mpillow.test",
        actor_profile_id: SOLO,
        before: { status: "awaiting_payment", order_id: "o1" },
        after: { status: "held", order_id: null, order_number: "MP-1" },
      });
    }
  });

  it("a cancel that does not happen records nothing", async () => {
    Object.assign(h.db.orders[0]!, { status: "cancelled" });
    expect((await post()).status).toBe(400);
    expect(work()).toEqual([]);
  });

  it("a failing audit insert does not change the response or what the cancel did", async () => {
    h.failAudit = true;
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, refunded: false, row: { id: "o1", status: "cancelled" } });
    expect(result(BUILD)).toMatchObject({ status: "held", order_id: null });
    expect(h.timeline).toHaveBeenCalledWith("o1", "cancelled", "Staff cancelled unpaid order — no money moved", {});
    expect(work()).toEqual([]);
  });
});
