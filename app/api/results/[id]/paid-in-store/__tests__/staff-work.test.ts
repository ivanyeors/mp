import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { kindOfWork } from "@/lib/results/staff-work-record";

const h = vi.hoisted(() => ({ db: {} as Record<string, Array<Record<string, unknown>>>, record: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async () => null,
  getAdminContext: async () => ({
    userId: "auth-solo",
    email: "solo@mpillow.test",
    memberId: "m-solo",
    permissions: new Set(["results", "results-edit", "orders", "orders-edit"]),
  }),
}));
vi.mock("@/lib/staff-orders/dropped-paid-in-store", () => ({ recordPaidInStore: h.record, quotePaidInStore: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db as FakeDb) };
});

const { POST } = await import("@/app/api/results/[id]/paid-in-store/route");

const SOLO = "11111111-1111-4111-8111-111111111111";
const ANCHOR = "a1a1a1a1-0000-4000-8000-000000000001";
const COMP = "a1a1a1a1-0000-4000-8000-000000000002";

const paidInStore = (id = COMP) =>
  POST(
    new Request(`https://x.test/api/results/${id}/paid-in-store`, {
      method: "POST",
      body: JSON.stringify({ studioId: "studio-1", paid: { kind: "outside", method: "cash" }, sendReceipt: false, total: 444 }),
    }),
    { params: Promise.resolve({ id }) },
  );
const resultWork = () => (h.db.admin_audit_log ?? []).filter((r) => r.entity_type === "mp_config_response");
const recorded = () => resultWork().map((r) => [r.action, r.entity_id]).sort();

beforeEach(() => {
  h.record.mockReset();
  h.db = { mp_staff: [{ id: SOLO, name: "Solo", admin_user_id: "m-solo", archived_at: null }], admin_audit_log: [] };
});

describe("Record paid in-store records the Payment on every Result the Order carries", () => {
  it("a paid Order writes result.paid_in_store on each Result it carries, not only the one opened", async () => {
    h.record.mockResolvedValue({
      ok: true,
      orderId: "order-1",
      orderNumber: "MP-1",
      total: 444,
      paidAt: "2026-12-21T04:00:00.000Z",
      method: "cash",
      resultIds: [ANCHOR, COMP],
      warnings: [],
    });
    expect((await paidInStore(COMP)).status).toBe(200);
    expect(recorded()).toEqual([
      ["result.paid_in_store", ANCHOR],
      ["result.paid_in_store", COMP],
    ]);
    for (const row of resultWork()) {
      expect(kindOfWork(String(row.action))).toBe("payment");
      expect(row).toMatchObject({
        actor_profile_id: SOLO,
        after: { order_id: "order-1", order_number: "MP-1", marked_paid: true, paid: "outside", studio_id: "studio-1" },
      });
    }
  });

  it("an Order made but not marked paid writes result.pay_in_store_made on each Result it carries", async () => {
    h.record.mockResolvedValue({
      ok: false,
      status: 500,
      error: "Order MP-1 was made but not marked paid",
      orderId: "order-1",
      orderNumber: "MP-1",
      total: 444,
      resultIds: [ANCHOR, COMP],
    });
    const res = await paidInStore(COMP);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Order MP-1 was made but not marked paid", orderId: "order-1", orderNumber: "MP-1" });
    expect(recorded()).toEqual([
      ["result.pay_in_store_made", ANCHOR],
      ["result.pay_in_store_made", COMP],
    ]);
    for (const row of resultWork()) {
      expect(kindOfWork(String(row.action))).toBe("payment");
      expect(row.after).toMatchObject({ marked_paid: false });
    }
  });

  it("a refusal that made no Order records nothing", async () => {
    h.record.mockResolvedValue({ ok: false, status: 409, error: "This customisation already has an Order" });
    expect((await paidInStore(COMP)).status).toBe(409);
    expect(resultWork()).toEqual([]);
  });
});
