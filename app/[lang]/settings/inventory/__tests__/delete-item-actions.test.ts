import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Answer = { data: unknown; error: { message: string } | null };

const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]> }));

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async () => ({ permissions: new Set(["inventory"]) })),
  assertAnyAdmin: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      let op: "select" | "update" | "delete" = "select";
      let payload: Row = {};
      const rows = () => (db.tables[table] ??= []);
      const run = async (): Promise<Answer> => {
        const match = (row: Row) => filters.every((test) => test(row));
        if (op === "delete") {
          db.tables[table] = rows().filter((row) => !match(row));
          return { data: null, error: null };
        }
        const hit = rows().filter(match);
        if (op === "update") hit.forEach((row) => Object.assign(row, payload));
        return { data: hit.map((row) => ({ ...row })), error: null };
      };
      const first = async (): Promise<Answer> => {
        const answer = await run();
        return { ...answer, data: (answer.data as Row[])[0] ?? null };
      };
      const q = {
        select: () => q,
        order: () => q,
        eq(column: string, value: unknown) {
          filters.push((row) => row[column] === value);
          return q;
        },
        in(column: string, values: unknown[]) {
          filters.push((row) => values.includes(row[column]));
          return q;
        },
        update(row: Row) {
          op = "update";
          payload = row;
          return q;
        },
        delete() {
          op = "delete";
          return q;
        },
        async range(from: number, to: number) {
          const answer = await run();
          return { ...answer, data: (answer.data as Row[]).slice(from, to + 1) };
        },
        maybeSingle: first,
        then: (resolve: (v: Answer) => unknown, reject: (e: unknown) => unknown) => run().then(resolve, reject),
      };
      return q;
    },
  }),
}));

const { deleteInventoryItem, listInventoryItemUses } = await import("../actions");

const ZIP = 75;
const VACUUM = 21;
const keys = (uses: { key: string }[]) => uses.map((use) => use.key);
const isActive = (id: number) => db.tables.items.find((item) => item.id === id)?.is_active;

beforeEach(() => {
  db.tables = {
    items: [
      { id: ZIP, category: "packaging", name: "Zip Lock Bag", size: "S", is_active: true },
      { id: VACUUM, category: "packaging", name: "vacuum_ziplock", size: "S", is_active: true },
      { id: 30, category: "cover", name: "Spare", size: "M", is_active: true },
    ],
    item_prices: [{ item_id: 30, cost_price: 1 }],
    pillow_products: [
      { id: 6, size: "XS", kind: "premium", is_active: true },
      { id: 7, size: "S", kind: "premium", is_active: true },
    ],
    bom_lines: [
      { id: 1, product_id: 6, item_id: ZIP, quantity: 1 },
      { id: 2, product_id: 7, item_id: ZIP, quantity: 1 },
      { id: 3, product_id: 6, item_id: VACUUM, quantity: 1 },
    ],
    bolster_bom_lines: [{ id: 1, variant: "short", item_id: ZIP, quantity: 1 }],
    bom_templates: [
      { id: 15, name: "Deep Blue", key: "S", role: "warehouse", is_active: true },
      { id: 40, name: "Type-8", key: "M", role: "filling", is_active: false },
    ],
    bom_template_lines: [
      { template_id: 15, item_id: ZIP, quantity: 1 },
      { template_id: 15, item_id: VACUUM, quantity: 1 },
    ],
    filling_template_placements: [
      { template_id: 40, slot: 1, item_id: ZIP, qty: 1 },
      { template_id: 40, slot: 2, item_id: ZIP, qty: 1 },
      { template_id: 40, slot: 3, item_id: VACUUM, qty: 1 },
    ],
    bolster_template_placements: [],
    product_variants: [],
    products: [],
  };
});

