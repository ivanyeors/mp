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
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn() }));
vi.mock("@/lib/media-assets", () => ({ touchLastUsed: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});

const { DELETE: DELETE_PRODUCT } = await import("../[id]/route");
const { PATCH: MODERATE_REVIEW } = await import("../../reviews/[id]/route");
const { POST: ADD_CATEGORY } = await import("../../categories/route");
const { deleteProduct } = await import("@/app/[lang]/settings/products/actions");

const PRODUCT_ID = "00000000-0000-4000-8000-000000000001";
const send = (method: string, body?: unknown) =>
  new Request("https://x.test/api", {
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
    admin_roles: [
      role("r-view", ["products"]),
      role("r-edit", ["products", "products-edit"]),
      role("r-categories", ["products", "categories"]),
    ],
    admin_users: [member("viewer", "r-view"), member("editor", "r-edit"), member("sorter", "r-categories")],
    products: [{ id: PRODUCT_ID, slug: "cloud", status: "active", product_type: "pillow" }],
    product_reviews: [{ id: "rev-1", status: "pending", author_name: "Ana", rating: 5 }],
    categories: [],
  };
});

describe("Products: writes check products-edit", () => {
  it("products without products-edit gets 403 on the product, its reviews and the delete action, and nothing is written", async () => {
    signIn("viewer");
    const before = JSON.stringify(h.db);
    for (const res of [
      await DELETE_PRODUCT(send("DELETE"), { params: Promise.resolve({ id: PRODUCT_ID }) }),
      await MODERATE_REVIEW(send("PATCH", { status: "rejected" }), { params: Promise.resolve({ id: "rev-1" }) }),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "You don't have permission to change this" });
    }
    await expect(deleteProduct(PRODUCT_ID)).rejects.toThrow("You don't have permission to change this");
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("products-edit is served", async () => {
    signIn("editor");
    const review = await MODERATE_REVIEW(send("PATCH", { status: "rejected" }), { params: Promise.resolve({ id: "rev-1" }) });
    expect(review.status).toBe(200);
    expect(h.db.product_reviews[0].status).toBe("rejected");

    const res = await DELETE_PRODUCT(send("DELETE"), { params: Promise.resolve({ id: PRODUCT_ID }) });
    expect(res.status).toBe(200);
    expect(h.db.products).toEqual([]);
  });
});

describe("Products › Categories: writes check categories, not products-edit", () => {
  const category = { slug: "pillows", content: { "en-US": { name: "Pillows" } } };

  it("products-edit without categories gets 403 on a new category", async () => {
    signIn("editor");
    const res = await ADD_CATEGORY(send("POST", category));
    expect(res.status).toBe(403);
    expect(h.db.categories).toEqual([]);
  });

  it("categories is served", async () => {
    signIn("sorter");
    const res = await ADD_CATEGORY(send("POST", category));
    expect(res.status).toBe(200);
    expect(h.db.categories).toHaveLength(1);
  });
});
