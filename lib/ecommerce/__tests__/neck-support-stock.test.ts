import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const { deductOrderStock } = await import("@/lib/ecommerce/order-stock");
const { restockOrderItem } = await import("@/lib/ecommerce/restock-order");
const { orderLinesCosts } = await import("@/lib/ecommerce/order-line-cost");
const { validateFullConfig } = await import("@/lib/shop/customization-inventory");

type Row = Record<string, unknown>;
const admin = f.fakeAdmin as never;

const ORDER = "00000000-0000-4000-8000-0000000000a1";
const RESULT = "00000000-0000-4000-8000-0000000000c1";
const PILLOW = "00000000-0000-4000-8000-0000000000b1";
const NECK = 62;
const FILL = 60;
const OTHER = 55;
const COVER = 1;

const line = (item_id: number, quantity: number, made_of_item_id?: number) => ({
  item_id,
  quantity,
  ...(made_of_item_id ? { made_of_item_id } : {}),
});

const resultLine = (fillings: Row[], quantity = 1): Row => ({
  variant_id: null,
  quantity,
  customization_snapshot: {
    result_id: RESULT,
    product_type: "pillow",
    build_lines: [
      { ...line(COVER, 1), role: "composed", category: "cover", name: "Cover" },
      ...fillings.map((l) => ({ ...l, role: "filling", category: "filling", name: "x" })),
    ],
  },
});
const staffLine = (fillings: Row[], quantity = 1): Row => ({
  variant_id: PILLOW,
  quantity,
  customization_id: "cfg-1",
  customization_snapshot: { source: "staff_order", product_type: "pillow", pillow_product_id: 3, config_lines: [], filling_lines: fillings },
});
const shopLine = (): Row => ({ variant_id: PILLOW, quantity: 1 });

function seed(orderLine: Row, ledger: Row[] = []) {
  f.resetDb({
    orders: [{ id: ORDER, status: "confirmed", inventory_deducted_at: null, needs_attention: false }],
    order_items: [{ id: "line-1", order_id: ORDER, kind: "goods", returned_quantity: 0, ...orderLine }],
    product_variants: [
      { id: PILLOW, pillow_product_id: 3, item_id: null, track_inventory: true, stock_quantity: 0, option1: "M", cost_price: 99 },
    ],
    pillow_products: [{ id: 3, size: "M", kind: "premium", default_filling_template_id: 7 }],
    bom_lines: [{ product_id: 3, item_id: COVER, quantity: 1 }],
    bom_templates: [{ id: 7, kind: "pillow" }],
    filling_template_placements: [
      { template_id: 7, item_id: OTHER, made_of_item_id: null },
      { template_id: 7, item_id: NECK, made_of_item_id: FILL },
    ],
    bom_template_lines: [],
    items: [
      { id: COVER, category: "cover", name: "Cover", subtype: null, size: "M" },
      { id: OTHER, category: "filling", name: "3D", subtype: null, size: "S" },
      { id: FILL, category: "filling", name: "6D", subtype: null, size: "S" },
      { id: NECK, category: "accessories", name: "Cervical Neck Support", subtype: null, size: "M" },
    ],
    item_prices: [
      { item_id: COVER, cost_price: 12 },
      { item_id: OTHER, cost_price: 2.5 },
      { item_id: FILL, cost_price: 1.6 },
      { item_id: NECK, cost_price: 4 },
    ],
    inventory_balances: [
      { item_id: COVER, on_hand: 5 },
      { item_id: OTHER, on_hand: 5 },
      { item_id: FILL, on_hand: 3 },
      { item_id: NECK, on_hand: 0 },
    ],
    inventory_transactions: ledger,
  });
}

const moved = (reason: string) =>
  f
    .rows("inventory_transactions")
    .filter((t) => t.reason === reason)
    .map((t) => [t.item_id, t.quantity_signed]);
const timeline = () => f.rows("order_timeline").map((t) => t.message);
const NOT_CHOSEN = "Neck support M: filling not chosen. No filling was taken from stock.";

async function unitCost(orderLine: Row) {
  const variant = f.rows("product_variants")[0];
  const [cost] = await orderLinesCosts(admin, [{ ...orderLine, variant } as never]);
  return cost.unit_cost;
}

