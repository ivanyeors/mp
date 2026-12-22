import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ db: {} as FakeDb, reprice: vi.fn(async () => []) }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(h.db) }));
vi.mock("@/lib/shop/price-sync", () => ({ repriceFromCostings: h.reprice }));
vi.mock("@/lib/ecommerce/item-image-sync", () => ({ syncItemImageToProducts: vi.fn(async () => {}) }));
vi.mock("@/lib/stripe/sync", () => ({ syncProductToStripeSafe: vi.fn(async () => ({ synced: true })) }));
vi.mock("@/lib/seo/indexnow", () => ({ pingIndexNow: vi.fn(), productUrls: vi.fn(() => []) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn() }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async () => null),
  adminCanSeeCost: vi.fn(async () => true),
  adminCanSetCost: vi.fn(async () => true),
  getAdminContext: vi.fn(async () => null),
}));

const listings = await import("@/app/api/shop/products/listings/route");
const fromInventory = await import("@/app/api/shop/products/from-inventory/route");
const product = await import("@/app/api/shop/products/[id]/route");
const variant = await import("@/app/api/shop/products/[id]/variants/[variantId]/route");
const { publishAllUnpublishedAccessories } = await import("@/lib/ecommerce/from-inventory");
const { adoptManualProducts, archiveUnsellableItemProducts } = await import("@/lib/ecommerce/inventory-sync");

const NECK = 62;
const EAR = 41;
const REFUSED = "The Cervical Neck Support only comes inside a Premium pillow, so it can't be sold in the shop.";

function seed(status: "draft" | "active" | "archived", variantOn: boolean) {
  const products: FakeDb[string] = [];
  const variants: FakeDb[string] = [];
  for (const [id, item_id, title] of [
    ["p-neck", NECK, "Cervical Neck Support"],
    ["p-ear", EAR, "Ear Comfort Pad"],
  ] as const) {
    const row = { id: `v-${id}`, product_id: id, item_id, price: 39, is_active: variantOn, position: 0, option1: null };
    variants.push(row);
    products.push({
      id,
      slug: id,
      status,
      product_type: "accessory",
      is_auto_generated: true,
      published_at: null,
      category_id: null,
      content: { "en-US": { title } },
      product_variants: [row],
      product_images: [],
    });
  }
  h.db = {
    items: [
      { id: NECK, name: "Cervical Neck Support", category: "accessories", size: "M", is_active: true },
      { id: EAR, name: "Ear Comfort Pad", category: "accessories", size: null, is_active: true },
    ],
    item_prices: [
      { item_id: NECK, cost_price: 10, msrp: 49 },
      { item_id: EAR, cost_price: 8, msrp: 39 },
    ],
    products,
    product_variants: variants,
    product_options: [],
    categories: [],
  };
}