describe("listing where an item is used", () => {
  it("names each pillow, bolster and template once, grouped in order", async () => {
    const { uses } = await listInventoryItemUses({ itemId: ZIP });
    expect(uses.map((use) => [use.kind, use.label, use.removable])).toEqual([
      ["pillow", "Premium XS pillow", true],
      ["pillow", "Premium S pillow", true],
      ["bolster", "Short bolster", true],
      ["warehouse_template", "Deep Blue S", true],
      ["filling_template", "Type-8 M (inactive)", true],
    ]);
  });

  it("finds nothing for an item no build uses", async () => {
    expect((await listInventoryItemUses({ itemId: 30 })).uses).toEqual([]);
  });
});

describe("deleting an item", () => {
  it("deletes an item nothing uses, as before", async () => {
    expect(await deleteInventoryItem({ itemId: 30 })).toEqual({ ok: true, removedFrom: 0 });
    expect(isActive(30)).toBe(false);
    expect(db.tables.item_prices).toEqual([]);
  });

  it("refuses an item still in use, changing nothing", async () => {
    const before = structuredClone(db.tables);
    const result = await deleteInventoryItem({ itemId: ZIP });
    expect(result.ok).toBe(false);
    expect(result.ok === false && keys(result.uses)).toEqual(["pillow:6", "pillow:7", "bolster:short", "template:15", "template:40"]);
    expect(db.tables).toEqual(before);
  });

  it("removes it from every use it was told about, then deletes it, leaving other items' lines alone", async () => {
    const { uses } = await listInventoryItemUses({ itemId: ZIP });
    expect(await deleteInventoryItem({ itemId: ZIP, removeFrom: keys(uses) })).toEqual({ ok: true, removedFrom: 5 });
    expect(isActive(ZIP)).toBe(false);
    for (const table of ["bom_lines", "bolster_bom_lines", "bom_template_lines", "filling_template_placements"]) {
      expect(db.tables[table].filter((row) => row.item_id === ZIP), table).toEqual([]);
    }
    expect(db.tables.bom_lines).toEqual([{ id: 3, product_id: 6, item_id: VACUUM, quantity: 1 }]);
    expect(db.tables.bom_template_lines).toEqual([{ template_id: 15, item_id: VACUUM, quantity: 1 }]);
    expect(db.tables.filling_template_placements).toEqual([{ template_id: 40, slot: 3, item_id: VACUUM, qty: 1 }]);
    expect(keys((await listInventoryItemUses({ itemId: VACUUM })).uses)).toEqual(["pillow:6", "template:15", "template:40"]);
  });

  it("refuses again, removing nothing, when a use appeared after the popup was shown", async () => {
    const { uses } = await listInventoryItemUses({ itemId: ZIP });
    db.tables.bom_lines.push({ id: 9, product_id: 7, item_id: ZIP, quantity: 2 });
    db.tables.pillow_products.push({ id: 8, size: "M", kind: "premium", is_active: true });
    db.tables.bom_lines.push({ id: 10, product_id: 8, item_id: ZIP, quantity: 1 });
    const before = structuredClone(db.tables);

    const result = await deleteInventoryItem({ itemId: ZIP, removeFrom: keys(uses) });
    expect(result.ok === false && keys(result.uses)).toContain("pillow:8");
    expect(db.tables).toEqual(before);
  });

  it("never removes a product and refuses while one has the item", async () => {
    db.tables.products.push({ id: "p1", slug: "full-cover", status: "draft", content: { "en-US": { title: "Full Cover" } } });
    db.tables.product_variants.push({ id: "v1", product_id: "p1", title: "S", item_id: 30, is_active: true });
    db.tables.product_variants.push({ id: "v2", product_id: "p1", title: "M", item_id: 30, is_active: false });

    const { uses } = await listInventoryItemUses({ itemId: 30 });
    expect(uses).toEqual([{ key: "product:v1", kind: "product", label: "Full Cover · S (draft)", removable: false }]);
    const result = await deleteInventoryItem({ itemId: 30, removeFrom: keys(uses) });
    expect(result.ok).toBe(false);
    expect(isActive(30)).toBe(true);
    expect(db.tables.product_variants).toHaveLength(2);
  });

  it("still says so when the item is already deleted", async () => {
    await deleteInventoryItem({ itemId: 30 });
    await expect(deleteInventoryItem({ itemId: 30 })).rejects.toThrow("Item not found or already inactive");
  });
});
