import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: vi.fn() }));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const coupons = await import("../route");
const coupon = await import("../[id]/route");
const points = await import("@/app/api/settings/discounts/points/route");
const pastPurchases = await import("@/app/api/settings/discounts/points/past-purchases/route");
const actions = await import("@/app/[lang]/settings/discounts/actions");

const send = (method: string, body?: unknown) =>
  new Request("https://x.test/api", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const byId = { params: Promise.resolve({ id: "c1" }) };
const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
});
const newCode = { code: "spring10", discount_type: "percentage", discount_value: 10 };

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.db = {
    admin_roles: [
      { id: "r-view", key: "view", name: "View", is_system: false, grants_all: false, permissions: ["discounts"] },
      {
        id: "r-edit",
        key: "edit",
        name: "Edit",
        is_system: false,
        grants_all: false,
        permissions: ["discounts", "discounts-edit"],
      },
    ],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
    coupons: [{ id: "c1", code: "SAVE20", discount_type: "percentage", discount_value: 20, is_active: true, usage_count: 0 }],
    partners: [],
  };
});

describe("Discounts: writes check discounts-edit", () => {
  it("discounts without discounts-edit gets 403 on every coupon and points write, and nothing is written", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    const statuses = [
      (await coupons.POST(send("POST", newCode))).status,
      (await coupon.PATCH(send("PATCH", { is_active: false }), byId)).status,
      (await coupon.DELETE(send("DELETE"), byId)).status,
      (await points.PUT(send("PUT", {}))).status,
      (await pastPurchases.POST(send("POST", {}))).status,
    ];
    expect(statuses).toEqual([403, 403, 403, 403, 403]);
    await expect(actions.toggleCouponActive("c1", false)).rejects.toThrow("You don't have permission to change this");
    await expect(actions.deleteCoupon("c1")).rejects.toThrow("You don't have permission to change this");
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("discounts-edit adds, changes and deletes a code", async () => {
    signIn("editor");
    expect((await coupons.POST(send("POST", newCode))).status).toBe(200);
    expect(h.db.coupons.map((c) => c.code)).toEqual(["SAVE20", "SPRING10"]);
    expect((await coupon.PATCH(send("PATCH", { is_active: false }), byId)).status).toBe(200);
    expect(h.db.coupons.find((c) => c.id === "c1")?.is_active).toBe(false);
    await actions.toggleCouponActive("c1", true);
    expect(h.db.coupons.find((c) => c.id === "c1")?.is_active).toBe(true);
    expect((await coupon.DELETE(send("DELETE"), byId)).status).toBe(200);
    expect(h.db.coupons.map((c) => c.code)).toEqual(["SPRING10"]);
  });

  it("discounts-edit gets past the guard on the points writes, to the body check", async () => {
    signIn("editor");
    expect((await points.PUT(send("PUT", {}))).status).toBe(400);
    expect((await pastPurchases.POST(send("POST", {}))).status).toBe(400);
  });

  it("discounts alone still reads the codes", async () => {
    signIn("viewer");
    expect((await coupon.GET(send("GET"), byId)).status).not.toBe(403);
    expect((await coupons.GET(new Request("https://x.test/api/shop/coupons?limit=10"))).status).not.toBe(403);
  });
});
