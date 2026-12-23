import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admin", () => ({ assertAdmin: vi.fn(async () => ({ permissions: new Set(["inventory-edit"]) })) }));
vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const { saveStockLines, sellCart, sellPart } = await import("../actions");

const SALE = "00000000-0000-4000-8000-0000000000e4";
const BOX = 50;
const BASE = 67;
const FOLD = 73;
const HOME = 110;
const NECK = 62;
const START = new Map([[BOX, 20], [BASE, 5], [FOLD, 2]]);

beforeEach(() =>
  f.resetDb({
    items: [
      { id: BOX, category: "packaging", name: "Box", size: "M", is_active: true },
      { id: BASE, category: "filling", name: "6D", size: "S", is_active: true },
      { id: FOLD, category: "filling", name: "6D Fold", size: "S", alteration_of_item_id: BASE, is_active: true },
      { id: HOME, category: "filling", name: "6D Home", size: "S", alteration_of_item_id: BASE, is_active: true },
      { id: NECK, category: "accessories", name: "Cervical Neck Support", size: "M", is_active: true },
    ],
    inventory_balances: [...START].map(([item_id, on_hand]) => ({ item_id, on_hand })),
    bom_templates: [
      { id: 15, kind: "pillow", key: "M", role: "warehouse", name: "Linen M" },
      { id: 7, kind: "pillow", key: "M", role: "filling", name: "Side sleeper" },
    ],
    bom_template_keys: [{ template_id: 7, key: "M" }],
    bom_template_lines: [{ template_id: 15, item_id: BOX, quantity: 1 }],
    filling_template_placements: [HOME, BASE, BASE].map((item_id) => ({ template_id: 7, item_id, made_of_item_id: null })),
  }),
);

const ledger = () => f.rows("inventory_transactions");
const moves = () => ledger().map((t) => [t.item_id, t.quantity_signed, t.reason]);
const left = (itemId: number) =>
  ledger().reduce((sum, t) => (t.item_id === itemId ? sum + Number(t.quantity_signed) : sum), START.get(itemId) ?? 0);
const writes = () => f.db.log.filter((l) => l.op !== "select").map((l) => `${l.op} ${l.table}`);
const metadata = (itemId: number) => ledger().filter((t) => t.item_id === itemId).map((t) => t.metadata);
const build = (quantity: number) => ({ templateId: 15, fillingTemplateId: 7, quantity });

function saleLineItemClashes(rows: ReadonlyArray<Record<string, unknown>>) {
  const seen = new Set<string>();
  return rows.filter(({ item_id, metadata: m }) => {
    const { sale_id, sale_line } = m as Record<string, unknown>;
    if (sale_id == null || sale_line == null) return false;
    const key = [sale_id, sale_line, item_id].join();
    return seen.has(key) || !seen.add(key);
  });
}

describe("a loose Stock out of an altered filling", () => {
  it("with none of its own, sells it and makes it from the base in one insert", async () => {
    await sellPart({ itemId: HOME, quantity: 1 });
    expect(moves()).toEqual([[HOME, -1, "sale"], [HOME, 1, "assemble"], [BASE, -1, "assemble"]]);
    expect(writes()).toEqual(["insert inventory_transactions"]);
    expect([left(HOME), left(BASE)]).toEqual([0, 4]);
    expect(metadata(HOME)).toEqual([{}, { converted_from_item_id: BASE, made_when_used: true }]);
    expect(metadata(BASE)).toEqual([{ converted_to_item_id: HOME, made_when_used: true }]);
  });

  it("takes only its own count while that is enough", async () => {
    await sellPart({ itemId: FOLD, quantity: 2 });
    expect(moves()).toEqual([[FOLD, -2, "sale"]]);
  });

  it("shares one base between two altered fillings in a save", async () => {
    await saveStockLines({ stockOut: [{ itemId: FOLD, quantity: 3 }, { itemId: HOME, quantity: 2 }] });
    expect([left(FOLD), left(HOME), left(BASE)]).toEqual([0, 0, 2]);
    expect(writes()).toEqual(["insert inventory_transactions"]);
  });

  it("counts the same altered filling on two lines once", async () => {
    await saveStockLines({ stockOut: [{ itemId: FOLD, quantity: 2 }, { itemId: FOLD, quantity: 2 }] });
    expect([left(FOLD), left(BASE)]).toEqual([0, 3]);
  });

  it("uses what the same save stocks in, on top of what was on hand", async () => {
    await saveStockLines({ stockIn: [{ itemId: FOLD, quantity: 1 }], stockOut: [{ itemId: FOLD, quantity: 4 }] });
    expect(moves()).toEqual([
      [FOLD, 1, "assemble"],
      [BASE, -1, "assemble"],
      [FOLD, -4, "sale"],
      [FOLD, 1, "assemble"],
      [BASE, -1, "assemble"],
    ]);
    expect([left(FOLD), left(BASE)]).toEqual([0, 3]);
  });

  it("does not repair a count that was already below zero", async () => {
    f.rows("inventory_balances").push({ item_id: HOME, on_hand: -3 });
    await sellPart({ itemId: HOME, quantity: 1 });
    expect(moves()).toEqual([[HOME, -1, "sale"], [HOME, 1, "assemble"], [BASE, -1, "assemble"]]);
  });
});

