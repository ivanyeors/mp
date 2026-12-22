import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let variantError: { message: string } | null = null;

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const error = table === "product_variants" ? variantError : null;
      const chain = {
        select: () => chain,
        eq(col: string, val: unknown) {
          rows = rows.filter((r) => r[col] === val);
          return chain;
        },
        in(col: string, vals: unknown[]) {
          rows = rows.filter((r) => vals.includes(r[col]));
          return chain;
        },
        single: async () => ({ data: rows[0] ?? null, error: null }),
        then: (done: (v: unknown) => unknown) =>
          Promise.resolve({ data: error ? null : rows, error }).then(done),
      };
      return chain;
    },
  }),
}));

import { getAvailableComponents } from "@/lib/shop/customization-inventory";

const RECIPE = 2;
const LISTED = 31;
const DRAFT = 95;
const NOT_PUSHED = 200;
const SIZE_SWITCHED_OFF = 201;
const CASE_NOT_PUSHED = 300;

const item = (id: number, category: string, size = "S") => ({
  id,
  category,
  size,
  subtype: null,
  name: `Item ${id}`,
  is_active: true,
});
const variant = (item_id: number, status: string, is_active = true) => ({
  item_id,
  is_active,
  products: { status, product_type: "accessory" },
});

const offeredCovers = async () => (await getAvailableComponents(1)).covers.map((c) => c.item_id);

beforeEach(() => {
  variantError = null;
  tables = {
    pillow_products: [{ id: 1, size: "S", kind: "basic" }],
    bom_lines: [{ product_id: 1, item_id: RECIPE, quantity: 1 }],
    items: [
      item(RECIPE, "cover"),
      item(LISTED, "cover"),
      item(DRAFT, "cover"),
      item(NOT_PUSHED, "cover"),
      item(SIZE_SWITCHED_OFF, "cover"),
      item(CASE_NOT_PUSHED, "pillow_case"),
    ],
    product_variants: [
      variant(LISTED, "active"),
      variant(DRAFT, "draft"),
      variant(SIZE_SWITCHED_OFF, "active", false),
    ],
  };
});

describe("covers offered in the pillow configurator", () => {
  it("offers the recipe's cover and listed covers, not draft, unpushed or switched-off ones", async () => {
    expect(await offeredCovers()).toEqual([RECIPE, LISTED]);
  });

  it("offers a cover once its product is switched on", async () => {
    tables.product_variants = [...tables.product_variants!, variant(NOT_PUSHED, "active")];
    expect(await offeredCovers()).toContain(NOT_PUSHED);
  });

  it("still offers a case that was never pushed", async () => {
    const { cases } = await getAvailableComponents(1);
    expect(cases.map((c) => c.item_id)).toEqual([CASE_NOT_PUSHED]);
  });

  it("does not treat a failed listing lookup as nothing listed", async () => {
    variantError = { message: "boom" };
    await expect(getAvailableComponents(1)).rejects.toThrow("boom");
  });
});
