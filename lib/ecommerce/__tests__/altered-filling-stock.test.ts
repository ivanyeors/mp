import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const { deductOrderStock } = await import("@/lib/ecommerce/order-stock");
const { restockOrderItem } = await import("@/lib/ecommerce/restock-order");

type Row = Record<string, unknown>;
const admin = f.fakeAdmin as never;

const ORDER = "00000000-0000-4000-8000-0000000000a1";
const RESULT = "00000000-0000-4000-8000-0000000000c1";
const PILLOW = "00000000-0000-4000-8000-0000000000b1";
const POUCH = "00000000-0000-4000-8000-0000000000b2";
const COVER = 1;
const NECK = 62;
const BASE = 67;
const FOLD = 73;
const HOME = 110;

const resultLine = (fillings: Row[], quantity: number): Row => ({
  variant_id: null,
  quantity,
  customization_snapshot: {
    result_id: RESULT,
    product_type: "pillow",
    build_lines: [
      { item_id: COVER, quantity: 1, role: "composed", category: "cover", name: "Cover" },
      ...fillings.map((l) => ({ ...l, role: "filling", category: "filling", name: "x" })),
    ],
  },
});
const staffLine = (fillings: Row[], quantity: number): Row => ({
  variant_id: PILLOW,
  quantity,
  customization_id: "cfg-1",
  customization_snapshot: { source: "staff_order", product_type: "pillow", pillow_product_id: 3, config_lines: [], filling_lines: fillings },
});

function seed(orderLine: Row, onHand: Record<number, number>) {
  f.resetDb({
    orders: [{ id: ORDER, status: "confirmed", inventory_deducted_at: null, needs_attention: false }],
    order_items: [{ id: "line-1", order_id: ORDER, kind: "goods", returned_quantity: 0, ...orderLine }],
    product_variants: [
      { id: PILLOW, pillow_product_id: 3, item_id: null, track_inventory: true, stock_quantity: 0, option1: "M" },
      { id: POUCH, pillow_product_id: null, item_id: HOME, track_inventory: true, stock_quantity: 0, option1: null },
    ],
    pillow_products: [{ id: 3, size: "M", kind: "premium", default_filling_template_id: null }],
    bom_lines: [{ product_id: 3, item_id: COVER, quantity: 1 }],
    items: [
      { id: COVER, category: "cover", name: "Cover", size: "M", alteration_of_item_id: null },
      { id: NECK, category: "accessories", name: "Cervical Neck Support", size: "M", alteration_of_item_id: null },
      { id: BASE, category: "filling", name: "6D", size: "S", alteration_of_item_id: null },
      { id: FOLD, category: "filling", name: "6D Fold", size: "S", alteration_of_item_id: BASE },
      { id: HOME, category: "filling", name: "6D Home", size: "S", alteration_of_item_id: BASE },
    ],
    inventory_transactions: Object.entries(onHand).map(([id, quantity_signed]) => ({
      item_id: Number(id),
      quantity_signed,
      reason: "receive",
      metadata: {},
    })),
  });
}

const wrote = (reason: string) =>
  f
    .rows("inventory_transactions")
    .filter((t) => t.reason === reason && (t.metadata as Row).order_id === ORDER)
    .map((t) => [t.item_id, t.quantity_signed]);
const onHand = (id: number) =>
  f.rows("inventory_transactions").reduce((sum, t) => (t.item_id === id ? sum + Number(t.quantity_signed) : sum), 0);

describe.each([
  ["a Result", resultLine],
  ["a Staff order build", staffLine],
])("an altered filling in %s", (_name, make) => {
  it("with none of its own is sold as itself and made from its base, once however often the Order is delivered", async () => {
    seed(make([{ item_id: HOME, quantity: 1 }], 1), { [BASE]: 10 });
    expect(await deductOrderStock(admin, ORDER)).toBe("deducted");
    expect(await deductOrderStock(admin, ORDER)).toBe("already_deducted");
    expect(wrote("sale")).toContainEqual([HOME, -1]);
    expect(wrote("sale")).not.toContainEqual([BASE, -1]);
    expect(wrote("assemble")).toEqual([[HOME, 1], [BASE, -1]]);
    expect([onHand(HOME), onHand(BASE)]).toEqual([0, 9]);
  });

  it("uses its own count first", async () => {
    seed(make([{ item_id: FOLD, quantity: 3 }], 1), { [BASE]: 10, [FOLD]: 2 });
    await deductOrderStock(admin, ORDER);
    expect(wrote("assemble")).toEqual([[FOLD, 1], [BASE, -1]]);
    expect([onHand(FOLD), onHand(BASE)]).toEqual([0, 9]);
  });

  it("chosen for a Neck support is made from its base too, and goes back as itself", async () => {
    seed(make([{ item_id: NECK, made_of_item_id: HOME, quantity: 1 }], 1), { [BASE]: 10 });
    await deductOrderStock(admin, ORDER);
    expect(wrote("sale")).toContainEqual([HOME, -1]);
    expect(wrote("assemble")).toEqual([[HOME, 1], [BASE, -1]]);
    await restockOrderItem(admin, ORDER, "line-1", 1);
    expect([onHand(NECK), onHand(HOME), onHand(BASE)]).toEqual([0, 1, 9]);
  });

  it("restocked goes on its own count, unit by unit, and nothing goes back on the base", async () => {
    seed(make([{ item_id: HOME, quantity: 2 }], 2), { [BASE]: 10, [HOME]: 1 });
    await deductOrderStock(admin, ORDER);
    expect(wrote("assemble")).toEqual([[HOME, 3], [BASE, -3]]);
    expect([onHand(HOME), onHand(BASE)]).toEqual([0, 7]);

    await restockOrderItem(admin, ORDER, "line-1", 1);
    expect(wrote("receive").sort()).toEqual([[COVER, 1], [HOME, 2]].sort());
    expect([onHand(HOME), onHand(BASE)]).toEqual([2, 7]);

    await restockOrderItem(admin, ORDER, "line-1", 1);
    expect([onHand(HOME), onHand(BASE)]).toEqual([4, 7]);
    expect(wrote("assemble")).toEqual([[HOME, 3], [BASE, -3]]);
  });
});

it("a Variant that is itself an altered filling is made from its base, and restocked as itself", async () => {
  seed({ variant_id: POUCH, quantity: 2 }, { [BASE]: 10 });
  await deductOrderStock(admin, ORDER);
  expect(wrote("sale")).toEqual([[HOME, -2]]);
  expect(wrote("assemble")).toEqual([[HOME, 2], [BASE, -2]]);
  await restockOrderItem(admin, ORDER, "line-1", 1);
  expect(wrote("receive")).toEqual([[HOME, 1]]);
  expect([onHand(HOME), onHand(BASE)]).toEqual([1, 8]);
});
