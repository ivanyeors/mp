import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async () => ({ permissions: new Set(["inventory-edit", "costings-edit"]) })),
}));
vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const actions = await import("../actions");

const NECK = 62;
const EAR_PAD = 41;
const BASE = 67;
const FOLD = 73;
const SALE = "00000000-0000-4000-8000-0000000000d2";
const NOT_COUNTED = /made from fillings, so its own stock isn't counted/;
const NOT_ALONE = /no longer sold on its own/;

beforeEach(() =>
  f.resetDb({
    items: [
      { id: EAR_PAD, category: "accessories", name: "Ear Comfort Pad", size: null, is_active: true },
      { id: NECK, category: "accessories", name: "Cervical Neck Support", size: "M", is_active: true },
      { id: BASE, category: "filling", name: "6D", size: "S", is_active: true },
      { id: FOLD, category: "filling", name: "6D Fold", size: "S", alteration_of_item_id: BASE, is_active: true },
    ],
    inventory_balances: [{ item_id: BASE, on_hand: 10 }],
  }),
);

const ledger = () => f.rows("inventory_transactions").map((t) => [t.item_id, t.quantity_signed, t.reason]);
const written = () => f.db.log.filter((l) => l.op !== "select").map((l) => `${l.op} ${l.table}`);
const line = (itemId: number, quantity = 2) => ({ itemId, quantity });

const oneItem: Array<[string, (id: number) => Promise<unknown>, RegExp, unknown[]]> = [
  ["receiveStock", (id) => actions.receiveStock(line(id)), NOT_COUNTED, [[EAR_PAD, 2, "receive"]]],
  ["saveStockLines, in", (id) => actions.saveStockLines({ stockIn: [line(id)] }), NOT_COUNTED, [[EAR_PAD, 2, "receive"]]],
  ["saveStockLines, out", (id) => actions.saveStockLines({ stockOut: [line(id)] }), NOT_ALONE, [[EAR_PAD, -2, "sale"]]],
  ["sellPart", (id) => actions.sellPart(line(id)), NOT_ALONE, [[EAR_PAD, -2, "sale"]]],
  ["sellCart parts", (id) => actions.sellCart({ saleId: SALE, parts: [line(id)] }), NOT_ALONE, [[EAR_PAD, -2, "sale"]]],
];

describe("one Item's stock", () => {
  it.each(oneItem)("%s refuses a Neck support and moves an Ear Comfort Pad", async (_name, run, error, moved) => {
    await expect(run(NECK)).rejects.toThrow(error);
    expect(written()).toEqual([]);
    await run(EAR_PAD);
    expect(ledger()).toEqual(moved);
  });

  it("setThreshold refuses a Neck support and sets one on an Ear Comfort Pad", async () => {
    await expect(actions.setThreshold(NECK, 5)).rejects.toThrow(NOT_COUNTED);
    expect(written()).toEqual([]);
    await actions.setThreshold(EAR_PAD, 5);
    expect(f.rows("item_thresholds")).toMatchObject([{ item_id: EAR_PAD, min_level: 5 }]);
  });
});

describe("a save of several lines that includes a Neck support is refused whole", () => {
  it.each<[string, () => Promise<unknown>]>([
    ["Stock in, after another line", () => actions.saveStockLines({ stockIn: [line(EAR_PAD), line(NECK)] })],
    ["Stock out, after another line", () => actions.saveStockLines({ stockOut: [line(EAR_PAD), line(NECK)] })],
    ["Stock out beside a Stock in", () => actions.saveStockLines({ stockIn: [line(EAR_PAD)], stockOut: [line(NECK)] })],
    ["the Stock out drawer", () => actions.sellCart({ saleId: SALE, parts: [line(EAR_PAD), line(NECK)] })],
  ])("%s", async (_name, run) => {
    await expect(run()).rejects.toThrow(/Cervical Neck Support/);
    expect(written()).toEqual([]);
  });
});

describe("a save of several lines without one", () => {
  it("stocks a base filling in before converting from it, then takes the Stock out", async () => {
    await actions.saveStockLines({ stockIn: [line(FOLD, 4), line(BASE, 3)], stockOut: [line(EAR_PAD, 1)] });
    expect(ledger()).toEqual([
      [BASE, 3, "receive"],
      [FOLD, 4, "assemble"],
      [BASE, -4, "assemble"],
      [EAR_PAD, -1, "sale"],
    ]);
    expect(written()).toEqual(["insert inventory_transactions"]);
    expect(f.rows("inventory_transactions").map((t) => t.metadata)).toEqual([
      {},
      { converted_from_item_id: BASE },
      { converted_to_item_id: FOLD },
      {},
    ]);
  });

  it("writes nothing when a later line converts more than the base and its stock in hold", async () => {
    f.rows("inventory_balances")[0].on_hand = 2;
    await expect(actions.saveStockLines({ stockIn: [line(BASE, 3), line(FOLD, 6)] })).rejects.toThrow(
      "Only 5 of the base filling on hand, so 6 can't be converted.",
    );
    expect(written()).toEqual([]);
    await actions.saveStockLines({ stockIn: [line(BASE, 3), line(FOLD, 5)] });
    expect(ledger()).toEqual([[BASE, 3, "receive"], [FOLD, 5, "assemble"], [BASE, -5, "assemble"]]);
  });

  it("counts what an earlier conversion in the same save took from the base", async () => {
    f.rows("items").push({ id: 72, category: "filling", name: "6D Corner", size: "S", alteration_of_item_id: BASE, is_active: true });
    await expect(actions.saveStockLines({ stockIn: [line(FOLD, 6), line(72, 5)] })).rejects.toThrow("Only 4 of the base filling");
    expect(written()).toEqual([]);
  });

  it("writes nothing when one line is an Item that does not exist", async () => {
    await expect(actions.saveStockLines({ stockIn: [line(EAR_PAD), line(999)] })).rejects.toThrow("Item not found");
    expect(written()).toEqual([]);
  });
});

describe("addInventoryItem", () => {
  const add = (name: string, initialStock: number) =>
    actions.addInventoryItem({ category: "accessories", name, size: "XL", initialStock });

  it("refuses opening stock on a Neck support before the Item is made", async () => {
    await expect(add("Cervical Neck Support", 5)).rejects.toThrow(NOT_COUNTED);
    expect(written()).toEqual([]);
  });

  it("adds a Neck support with no stock, and another accessory with some", async () => {
    await add("Cervical Neck Support", 0);
    expect(ledger()).toEqual([]);
    await add("Ear Comfort Pad", 5);
    expect(ledger()).toMatchObject([[expect.anything(), 5, "receive"]]);
  });

  it("writes no clearing row when it brings back a deleted Neck support", async () => {
    f.rows("items").push({ id: 99, category: "accessories", name: "Cervical Neck Support", size: "XL", is_active: false });
    f.rows("inventory_balances").push({ item_id: 99, on_hand: 7 });
    f.db.faults.push({ table: "items", op: "insert", error: { code: "23505", message: "duplicate key" } });
    await add("Cervical Neck Support", 0);
    expect(f.row("items", 99)).toMatchObject({ is_active: true });
    expect(ledger()).toEqual([]);
  });
});
