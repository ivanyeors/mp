import { describe, expect, it } from "vitest";
import type { StockItem } from "../alteration-stock";
import { buildableFrom, stockOutDraws } from "../made-when-used";
import { collectLowStockCategories } from "../part-category-low-stock";

const filling = (id: number, base: number | null = null): StockItem => ({ id, category: "filling", alteration_of_item_id: base });
const BASE = filling(67);
const FOLD = filling(73, 67);
const HOME = filling(110, 67);
const COVER = 1;
const baseOf = (id: number) => (id === 73 || id === 110 ? 67 : null);
const stock = (counts: Record<number, number>) => (id: number) => counts[id] ?? 0;
const line = (item_id: number, quantity: number) => ({ item_id, quantity });

describe("stockOutDraws", () => {
  const onHand = stock({ 67: 5, 73: 2 });

  it("says what each altered filling takes and what the shared base ends at", () => {
    const draws = stockOutDraws([], [{ item: FOLD, quantity: 3 }, { item: HOME, quantity: 2 }], onHand);
    expect([...draws]).toEqual([
      [73, { baseId: 67, own: 2, made: 1, baseAfter: 2 }],
      [110, { baseId: 67, own: 0, made: 2, baseAfter: 2 }],
    ]);
  });

  it("says nothing while its own count is enough", () => {
    expect(stockOutDraws([], [{ item: FOLD, quantity: 2 }], onHand).size).toBe(0);
  });

  it("counts the save's Stock in, its conversions and the base's own Stock out", () => {
    const draws = stockOutDraws(
      [{ item: BASE, quantity: 4 }, { item: FOLD, quantity: 1 }],
      [{ item: FOLD, quantity: 5 }, { item: BASE, quantity: 1 }],
      onHand,
    );
    expect([...draws]).toEqual([[73, { baseId: 67, own: 3, made: 2, baseAfter: 5 }]]);
  });

  it("goes below zero when the base is short", () => {
    expect(stockOutDraws([], [{ item: HOME, quantity: 6 }], onHand).get(110)?.baseAfter).toBe(-1);
  });
});

describe("buildableFrom", () => {
  it.each([
    ["plain Items, as before", [line(1, 2), line(4, 1)], { 1: 7, 4: 9 }, 3],
    ["an altered filling at zero", [line(110, 1)], { 67: 5 }, 5],
    ["its own count before the base", [line(73, 2)], { 67: 5, 73: 2 }, 3],
    ["a base shared with its own use", [line(110, 1), line(67, 2)], { 67: 7 }, 2],
    ["a base shared by two altered fillings", [line(110, 1), line(73, 1)], { 67: 5, 73: 2 }, 3],
    ["neither", [line(110, 1)], { 67: 0 }, 0],
    ["ready-made ones with the base below zero", [line(73, 1)], { 67: -3, 73: 2 }, 2],
    ["the base's own use with the base below zero", [line(73, 1), line(67, 1)], { 67: -3, 73: 2 }, 0],
    ["an altered count below zero", [line(110, 1)], { 67: 5, 110: -4 }, 5],
    ["no lines", [], {}, 0],
  ])("%s", (_name, lines, counts, builds) => {
    expect(buildableFrom(lines, stock(counts), baseOf)).toBe(builds);
  });
});

describe("the low stock mark if a parts list ever held 1 cover and 1 altered filling at zero (Configure saves no fillings)", () => {
  const low = (baseOnHand: number) =>
    collectLowStockCategories({
      categories: ["cover", "filling"],
      boms: [[line(COVER, 1), line(110, 1)]],
      categoryOfItem: (id) => (id === COVER ? "cover" : "filling"),
      buildableFromLines: (lines) => buildableFrom(lines, stock({ [COVER]: 5, 67: baseOnHand }), baseOf),
    });

  it("is off while the base has pouches, and on for fillings when the base is out", () => {
    expect([...low(5)]).toEqual([]);
    expect([...low(0)]).toEqual(["filling"]);
  });
});
