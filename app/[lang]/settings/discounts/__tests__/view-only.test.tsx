// @vitest-environment jsdom
import { settle } from "@/components/block-editor/__tests__/dom";
import { act, isValidElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { POINTS_DEFAULTS } from "@/lib/points/settings";

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  identity: null as { id: string; email: string } | null,
  route: { id: "c1" },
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
  useParams: () => ({ lang: "en-sg", id: h.route.id }),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db as FakeDb) };
});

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
  created_at: "2026-11-01T00:00:00Z",
};
vi.mock("@/lib/ecommerce/admin/coupons", () => ({
  getAdminCoupon: vi.fn(async () => ({ ok: true, row: coupon })),
  listAdminCoupons: vi.fn(async () => ({ ok: true, rows: [coupon], total: 1, page: 1, limit: 100 })),
}));

const { default: DiscountsPage } = await import("../page");
const { default: DiscountEditorPage } = await import("../[id]/page");

const member = (id: string, roleId: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
});
const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.route.id = "c1";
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
    ],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/settings/discounts/points") {
        return Response.json({
          ok: true,
          settings: { ...POINTS_DEFAULTS, enabled: true, milestones: [{ at: 1000, bonus: 100 }] },
          summary: null,
        });
      }
      if (url === "/api/settings/discounts/points/past-purchases") {
        return Response.json({
          ok: true,
          preview: {
            customers: 3,
            points: 900,
            spend: 900,
            median: 300,
            largest: 400,
            grantedCustomers: 0,
            grantedPoints: 0,
            partnersLeftOut: 0,
            earnPerDollar: 1,
          },
        });
      }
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

async function show(page: unknown) {
  expect(isValidElement(page)).toBe(true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(page as ReactElement));
  await settle();
}
const openList = async () => show(await DiscountsPage({ params: Promise.resolve({ lang: "en-sg" }) }));
const openEditor = async (id: string) => {
  h.route.id = id;
  await show(await DiscountEditorPage({ params: Promise.resolve({ lang: "en-sg", id }) }));
};
const texts = () => [...host.querySelectorAll("button, a")].map((b) => b.textContent?.trim() ?? "");
const pointsFields = () =>
  [...host.querySelectorAll<HTMLElement>('input[id^="points-"], button[id^="points-"], [role="switch"]')];

describe("Discounts list without Discounts Edit", () => {
  it("lists the codes and the points settings with no Add discount, no Save and every points field disabled", async () => {
    signIn("viewer");
    await openList();
    expect(host.textContent).toContain("SAVE20");
    expect(texts()).not.toContain("Add discount");
    expect(texts()).not.toContain("Save");
    expect(texts()).not.toContain("Add a milestone");
    expect(texts()).not.toContain("Give points for past purchases…");
    expect(host.querySelector('[aria-label="Remove milestone 1"]')).toBeNull();
    expect(host.querySelector<HTMLInputElement>("#points-ms-at-0")?.value).toBe("1000");
    expect(pointsFields().length).toBeGreaterThan(10);
    expect(pointsFields().filter((f) => !(f as HTMLInputElement | HTMLButtonElement).disabled).map((f) => f.id)).toEqual([]);
  });

  it("with Edit, the same page has Add discount, Save, milestones and past-purchase points, all enabled", async () => {
    signIn("editor");
    await openList();
    expect(texts()).toContain("Add discount");
    expect(texts()).toContain("Save");
    expect(texts()).toContain("Add a milestone");
    expect(texts()).toContain("Give points for past purchases…");
    expect(pointsFields().filter((f) => (f as HTMLInputElement | HTMLButtonElement).disabled)).toEqual([]);
  });
});

describe("Discount editor without Discounts Edit", () => {
  it("sends New discount back to the list", async () => {
    signIn("viewer");
    await expect(DiscountEditorPage({ params: Promise.resolve({ lang: "en-sg", id: "new" }) })).rejects.toThrow(
      "REDIRECT /en-sg/settings/discounts",
    );
  });

  it("shows a code with every field disabled, Copy and the searches still on, and no Save or Generate", async () => {
    signIn("viewer");
    await openEditor("c1");
    const code = host.querySelector<HTMLInputElement>("#code")!;
    expect(code.value).toBe("SAVE20");
    for (const id of ["code", "discount_value", "min_order_amount", "max_discount", "usage_limit", "per_customer_limit"]) {
      expect([id, host.querySelector<HTMLInputElement>(`#${id}`)?.disabled]).toEqual([id, true]);
    }
    expect(host.querySelector<HTMLButtonElement>("#discount_type")?.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>("#is_active")?.disabled).toBe(true);
    const ticks = [...host.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')];
    expect(ticks.length).toBe(1);
    expect(ticks.every((t) => t.disabled)).toBe(true);
    expect(host.querySelector<HTMLInputElement>("#product_scope_search")?.disabled).toBe(false);
    expect(host.querySelector<HTMLInputElement>("#category_scope_search")?.disabled).toBe(false);
    expect(host.querySelector('button[title="Copy code"]')).not.toBeNull();
    expect(host.querySelector('button[title="Generate random code"]')).toBeNull();
    expect(texts()).not.toContain("Save discount");
  });

  it("with Edit, the same code can be changed and saved", async () => {
    signIn("editor");
    await openEditor("c1");
    expect(host.querySelector<HTMLInputElement>("#code")?.disabled).toBe(false);
    expect(host.querySelector('button[title="Generate random code"]')).not.toBeNull();
    expect(texts().filter((t) => t === "Save discount")).toHaveLength(2);
  });
});