describe("stock taken for a Neck support", () => {
  describe.each([
    ["a Result", resultLine],
    ["a Staff order build", staffLine],
  ])("in %s", (_name, make) => {
    it("takes one pouch of the chosen filling and nothing of the Neck support", async () => {
      seed(make([line(OTHER, 2), line(NECK, 1, FILL)]));
      expect(await deductOrderStock(admin, ORDER)).toBe("deducted");
      expect(moved("sale").sort()).toEqual([[COVER, -1], [OTHER, -2], [FILL, -1]].sort());
      expect(timeline()).toEqual([]);
    });

    it("takes each one's own filling when two differ, times the pillows sold", async () => {
      seed(make([line(NECK, 1, FILL), line(NECK, 1, OTHER)], 2));
      await deductOrderStock(admin, ORDER);
      expect(moved("sale").sort()).toEqual([[COVER, -2], [FILL, -2], [OTHER, -2]].sort());
    });

    it("not chosen: takes the rest, nothing for it, and the timeline says so without flagging the Order", async () => {
      seed(make([line(OTHER, 2), line(NECK, 1)]));
      expect(await deductOrderStock(admin, ORDER)).toBe("deducted");
      expect(moved("sale").sort()).toEqual([[COVER, -1], [OTHER, -2]].sort());
      expect(timeline()).toEqual([NOT_CHOSEN]);
      expect(f.row("orders", ORDER)!.needs_attention).toBe(false);
      expect(await deductOrderStock(admin, ORDER)).toBe("already_deducted");
      expect(timeline()).toHaveLength(1);
    });
  });

  it("says on a Result's row what the pouch was made into, and keeps its role", async () => {
    seed(resultLine([line(NECK, 1, FILL)]));
    await deductOrderStock(admin, ORDER);
    expect(f.rows("inventory_transactions").find((t) => t.item_id === FILL)!.metadata).toEqual({
      order_id: ORDER,
      result_id: RESULT,
      role: "filling",
      made_into_item_id: NECK,
    });
    expect(f.rows("inventory_transactions").find((t) => t.item_id === COVER)!.metadata).toEqual({
      order_id: ORDER,
      result_id: RESULT,
      role: "composed",
    });
  });

  it("totals each stock Item right, a row per role, when the product's own recipe lists a Neck support too", async () => {
    const ofRole = (role: string, l: Row) => ({ ...l, role, category: "x", name: "x" });
    seed(resultLine([]));
    const snapshot = f.rows("order_items")[0].customization_snapshot as Row;
    snapshot.build_lines = [
      ofRole("composed", line(NECK, 1)),
      ofRole("composed", line(FILL, 2)),
      ofRole("filling", line(NECK, 1, FILL)),
      ofRole("filling", line(FILL, 3)),
    ];
    await deductOrderStock(admin, ORDER);
    const rows = f.rows("inventory_transactions").map((t) => [t.item_id, (t.metadata as Row).role, t.quantity_signed]);
    expect(rows).toEqual([[FILL, "composed", -2], [FILL, "filling", -1], [FILL, "filling", -3]]);
  });

  it.each([
    ["its own choice cleared, so nothing", shopLine, [[COVER, -1], [OTHER, -1]]],
    ["Staff's choice, one pouch", () => staffLine([line(NECK, 1, FILL)]), [[COVER, -1], [FILL, -1]]],
  ])("a pillow whose recipe and default template both hold one takes %s", async (_name, make, expected) => {
    seed(make());
    f.rows("bom_lines").push({ product_id: 3, item_id: NECK, quantity: 1 });
    await deductOrderStock(admin, ORDER);
    expect(moved("sale").sort()).toEqual([...expected].sort());
  });

  it("a failed timeline write does not undo or fail the sale", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    seed(resultLine([line(OTHER, 1), line(NECK, 1)]));
    f.db.faults.push({ table: "order_timeline", op: "insert", error: { code: "XX000", message: "down" } });
    expect(await deductOrderStock(admin, ORDER)).toBe("deducted");
    expect(moved("sale")).toContainEqual([OTHER, -1]);
  });

  describe("a shop pillow sold with its default recipe, whose own choice is only a suggestion", () => {
    beforeEach(() => seed(shopLine()));

    it("takes no pouch for the Neck support, and says so", async () => {
      await deductOrderStock(admin, ORDER);
      expect(moved("sale").sort()).toEqual([[COVER, -1], [OTHER, -1]].sort());
      expect(timeline()).toEqual([NOT_CHOSEN]);
    });

    it("costs the Neck support's own cost only", async () => {
      expect(await unitCost(shopLine())).toBe(12 + 2.5 + 4);
    });

    it("can be bought with no Neck supports and none of the suggested filling on hand", async () => {
      f.rows("inventory_balances").find((b) => b.item_id === FILL)!.on_hand = 0;
      expect((await validateFullConfig(3, [], [], 1)).shortages).toEqual([]);
    });
  });
});