describe("Stock out from a recipe holding 1 altered filling and 2 of its base", () => {
  it("for 2 pillows, takes 6 from the base and leaves the altered filling at zero", async () => {
    await expect(sellCart({ saleId: SALE, builds: [build(2)] })).resolves.toEqual({ ok: true, alreadySold: false });
    expect(moves()).toEqual([
      [BOX, -2, "sale"],
      [BASE, -4, "sale"],
      [HOME, -2, "sale"],
      [HOME, 2, "assemble"],
      [BASE, -2, "assemble"],
    ]);
    expect([left(HOME), left(BASE)]).toEqual([0, -1]);
    expect(writes()).toEqual(["insert inventory_transactions"]);
    expect(saleLineItemClashes(ledger())).toEqual([]);
    expect(metadata(HOME)[1]).toEqual({ sale_id: SALE, converted_from_item_id: BASE, made_when_used: true });
  });

  it("fits the sale line index when the same altered filling is on two builds and a loose line", async () => {
    await sellCart({ saleId: SALE, builds: [build(1), build(1)], parts: [{ itemId: HOME, quantity: 1 }, { itemId: FOLD, quantity: 3 }] });
    expect(ledger().filter((t) => t.reason === "assemble").map((t) => [t.item_id, t.quantity_signed])).toEqual([
      [HOME, 3],
      [BASE, -3],
      [FOLD, 1],
      [BASE, -1],
    ]);
    expect([left(HOME), left(FOLD)]).toEqual([0, 0]);
    expect(saleLineItemClashes(ledger())).toEqual([]);
  });

  it("adds a Neck support made of the altered filling to the recipe's own use of it", async () => {
    f.db.tables.filling_template_placements = [
      { template_id: 7, item_id: HOME, made_of_item_id: null },
      { template_id: 7, item_id: NECK, made_of_item_id: BASE },
    ];
    await sellCart({ saleId: SALE, builds: [{ ...build(1), neckFillings: [{ itemId: NECK, madeOfItemId: HOME }] }] });
    expect(moves()).toEqual([[BOX, -1, "sale"], [HOME, -2, "sale"], [HOME, 2, "assemble"], [BASE, -2, "assemble"]]);
    expect([left(HOME), left(BASE), left(NECK)]).toEqual([0, 3, 0]);
  });

  it("sent twice, still clashes on its sale rows, so the database refuses the second insert", async () => {
    await sellCart({ saleId: SALE, parts: [{ itemId: HOME, quantity: 1 }] });
    await sellCart({ saleId: SALE, parts: [{ itemId: HOME, quantity: 1 }] });
    expect(saleLineItemClashes(ledger()).map((t) => [t.item_id, t.reason])).toEqual([[HOME, "sale"]]);
  });
});

describe("Stock in of an altered filling", () => {
  it("still converts from the base, untagged, and refuses past it", async () => {
    await expect(saveStockLines({ stockIn: [{ itemId: HOME, quantity: 6 }] })).rejects.toThrow("Only 5 of the base filling on hand");
    expect(writes()).toEqual([]);
    await saveStockLines({ stockIn: [{ itemId: HOME, quantity: 5 }] });
    expect(moves()).toEqual([[HOME, 5, "assemble"], [BASE, -5, "assemble"]]);
    expect(metadata(HOME)).toEqual([{ converted_from_item_id: BASE }]);
  });
});

it("a Neck support beside an altered filling is still refused, and nothing is written", async () => {
  const lines = [{ itemId: HOME, quantity: 1 }, { itemId: NECK, quantity: 1 }];
  await expect(saveStockLines({ stockOut: lines })).rejects.toThrow(/Cervical Neck Support/);
  await expect(sellCart({ saleId: SALE, parts: lines })).rejects.toThrow(/Cervical Neck Support/);
  expect(writes()).toEqual([]);
});
