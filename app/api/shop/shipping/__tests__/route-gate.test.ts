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
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const methods = await import("../route");
const method = await import("../[id]/route");

const METHOD_ID = "00000000-0000-4000-8000-0000000000aa";
const idParams = { params: Promise.resolve({ id: METHOD_ID }) };
const send = (method: string, body?: unknown) =>
  new Request("https://x.test/api/shop/shipping", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
});
const role = (id: string, permissions: string[]) => ({
  id,
  key: id,
  name: id,
  is_system: false,
  grants_all: false,
  permissions,
});

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.db = {
    admin_roles: [role("r-view", ["shipping"]), role("r-edit", ["shipping", "shipping-edit"])],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit")],
    shipping_methods: [{ id: METHOD_ID, slug: "standard", is_active: true, base_rate: 8, currency: "SGD" }],
  };
});

describe("Shipping: method writes check shipping-edit", () => {
  it("shipping without shipping-edit gets 403 on adding, changing and deleting a method, and nothing is written", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    for (const res of [
      await methods.POST(send("POST", { slug: "express" })),
      await method.PATCH(send("PATCH", { is_active: false }), idParams),
      await method.DELETE(send("DELETE"), idParams),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "You don't have permission to change this" });
    }
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("shipping-edit is served", async () => {
    signIn("editor");
    const res = await method.DELETE(send("DELETE"), idParams);
    expect(res.status).toBe(200);
    expect(h.db.shipping_methods).toEqual([]);
  });
});