const json = (method: string, body: unknown) =>
  new Request("https://x.test", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const statusOf = (id: string) => h.db.products.find((p) => p.id === id)!.status;
const variantOn = (id: string) => h.db.product_variants.find((v) => v.id === id)!.is_active;
const answer = async (res: Response) => ({ status: res.status, error: (await res.json()).error });

beforeEach(() => {
  h.reprice.mockClear();
  seed("draft", false);
});

describe("each way back into the shop refuses the Cervical Neck Support, and takes an Ear Comfort Pad", () => {
  it("listing it", async () => {
    const list = (product_id: string) => listings.PATCH(json("PATCH", { product_id, listed: true }));
    expect(await answer(await list("p-neck"))).toEqual({ status: 400, error: REFUSED });
    expect([statusOf("p-neck"), variantOn("v-p-neck")]).toEqual(["draft", false]);
    expect((await list("p-ear")).status).toBe(200);
    expect(statusOf("p-ear")).toBe("active");
  });

  it("setting its status to active", async () => {
    const activate = (id: string) =>
      product.PATCH(json("PATCH", { status: "active" }), { params: Promise.resolve({ id }) });
    expect(await answer(await activate("p-neck"))).toEqual({ status: 400, error: REFUSED });
    expect(statusOf("p-neck")).toBe("draft");
    expect((await activate("p-ear")).status).toBe(200);
    expect(statusOf("p-ear")).toBe("active");
  });

  it("setting its status to active when one Variant of several is a neck support", async () => {
    h.db.product_variants.push({ id: "v-mixed", product_id: "p-ear", item_id: NECK, is_active: false });
    const res = await product.PATCH(json("PATCH", { status: "active" }), { params: Promise.resolve({ id: "p-ear" }) });
    expect(await answer(res)).toEqual({ status: 400, error: REFUSED });
    expect(statusOf("p-ear")).toBe("draft");
  });

  it("turning its Variant on", async () => {
    const turnOn = (id: string) =>
      variant.PATCH(json("PATCH", { is_active: true }), { params: Promise.resolve({ id, variantId: `v-${id}` }) });
    expect(await answer(await turnOn("p-neck"))).toEqual({ status: 400, error: REFUSED });
    expect(variantOn("v-p-neck")).toBe(false);
    expect((await turnOn("p-ear")).status).toBe(200);
    expect(variantOn("v-p-ear")).toBe(true);
  });

  it("still lets its product and Variant be taken down", async () => {
    seed("active", true);
    const res = await product.PATCH(json("PATCH", { status: "archived" }), { params: Promise.resolve({ id: "p-neck" }) });
    expect(res.status).toBe(200);
    const off = await variant.PATCH(json("PATCH", { is_active: false }), {
      params: Promise.resolve({ id: "p-neck", variantId: "v-p-neck" }),
    });
    expect(off.status).toBe(200);
    expect([statusOf("p-neck"), variantOn("v-p-neck")]).toEqual(["archived", false]);
    expect((await listings.PATCH(json("PATCH", { product_id: "p-ear", listed: false }))).status).toBe(200);
  });

  it("pushing it from Inventory", async () => {
    h.db.products = [];
    h.db.product_variants = [];
    const push = (item_id: number, cost_cents: number, msrp_cents: number) =>
      fromInventory.POST(json("POST", { item_ids: [item_id], prices: [{ item_id, cost_cents, msrp_cents }] }));
    expect(await answer(await push(NECK, 1000, 4900))).toEqual({ status: 400, error: REFUSED });
    expect(h.db.products).toEqual([]);
    expect((await push(EAR, 800, 3900)).status).toBe(200);
    expect(h.db.products).toHaveLength(1);
  });

  it("Add from Inventory does not list it", async () => {
    const { rows } = await (await fromInventory.GET()).json();
    expect(rows.map((r: { name: string }) => r.name)).toEqual(["Ear Comfort Pad"]);
  });

  it("publishing every accessory that has no product", async () => {
    h.db.products = [];
    h.db.product_variants = [];
    const out = await publishAllUnpublishedAccessories();
    expect(out.published.map((p) => p.name)).toEqual(["Ear Comfort Pad"]);
    expect(out.skipped).toEqual([{ name: "Cervical Neck Support", error: REFUSED }]);
  });
});

describe("Sync from Inventory", () => {
  it("archives an active neck-support product, though its Item is on and priced", async () => {
    seed("active", true);
    expect((await archiveUnsellableItemProducts()).archived).toBe(1);
    expect([statusOf("p-neck"), statusOf("p-ear")]).toEqual(["archived", "active"]);
  });

  it("leaves an archived one archived, and returns an archived Ear Comfort Pad to draft", async () => {
    seed("archived", false);
    expect((await archiveUnsellableItemProducts()).archived).toBe(0);
    expect([statusOf("p-neck"), statusOf("p-ear")]).toEqual(["archived", "draft"]);
    expect(h.reprice).toHaveBeenCalledTimes(1);
  });

  it("does not put a hand-made neck-support product on Costings prices", async () => {
    seed("draft", false);
    for (const p of h.db.products) p.is_auto_generated = false;
    expect(await adoptManualProducts()).toMatchObject({ adopted: 1, legacy: 1 });
    expect(h.db.products.map((p) => p.is_auto_generated)).toEqual([false, true]);
  });
});
