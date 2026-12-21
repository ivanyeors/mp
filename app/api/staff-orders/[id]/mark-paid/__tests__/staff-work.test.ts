import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { kindOfWork } from "@/lib/results/staff-work-record";

const h = vi.hoisted(() => ({ db: {} as Record<string, Array<Record<string, unknown>>>, markPaid: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async () => null,
  getAdminContext: async () => ({ userId: "auth-solo", email: "solo@mpillow.test", memberId: "m-solo" }),
}));
vi.mock("@/lib/staff-orders/mark-paid", () => ({ markStaffOrderPaid: h.markPaid }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db as FakeDb) };
});

const { POST } = await import("@/app/api/staff-orders/[id]/mark-paid/route");

const SOLO = "11111111-1111-4111-8111-111111111111";
const BUILD = "a1a1a1a1-0000-4000-8000-000000000001";
const PARTNER = "a1a1a1a1-0000-4000-8000-000000000002";
const ELSEWHERE = "a1a1a1a1-0000-4000-8000-000000000003";

const markPaid = (body: unknown = { kind: "outside", method: "cash" }) =>
  POST(
    new Request("https://x.test/api/staff-orders/order-1/mark-paid", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: "order-1" }) },
  );
const resultWork = () => (h.db.admin_audit_log ?? []).filter((r) => r.entity_type === "mp_config_response");

beforeEach(() => {
  h.markPaid.mockReset();
  h.markPaid.mockResolvedValue({ ok: true, paidAt: "2026-12-21T04:00:00.000Z", method: "cash", warnings: [] });
  h.db = {
    mp_staff: [{ id: SOLO, name: "Solo", admin_user_id: "m-solo", archived_at: null }],
    mp_config_responses: [
      { id: BUILD, status: "awaiting_payment", order_id: "order-1" },
      { id: PARTNER, status: "awaiting_payment", order_id: "order-1" },
      { id: ELSEWHERE, status: "awaiting_payment", order_id: "order-2" },
    ],
    admin_audit_log: [],
  };
});

describe("Mark as paid on an Order records result.marked_paid on each of its Results", () => {
  it("writes one Payment row per Result on the Order, and none for another Order's", async () => {
    const res = await markPaid();
    expect(res.status).toBe(200);
    expect(resultWork().map((r) => r.entity_id).sort()).toEqual([BUILD, PARTNER].sort());
    for (const row of resultWork()) {
      expect(row).toMatchObject({
        action: "result.marked_paid",
        actor_id: "auth-solo",
        actor_profile_id: SOLO,
        after: { order_id: "order-1", paid_at: "2026-12-21T04:00:00.000Z", paid: "outside" },
      });
      expect(kindOfWork(String(row.action))).toBe("payment");
    }
    expect(h.db.admin_audit_log!.filter((r) => r.action === "order.mark_paid")).toHaveLength(1);
  });

  it("an Order that is not marked paid records nothing on its Results", async () => {
    h.markPaid.mockResolvedValue({ ok: false, status: 409, error: "Already paid" });
    expect((await markPaid()).status).toBe(409);
    expect(resultWork()).toEqual([]);
  });
});
