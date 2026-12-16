import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Session = { id: string; status: string; payment_status?: string; payment_intent?: { id: string; status: string } };

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  sessions: new Map<string, Session>(),
  expired: [] as string[],
  release: vi.fn(async () => undefined),
  stripeDown: false,
  onExpire: null as null | (() => void),
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => null, adminCanSeeCost: async () => true }));
vi.mock("@/lib/ecommerce/order-stock", () => ({ deductStockWhenSold: async () => null }));
vi.mock("@/lib/staff-orders/result-status-guard", () => ({ whyStatusChangeRefused: async () => null }));
vi.mock("@/lib/staff-orders/points", () => ({ releaseCancelledOrderPoints: h.release }));
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        retrieve: async (id: string, params?: { expand?: string[] }) => {
          if (h.stripeDown) throw new Error("stripe down");
          if (id === "cs_gone") throw Object.assign(new Error(`No such checkout.session: ${id}`), { code: "resource_missing" });
          const s = h.sessions.get(id) ?? { id, status: "expired" };
          const expanded = params?.expand?.includes("payment_intent");
          return typeof s.payment_intent === "object" && !expanded ? { ...s, payment_intent: s.payment_intent.id } : s;
        },
        expire: async (id: string) => {
          h.expired.push(id);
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

const { PATCH } = await import("@/app/api/shop/orders/[id]/route");

const ctx = { params: Promise.resolve({ id: "o1" }) };
const cancel = () =>
  PATCH(new Request("https://x.test/api/shop/orders/o1", { method: "PATCH", body: JSON.stringify({ status: "cancelled" }) }), ctx);
const order = () => h.db.orders[0];

beforeEach(() => {
  h.sessions = new Map([["cs_1", { id: "cs_1", status: "open" }]]);
  h.expired = [];
  h.stripeDown = false;
  h.onExpire = null;
  h.release.mockClear();
  h.db = {
    orders: [{ id: "o1", status: "pending", paid_at: null, stripe_session_id: "cs_1", points_spent: 1000, total: 386 }],
    order_payment_links: [{ order_id: "o1", token: "t", expires_at: "2099-01-01T00:00:00Z" }],
  };
});

describe("a status change to cancelled on an unpaid Order", () => {
  it("closes its open Checkout before it cancels and returns the points", async () => {
    const res = await cancel();
    expect(res.status).toBe(200);
    expect(h.expired).toEqual(["cs_1"]);
    expect(order().status).toBe("cancelled");
    expect(h.release).toHaveBeenCalledTimes(1);
  });

  it("refuses, and changes nothing, when the Checkout was just paid", async () => {
    h.sessions.get("cs_1")!.status = "complete";
    const res = await cancel();
    expect(res.status).toBe(409);
    expect(order().status).toBe("pending");
    expect(h.release).not.toHaveBeenCalled();
  });

  it("refuses, and changes nothing, when Stripe can't be reached", async () => {
    h.stripeDown = true;
    const res = await cancel();
    expect(res.status).toBe(502);
    expect(order().status).toBe("pending");
    expect(h.release).not.toHaveBeenCalled();
  });

  it("cancels when the customer's delayed payment failed on that Checkout", async () => {
    h.sessions.set("cs_1", {
      id: "cs_1",
      status: "complete",
      payment_status: "unpaid",
      payment_intent: { id: "pi_1", status: "requires_payment_method" },
    });
    order().status = "payment_failed";
    const res = await cancel();
    expect(res.status).toBe(200);
    expect(order().status).toBe("cancelled");
    expect(h.release).toHaveBeenCalledTimes(1);
  });

  it("refuses while a later delayed payment is processing on an Order an earlier one left failed", async () => {
    h.sessions.set("cs_1", { id: "cs_1", status: "complete", payment_status: "unpaid", payment_intent: { id: "pi_1", status: "processing" } });
    order().status = "payment_failed";
    const res = await cancel();
    expect(res.status).toBe(409);
    expect(order().status).toBe("payment_failed");
    expect(h.release).not.toHaveBeenCalled();
  });

  it("refuses while a delayed payment on that Checkout is still processing", async () => {
    h.sessions.set("cs_1", { id: "cs_1", status: "complete", payment_status: "unpaid" });
    const res = await cancel();
    expect(res.status).toBe(409);
    expect(order().status).toBe("pending");
  });

  it("cancels when its Checkout is one this Stripe key cannot see", async () => {
    order().stripe_session_id = "cs_gone";
    const res = await cancel();
    expect(res.status).toBe(200);
    expect(order().status).toBe("cancelled");
  });

  it("refuses, and keeps the Order, when a new Checkout was opened meanwhile", async () => {
    h.onExpire = () => {
      h.sessions.set("cs_2", { id: "cs_2", status: "open" });
      order().stripe_session_id = "cs_2";
    };
    const res = await cancel();
    expect(res.status).toBe(409);
    expect(order().status).toBe("pending");
    expect(h.release).not.toHaveBeenCalled();
  });
});
