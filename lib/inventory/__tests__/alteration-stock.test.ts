import { describe, expect, it } from "vitest";
import { conversionPlan, stockInOrder, stockInRows } from "../alteration-stock";

describe("stockInRows", () => {
  it("receives a plain item as-is, regardless of any base balance", () => {
    expect(stockInRows({ id: 67, category: "filling", alteration_of_item_id: null }, 5, 0)).toEqual([
      { item_id: 67, quantity_signed: 5, reason: "receive" },
    ]);
  });

  it("converts an altered filling out of its base, netting zero pieces", () => {
    const rows = stockInRows({ id: 72, category: "filling", alteration_of_item_id: 67 }, 10, 1358);
    expect(rows).toEqual([
      { item_id: 72, quantity_signed: 10, reason: "assemble", metadata: { converted_from_item_id: 67 } },
      { item_id: 67, quantity_signed: -10, reason: "assemble", metadata: { converted_to_item_id: 72 } },
    ]);
    expect(rows.reduce((sum, r) => sum + r.quantity_signed, 0)).toBe(0);
  });

  it("allows converting exactly what the base holds", () => {
    expect(stockInRows({ id: 72, category: "filling", alteration_of_item_id: 67 }, 10, 10)).toHaveLength(2);
  });

  it("refuses to convert more than the base holds", () => {
    expect(() => stockInRows({ id: 72, category: "filling", alteration_of_item_id: 67 }, 11, 10)).toThrow(
      "Only 10 of the base filling on hand",
    );
    expect(() => stockInRows({ id: 72, category: "filling", alteration_of_item_id: 67 }, 1, -4)).toThrow(
      "Only 0 of the base filling on hand",
    );
  });

  it("ignores a stray alteration link on a non-filling item", () => {
    expect(stockInRows({ id: 9, category: "cover", alteration_of_item_id: 67 }, 2, 0)).toEqual([
      { item_id: 9, quantity_signed: 2, reason: "receive" },
    ]);
  });
});

const BASE = { id: 67, category: "filling", alteration_of_item_id: null };
const FOLD = { id: 73, category: "filling", alteration_of_item_id: 67 };
const CORNER = { id: 72, category: "filling", alteration_of_item_id: 67 };
const COVER = { id: 9, category: "cover", alteration_of_item_id: null };

describe("whole pieces only", () => {
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("refuses %s pieces", (quantity) => {
    expect(() => stockInRows(FOLD, quantity, 100)).toThrow("whole number of pieces above zero");
    expect(() => stockInRows(BASE, quantity, 100)).toThrow("whole number of pieces above zero");
  });
});

describe("stockInOrder", () => {
  it("stocks in plain items before conversions, whatever their ids", () => {
    const lines = [
      { item: CORNER, quantity: 2 },
      { item: BASE, quantity: 5 },
      { item: COVER, quantity: 1 },
      { item: FOLD, quantity: 3 },
    ];
    expect(stockInOrder(lines).map((line) => line.item.id)).toEqual([67, 9, 72, 73]);
  });
});

describe("conversionPlan", () => {
  const onHand = (balances: Record<number, number>) => (id: number) => balances[id] ?? 0;

  it("plans nothing when nothing converts", () => {
    expect(conversionPlan([{ item: BASE, quantity: 4 }], onHand({ 67: 1 })).size).toBe(0);
  });

  it("adds up every alteration of one base", () => {
    const plan = conversionPlan(
      [
        { item: FOLD, quantity: 3 },
        { item: CORNER, quantity: 2 },
      ],
      onHand({ 67: 6 }),
    );
    expect(plan.get(67)).toEqual({ baseId: 67, onHand: 6, received: 0, converting: 5, after: 1, short: false });
  });

  it("counts the base being stocked in in the same save", () => {
    const plan = conversionPlan(
      [
        { item: FOLD, quantity: 4 },
        { item: BASE, quantity: 3 },
      ],
      onHand({ 67: 1 }),
    );
    expect(plan.get(67)).toEqual({ baseId: 67, onHand: 1, received: 3, converting: 4, after: 0, short: false });
  });

  it("is short when the base and its stock in can't cover it", () => {
    const plan = conversionPlan(
      [
        { item: FOLD, quantity: 4 },
        { item: CORNER, quantity: 1 },
        { item: BASE, quantity: 3 },
      ],
      onHand({ 67: 1 }),
    );
    expect(plan.get(67)).toMatchObject({ converting: 5, after: -1, short: true });
  });
});
