import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const ORDER = "0e0e0e0e-0000-4000-8000-000000000001";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  ship: vi.fn(async () => ({ ok: true as const, row: { id: "0e0e0e0e-0000-4000-8000-000000000001", status: "shipped" } })),
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/ecommerce/fulfilment", () => ({ markOrderShipped: h.ship }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const { POST } = await import("../route");

const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({ id, email: `${id}@x.test`, role_id: roleId, is_active: true, auth_user_id: `auth-${id}` });
const role = (id: string, permissions: string[]) => ({ id, key: id, name: id, is_system: false, grants_all: false, permissions });
const fulfil = () =>
  POST(new Request(`https://x.test/api/shop/orders/${ORDER}/fulfill`, { method: "POST", body: JSON.stringify({ tracking_number: "TN1" }) }), {
    params: Promise.resolve({ id: ORDER }),
  });

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.ship.mockClear();
  h.db = {
    admin_roles: [role("r-view", ["orders"]), role("r-edit", ["orders", "orders-edit"])],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
  };
});

describe("POST /api/shop/orders/[id]/fulfill checks orders-edit", () => {
  it("answers 403 to a role with Orders and not Orders Edit, and ships nothing", async () => {
    signIn("viewer");
    expect((await fulfil()).status).toBe(403);
    expect(h.ship).not.toHaveBeenCalled();
  });

  it("ships for a role with Orders Edit", async () => {
    signIn("editor");
    const res = await fulfil();
    expect(res.status).toBe(200);
    expect(h.ship).toHaveBeenCalledWith(expect.anything(), ORDER, { trackingNumber: "TN1", trackingUrl: undefined });
  });
});
