import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdminPage } from "@/lib/auth/admin";
import type { Permission } from "@/lib/auth/permissions";

const h = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async () => ({ memberId: "m1", isOwner: false, grantsAll: false, permissions: h.permissions })),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/ecommerce/admin/products", () => ({
  listAdminProducts: async () => ({ ok: true, rows: [], total: 0, page: 1, limit: 20 }),
  getAdminProduct: async () => ({ ok: false, error: "not read" }),
}));
vi.mock("@/lib/ecommerce/categories", () => ({ getCategoryTree: async () => [] }));
vi.mock("@/lib/ai/page-availability", () => ({ readAiWritingAvailability: async () => ({ on: false, configured: false }) }));
vi.mock("@/lib/shop/shipping-methods", () => ({ readShippingMethods: async () => [] }));
vi.mock("@/lib/easyship/store", () => ({ readEasyshipConfig: async () => null }));
vi.mock("@/lib/easyship/sync", () => ({ webhookEndpoint: () => "https://example.test/webhook" }));
vi.mock("@/lib/shipping/easyship", () => ({ easyshipConfig: () => null }));
vi.mock("@/lib/locations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/locations")>()),
  getLocations: async () => [],
}));
vi.mock("@/components/rules-engine/workbench-lazy", () => ({ RulesEngineWorkbenchLazy: () => null }));

type Props = {
  canEdit?: boolean;
  canEditCategories?: boolean;
  canSeeCost?: boolean;
  canSetCost?: boolean;
  couriers?: { canEdit: boolean } | null;
};
type Page = (props: { params: Promise<object>; searchParams: Promise<object>; children?: null }) => Promise<unknown>;

async function propsOf(load: () => Promise<{ default: unknown }>, permissions: Permission[], params: object = {}) {
  h.permissions = new Set(permissions);
  const page = (await load()).default as Page;
  const el = (await page({
    params: Promise.resolve({ lang: "en-sg", ...params }),
    searchParams: Promise.resolve({}),
    children: null,
  })) as ReactElement<Props>;
  return el.props;
}

const products = () => import("@/app/[lang]/settings/products/page");
const editor = () => import("@/app/[lang]/settings/products/[id]/page");
const configure = () => import("@/app/[lang]/settings/inventory/configure/layout");
const rulesFlow = () => import("@/app/[lang]/settings/product-builder/rules-engine/[flow]/page");
const shipping = () => import("@/app/[lang]/settings/shipping/page");
const couriers = () => import("@/app/[lang]/settings/shipping/couriers/page");

beforeEach(() => {
  h.permissions = new Set();
  vi.mocked(requireAdminPage).mockClear();
});

const guardedBy = () => vi.mocked(requireAdminPage).mock.calls.map(([key]) => key);

describe("each Store page hands its client canEdit from its Edit key", () => {
  it("Products: products alone is read-only, products-edit can edit, Categories follows categories", async () => {
    expect(await propsOf(products, ["products"])).toMatchObject({ canEdit: false, canEditCategories: false });
    expect(await propsOf(products, ["products", "products-edit"])).toMatchObject({ canEdit: true, canEditCategories: false });
    expect(await propsOf(products, ["products", "categories"])).toMatchObject({ canEdit: false, canEditCategories: true });
    expect(new Set(guardedBy())).toEqual(new Set(["products"]));
  });

  it("Product editor: products alone is read-only, products-edit can edit", async () => {
    expect((await propsOf(editor, ["products"], { id: "p1" })).canEdit).toBe(false);
    expect((await propsOf(editor, ["products", "products-edit"], { id: "p1" })).canEdit).toBe(true);
    expect(new Set(guardedBy())).toEqual(new Set(["products"]));
  });

  it("Product editor: costings shows the variant cost, and only costings-edit lets the editor send it", async () => {
    expect(await propsOf(editor, ["products", "products-edit"], { id: "p1" })).toMatchObject({
      canSeeCost: false,
      canSetCost: false,
    });
    expect(await propsOf(editor, ["products", "products-edit", "costings"], { id: "p1" })).toMatchObject({
      canSeeCost: true,
      canSetCost: false,
    });
    expect(await propsOf(editor, ["products", "products-edit", "costings", "costings-edit"], { id: "p1" })).toMatchObject({
      canSeeCost: true,
      canSetCost: true,
    });
  });

  it("Configure: configure alone is read-only, configure-edit can edit", async () => {
    expect((await propsOf(configure, ["configure"])).canEdit).toBe(false);
    expect((await propsOf(configure, ["configure", "configure-edit"])).canEdit).toBe(true);
    expect(new Set(guardedBy())).toEqual(new Set(["configure"]));
  });

  it("Rules Engine: rules-engine alone is read-only, rules-engine-edit can edit", async () => {
    expect((await propsOf(rulesFlow, ["rules-engine"], { flow: "premium-mpillow" })).canEdit).toBe(false);
    expect((await propsOf(rulesFlow, ["rules-engine", "rules-engine-edit"], { flow: "premium-mpillow" })).canEdit).toBe(true);
    expect(new Set(guardedBy())).toEqual(new Set(["rules-engine"]));
  });

  it("Shipping: shipping-edit edits methods, and the Couriers card follows the Couriers tab keys", async () => {
    expect(await propsOf(shipping, ["shipping"])).toMatchObject({ canEdit: false, couriers: null });
    expect(await propsOf(shipping, ["shipping", "shipping-edit"])).toMatchObject({ canEdit: true, couriers: null });
    expect((await propsOf(shipping, ["shipping", "shipping-edit", "shipping-couriers"])).couriers).toMatchObject({ canEdit: false });
    expect((await propsOf(shipping, ["shipping", "shipping-couriers", "shipping-couriers-edit"])).couriers).toMatchObject({
      canEdit: true,
    });
    expect(new Set(guardedBy())).toEqual(new Set(["shipping"]));
  });

  it("Couriers: opens only on the Couriers tab key, and shipping-edit is not enough to edit", async () => {
    expect((await propsOf(couriers, ["shipping", "shipping-edit", "shipping-couriers"])).canEdit).toBe(false);
    expect((await propsOf(couriers, ["shipping", "shipping-couriers", "shipping-couriers-edit"])).canEdit).toBe(true);
    expect(new Set(guardedBy())).toEqual(new Set(["shipping-couriers"]));
  });
});
