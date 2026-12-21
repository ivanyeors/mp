// @vitest-environment jsdom
import { settle } from "@/components/block-editor/__tests__/dom";
import { act, isValidElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  identity: null as { id: string; email: string } | null,
  route: { id: "new" },
  coupon: null as null | { ok: true; row: Record<string, unknown> } | { ok: false; error: string },
  productsReadFails: false,
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  usePathname: () => `/en-sg/settings/discounts/${h.route.id}`,
  useParams: () => ({ lang: "en-US", id: h.route.id }),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  const timedOut: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: { message: "timeout" } }),
  };
  for (const step of ["select", "eq", "not", "order", "range"]) timedOut[step] = () => timedOut;
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db as FakeDb);
      return h.productsReadFails
        ? { from: (table: string) => (table === "products" ? timedOut : client.from(table)) }
        : client;
    },
  };
});
vi.mock("@/lib/ecommerce/admin/coupons", () => ({ getAdminCoupon: vi.fn(async () => h.coupon) }));

const { default: DiscountEditorPage } = await import("../[id]/page");
const productsRoute = await import("@/app/api/shop/products/route");

const DISCOUNTS_ONLY = {
  id: "r-disc",
  key: "promotions",
  name: "Promotions",
  is_system: false,
  grants_all: false,
  permissions: ["discounts", "discounts-edit"],
};
const coupon = {
  id: "c1",
  code: "SAVE20",
  discount_type: "percentage",
  discount_value: 20,
  currency: "SGD",
  min_order_amount: null,
  max_discount: null,
  usage_limit: null,
  usage_count: 0,
  per_customer_limit: null,
  starts_at: null,
  expires_at: null,
  applies_to: { product_ids: ["p-case"] },
  is_active: true,
};

beforeEach(() => {
  h.identity = { id: "auth-1", email: "promo@mpillow.test" };
  h.route.id = "new";
  h.coupon = null;
  h.productsReadFails = false;
  h.db = {
    admin_roles: [DISCOUNTS_ONLY],
    admin_users: [{ id: "m-1", email: "promo@mpillow.test", role_id: "r-disc", is_active: true, auth_user_id: "auth-1" }],
    categories: [],
    products: [
      {
        id: "p-case",
        slug: "travel-case",
        status: "active",
        product_type: "accessory",
        content: { "en-US": { title: "Travel case" } },
        created_at: "2026-12-02T00:00:00Z",
      },
      {
        id: "p-sheet",
        slug: "pillow-sheet",
        status: "draft",
        product_type: "accessory",
        content: { en: { title: "Pillow sheet" } },
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/shop/products")) return productsRoute.GET(new Request(`http://x${url}`, init));
      if (url.startsWith("/api/shop/coupons/")) return Response.json({ ok: true, row: coupon });
      return Response.json({ ok: true, rows: [] });
    }),
  );
});

let root: Root | null = null;
let host: HTMLElement;
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function openEditor(id: string) {
  h.route.id = id;
  const page = await DiscountEditorPage({ params: Promise.resolve({ lang: "en-US", id }) });
  expect(isValidElement(page)).toBe(true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(page as ReactElement));
  await settle();
}

const fetched = () => vi.mocked(fetch).mock.calls.map(([u]) => String(u));
const productRows = () => {
  const list = host.querySelector<HTMLInputElement>("#product_scope_search")!.nextElementSibling!;
  return [...list.querySelectorAll("label")].map((l) => ({
    text: l.textContent?.replace(/\s+/g, " ").trim(),
    ticked: l.querySelector('[role="checkbox"]')?.getAttribute("aria-checked") === "true",
  }));
};

describe("Discount editor product picker for a role with Discounts and not Products", () => {
  it("the products API refuses this role", async () => {
    const res = await productsRoute.GET(new Request("http://x/api/shop/products?limit=100"));
    expect(res.status).toBe(403);
  });

  it("lists the products the Discounts page read on the server for a new discount, and fetches none", async () => {
    await openEditor("new");
    expect(productRows()).toEqual([
      { text: "Travel case(travel-case)", ticked: false },
      { text: "Pillow sheet(pillow-sheet)", ticked: false },
    ]);
    expect(fetched()).toEqual([]);
  });

  it("still lists them, and ticks the saved ones, when the server could not read the discount", async () => {
    h.coupon = { ok: false, error: "connection reset" };
    await openEditor("c1");
    expect(productRows()).toEqual([
      { text: "Travel case(travel-case)", ticked: true },
      { text: "Pillow sheet(pillow-sheet)", ticked: false },
    ]);
    expect(host.textContent).not.toContain("No products found.");
    expect(fetched()).toEqual(["/api/shop/coupons/c1"]);
  });

  it("says the products could not be read instead of showing an empty list", async () => {
    h.productsReadFails = true;
    await openEditor("new");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the products.");
    expect(host.textContent).not.toContain("No products found.");
    expect(fetched()).toEqual([]);
  });
});
