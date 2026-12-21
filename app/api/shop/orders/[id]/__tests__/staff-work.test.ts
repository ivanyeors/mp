import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  failAudit: false,
  failResultsRead: false,
  release: vi.fn(async () => undefined),
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async () => null,
  adminCanSeeCost: async () => true,
  getAdminContext: async () => ({ userId: "auth-solo", email: "solo@mpillow.test", memberId: "m-solo" }),
}));
vi.mock("@/lib/ecommerce/order-stock", () => ({ deductStockWhenSold: async () => null }));
vi.mock("@/lib/staff-orders/result-status-guard", () => ({ whyStatusChangeRefused: async () => null }));
vi.mock("@/lib/staff-orders/points", () => ({ releaseCancelledOrderPoints: h.release }));
vi.mock("@/lib/stripe/client", () => ({ getStripe: () => ({}) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  const { withReopenTrigger } = await import("@/lib/results/__tests__/reopen-results-trigger.fake");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          if (table === "mp_config_responses" && h.failResultsRead) throw new Error("mp_config_responses is unreachable");
          const q = client.from(table);
          if (table === "orders") return withReopenTrigger(h.db, q);
          if (table !== "admin_audit_log" || !h.failAudit) return q;
          return { ...q, insert: () => Promise.resolve({ data: null, error: { message: "insert refused" } }) };
        },
      };
    },
  };
});

const { PATCH } = await import("@/app/api/shop/orders/[id]/route");

const SOLO = "11111111-1111-4111-8111-111111111111";
const BUILD = "a1a1a1a1-0000-4000-8000-000000000001";
const PARTNER = "a1a1a1a1-0000-4000-8000-000000000002";
const OTHER = "a1a1a1a1-0000-4000-8000-000000000003";

const ctx = { params: Promise.resolve({ id: "o1" }) };
const patch = (body: Record<string, unknown>) =>
  PATCH(new Request("https://x.test/api/shop/orders/o1", { method: "PATCH", body: JSON.stringify(body) }), ctx);
const work = () => h.db.admin_audit_log ?? [];
const result = (id: string) => h.db.mp_config_responses!.find((r) => r.id === id)!;

beforeEach(() => {
  h.failAudit = false;
  h.failResultsRead = false;
  h.release.mockClear();
  h.db = {
    mp_staff: [{ id: SOLO, name: "Solo", admin_user_id: "m-solo", archived_at: null }],
    orders: [{ id: "o1", order_number: "MP-1", status: "pending", paid_at: null, stripe_session_id: null, total: 888 }],
    mp_config_responses: [
      { id: BUILD, status: "awaiting_payment", order_id: "o1", final_amount: 444 },
      { id: PARTNER, status: "awaiting_payment", order_id: "o1", final_amount: 444 },
      { id: OTHER, status: "captured", order_id: "o2", final_amount: 300 },
    ],
    admin_audit_log: [],
  };
});

describe("cancelling an unpaid Pay in-store Order by changing its status records the Results it dropped", () => {
  it("writes result.dropped_by_order_cancel for each Result the cancel sent back to Dropped", async () => {
    const res = await patch({ status: "cancelled" });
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

  it("records nothing for any other change to the Order", async () => {
    expect((await patch({ internal_notes: "call first" })).status).toBe(200);
    expect((await patch({ status: "processing" })).status).toBe(200);
    expect(result(BUILD)).toMatchObject({ status: "awaiting_payment", order_id: "o1" });
    expect(work()).toEqual([]);
  });

  it("records nothing when a paid Order is cancelled, since its Results stay on it", async () => {
    Object.assign(h.db.orders[0]!, { status: "confirmed", paid_at: "2026-12-20T04:00:00.000Z" });
    expect((await patch({ status: "cancelled" })).status).toBe(200);
    expect(work()).toEqual([]);
  });

  it("a failing audit insert does not change the response or what the cancel did", async () => {
    h.failAudit = true;
    const res = await patch({ status: "cancelled" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, row: { id: "o1", status: "cancelled" } });
    expect(result(BUILD)).toMatchObject({ status: "held", order_id: null });
    expect(h.release).toHaveBeenCalledTimes(1);
    expect(work()).toEqual([]);
  });

  it("a failed read of the Order's Results does not stop the cancel", async () => {
    h.failResultsRead = true;
    const res = await patch({ status: "cancelled" });
    expect(res.status).toBe(200);
    expect(h.db.orders[0]).toMatchObject({ status: "cancelled" });
    expect(work()).toEqual([]);
  });
});