describe("the cost of a Neck support", () => {
  it.each([
    ["no Neck support", [line(OTHER, 1)], 12 + 2.5],
    ["one made of 6D S", [line(NECK, 1, FILL)], 12 + 5.6],
    ["two made of different fillings", [line(NECK, 1, FILL), line(NECK, 1, OTHER)], 12 + 5.6 + 6.5],
    ["one not chosen", [line(NECK, 1)], 12 + 4],
  ])("%s", async (_name, fillings, cost) => {
    seed(staffLine(fillings));
    expect(await unitCost(staffLine(fillings))).toBeCloseTo(cost, 5);
  });
});

describe("restock", () => {
  const sale = (item_id: number, quantity_signed: number, extra: Row = {}) => ({
    item_id,
    quantity_signed,
    reason: "sale",
    metadata: { order_id: ORDER, ...extra },
  });
  const ofResult = { result_id: RESULT };

  it("a Result sold before this puts back the fillings it took, and nothing on the Neck support", async () => {
    seed(resultLine([line(OTHER, 2), line(NECK, 1)]), [
      sale(COVER, -1, ofResult),
      sale(OTHER, -2, ofResult),
      sale(NECK, -1, ofResult),
    ]);
    await restockOrderItem(admin, ORDER, "line-1", 1);
    expect(moved("receive").sort()).toEqual([[COVER, 1], [OTHER, 2]].sort());
  });

  it.each([
    ["a Result", resultLine],
    ["a Staff order build", staffLine],
  ])("%s sold after puts back the chosen filling", async (_name, make) => {
    seed(make([line(OTHER, 2), line(NECK, 1, FILL)]));
    await deductOrderStock(admin, ORDER);
    await restockOrderItem(admin, ORDER, "line-1", 1);
    expect(moved("receive").sort()).toEqual([[COVER, 1], [OTHER, 2], [FILL, 1]].sort());
  });

  const totals = (reason: string) => {
    const byItem = new Map<unknown, number>();
    for (const [id, qty] of moved(reason)) byItem.set(id, (byItem.get(id) ?? 0) + Number(qty));
    return Object.fromEntries(byItem);
  };

  describe.each([
    ["a Result", resultLine],
    ["a Staff order build", staffLine],
  ])("%s sold after puts back exactly the Items it took", (_name, make) => {
    it.each([
      ["two made of different fillings", [line(NECK, 1, FILL), line(NECK, 1, OTHER)], { [COVER]: 1, [FILL]: 1, [OTHER]: 1 }],
      ["one made of a filling also placed loose", [line(FILL, 3), line(NECK, 1, FILL)], { [COVER]: 1, [FILL]: 4 }],
    ])("%s", async (_case, fillings, perPillow) => {
      const times = (n: number) => Object.fromEntries(Object.entries(perPillow).map(([id, qty]) => [id, qty * n]));
      seed(make(fillings, 2));
      await deductOrderStock(admin, ORDER);
      expect(totals("sale")).toEqual(times(-2));
      await restockOrderItem(admin, ORDER, "line-1", 1);
      expect(totals("receive")).toEqual(times(1));
      await restockOrderItem(admin, ORDER, "line-1", 1);
      expect(totals("receive")).toEqual(times(2));
    });
  });

  it("a Staff order build sold before this, with nothing recorded, puts back its fillings only", async () => {
    seed(staffLine([line(OTHER, 2), line(NECK, 1)]), [sale(COVER, -1), sale(OTHER, -2), sale(NECK, -1)]);
    await restockOrderItem(admin, ORDER, "line-1", 1);
    expect(moved("receive").sort()).toEqual([[COVER, 1], [OTHER, 2]].sort());
  });

  it("a filling recorded while stock still went by the Neck support is not put back: it never left", async () => {
    seed(staffLine([line(OTHER, 2), line(NECK, 1, FILL)]), [sale(COVER, -1), sale(OTHER, -2), sale(NECK, -1)]);
    await restockOrderItem(admin, ORDER, "line-1", 1);
    expect(moved("receive").sort()).toEqual([[COVER, 1], [OTHER, 2]].sort());
  });
});
