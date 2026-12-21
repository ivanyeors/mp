import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

let db: FakeDb;

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(db) }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async () => null,
  getAdminContext: async () => ({ userId: "auth-solo", email: "solo@mpillow.test", memberId: "m-solo" }),
}));

const route = await import("../route");

const ORDER = "00000000-0000-4000-8000-0000005e0001";
const OTHER_ORDER = "00000000-0000-4000-8000-0000005e0002";
const RESULT = "00000000-0000-4000-8000-0000005e9001";
const SOLO = "11111111-1111-4111-8111-111111111111";

const call = async (method: "POST" | "DELETE", orderId: string, body: Record<string, unknown> = { response_id: RESULT }) => {
  const req = new Request(`https://x.test/api/shop/orders/${orderId}/mp-config-link`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return route[method](req as never, { params: Promise.resolve({ id: orderId }) });
};

const work = () => db.admin_audit_log ?? [];

beforeEach(() => {
  db = {
    mp_staff: [{ id: SOLO, name: "Solo", admin_user_id: "m-solo", archived_at: null }],
    orders: [
      { id: ORDER, shipping_address: null },
      { id: OTHER_ORDER, shipping_address: null },
    ],
    mp_config_responses: [{ id: RESULT, status: "captured", order_id: null, order_item_id: null }],
    admin_audit_log: [],
  };
});

describe("linking Results to an Order from the Order page records the Staff work", () => {
  it("linking writes result.order_link on that Result", async () => {
    expect((await call("POST", ORDER)).status).toBe(200);
    expect(work()).toEqual([
      expect.objectContaining({
        action: "result.order_link",
        entity_type: "mp_config_response",
        entity_id: RESULT,
        actor_profile_id: SOLO,
        before: { order_id: null },
        after: { order_id: ORDER },
      }),
    ]);
  });

  it("a link that changes nothing records nothing", async () => {
    db.mp_config_responses[0]!.order_id = OTHER_ORDER;
    expect((await call("POST", ORDER)).status).toBe(200);
    expect(db.mp_config_responses[0]!.order_id).toBe(OTHER_ORDER);
    expect(work()).toEqual([]);
  });

  it("making a Result for the Order writes result.created_for_order on the new Result", async () => {
    const res = await call("POST", ORDER, { create: true });
    expect(res.status).toBe(200);
    const { created } = (await res.json()) as { created: string };
    expect(work()).toEqual([
      expect.objectContaining({ action: "result.created_for_order", entity_id: created, after: { order_id: ORDER, source: "manual" } }),
    ]);
  });

  it("unlinking writes result.order_unlink, and only for a Result that was on this Order", async () => {
    db.mp_config_responses[0]!.order_id = ORDER;
    expect((await call("DELETE", OTHER_ORDER)).status).toBe(200);
    expect(work()).toEqual([]);
    expect((await call("DELETE", ORDER)).status).toBe(200);
    expect(work()).toEqual([
      expect.objectContaining({ action: "result.order_unlink", entity_id: RESULT, before: { order_id: ORDER }, after: { order_id: null } }),
    ]);
  });
});
