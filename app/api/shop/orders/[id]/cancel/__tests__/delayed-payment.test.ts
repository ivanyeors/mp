import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Session = { id: string; status: string; payment_status?: string; payment_intent?: { id: string; status: string } };

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  sessions: new Map<string, Session>(),
  release: vi.fn(async () => undefined),
  onExpire: null as null | (() => void),
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => null }));
vi.mock("@/lib/stripe/refunds", () => ({ refundPayment: vi.fn() }));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/staff-orders/points", () => ({ releaseCancelledOrderPoints: h.release }));
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        retrieve: async (id: string, params?: { expand?: string[] }) => {
          if (id === "cs_gone") throw Object.assign(new Error(`No such checkout.session: ${id}`), { code: "resource_missing" });
          const s = h.sessions.get(id) ?? { id, status: "expired" };
          const expanded = params?.expand?.includes("payment_intent");
          return typeof s.payment_intent === "object" && !expanded ? { ...s, payment_intent: s.payment_intent.id } : s;
        },
        expire: async (id: string) => {
          h.sessions.get(id)!.status = "expired";
          h.onExpire?.();
        },
      },
    },
  }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const cancel = (await import("@/app/api/shop/orders/[id]/cancel/route")).POST;
const ctx = { params: Promise.resolve({ id: "o1" }) };
const post = () => cancel(new Request("https://x.test/api/shop/orders/o1/cancel", { method: "POST" }), ctx);
const order = () => h.db.orders[0];

beforeEach(() => {
  h.sessions = new Map([
    [
      "cs_1",
      { id: "cs_1", status: "complete", payment_status: "unpaid", payment_intent: { id: "pi_1", status: "requires_payment_method" } },
    ],
  ]);
  h.release.mockClear();
  h.onExpire = null;
  h.db = {
    orders: [
      {
        id: "o1",
        order_number: "MP-1",
        status: "payment_failed",
        paid_at: null,
        payment_method: "stripe",
        payment_reference: null,
        stripe_session_id: "cs_1",
        currency: "SGD",
        total: 386,
        amount_captured: 0,
        amount_refunded: 0,
      },
    ],
  };
});

describe("cancelling an unpaid Order whose Checkout is complete", () => {
  it("cancels, and returns the points, when the delayed payment failed", async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(order().status).toBe("cancelled");
    expect(h.release).toHaveBeenCalledTimes(1);
  });

  it("refuses while a later delayed payment is processing on an Order an earlier one left failed", async () => {
    h.sessions.set("cs_1", { id: "cs_1", status: "complete", payment_status: "unpaid", payment_intent: { id: "pi_1", status: "processing" } });
    const res = await post();
    expect(res.status).toBe(409);
    expect(order().status).toBe("payment_failed");
    expect(h.release).not.toHaveBeenCalled();
  });

  it("refuses while that payment is still processing", async () => {
    h.sessions.set("cs_1", { id: "cs_1", status: "complete", payment_status: "unpaid", payment_intent: { id: "pi_1", status: "processing" } });
    order().status = "pending";
    const res = await post();
    expect(res.status).toBe(409);
    expect(order().status).toBe("pending");
    expect(h.release).not.toHaveBeenCalled();
  });

  it("cancels when its Checkout is one this Stripe key cannot see", async () => {
    order().stripe_session_id = "cs_gone";
    expect((await post()).status).toBe(200);
    expect(order().status).toBe("cancelled");
  });

  it("refuses, and keeps the Order, when a new Checkout was opened meanwhile", async () => {
    h.sessions.set("cs_1", { id: "cs_1", status: "open" });
    order().status = "pending";
    h.onExpire = () => {
      h.sessions.set("cs_2", { id: "cs_2", status: "open" });
      order().stripe_session_id = "cs_2";
    };
    expect((await post()).status).toBe(409);
    expect(order().status).toBe("pending");
    expect(h.release).not.toHaveBeenCalled();
  });
});
