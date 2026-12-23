import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admin", () => ({ assertAdmin: vi.fn(async () => ({ permissions: new Set(["inventory-edit"]) })) }));
vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const { sellCart } = await import("../actions");

const SALE = "00000000-0000-4000-8000-0000000000d1";
const BOX = 50;
const COVER = 1;
const FILL = 60;
const OTHER = 55;
const NECK = 62;
const RETIRED = 56;

beforeEach(() =>
  f.resetDb({
    bom_templates: [
      { id: 15, kind: "pillow", key: "M", role: "warehouse", name: "Linen M" },
      { id: 7, kind: "pillow", key: "M", role: "filling", name: "Side sleeper" },
    ],
    bom_template_keys: [{ template_id: 7, key: "M" }],
    bom_template_lines: [{ template_id: 15, item_id: BOX, quantity: 1 }],
    filling_template_placements: [
      ...[1, 2, 3].map(() => ({ template_id: 7, item_id: FILL, made_of_item_id: null })),
      { template_id: 7, item_id: NECK, made_of_item_id: FILL },
    ],
    items: [
      { id: BOX, category: "packaging", name: "Box", size: "M", is_active: true },
      { id: COVER, category: "cover", name: "Cover", size: "M", is_active: true },
      { id: FILL, category: "filling", name: "6D", size: "S", is_active: true },
      { id: OTHER, category: "filling", name: "3D", size: "S", is_active: true },
      { id: RETIRED, category: "filling", name: "5D", size: "S", is_active: false },
      { id: NECK, category: "accessories", name: "Cervical Neck Support", size: "M", is_active: true },
    ],
  }),
);

const sell = (neckFillings?: Array<{ itemId: number; madeOfItemId: number }>, quantity = 1) =>
  sellCart({ saleId: SALE, builds: [{ templateId: 15, fillingTemplateId: 7, quantity, ...(neckFillings ? { neckFillings } : {}) }] });
const rows = () => f.rows("inventory_transactions").map((t) => [t.item_id, t.quantity_signed]);

describe("Stock out of a recipe holding 3 of a filling and one Neck support", () => {
  it("answered with that filling, writes one row of 4 on it and none on the Neck support", async () => {
    await sell([{ itemId: NECK, madeOfItemId: FILL }]);
    expect(rows()).toEqual([[BOX, -1], [FILL, -4]]);
  });

  it("takes the answer, not the recipe's suggestion, for each pillow sold", async () => {
    await sell([{ itemId: NECK, madeOfItemId: OTHER }], 2);
    expect(rows()).toEqual([[BOX, -2], [FILL, -6], [OTHER, -2]]);
  });

  it.each([
    ["no answer", undefined, /Choose which filling the Cervical Neck Support is made of/],
    ["an answer for another size", [{ itemId: 63, madeOfItemId: FILL }], /Choose which filling/],
    ["more answers than Neck supports", [1, 2].map(() => ({ itemId: NECK, madeOfItemId: FILL })), /don't match this filling mix/],
    ["one made of a cover", [{ itemId: NECK, madeOfItemId: COVER }], /must be made of a filling/],
    ["one made of a retired filling", [{ itemId: NECK, madeOfItemId: RETIRED }], /That filling is retired/],
    ["one made of an unknown Item", [{ itemId: NECK, madeOfItemId: 999 }], /Unknown item_id: 999/],
  ])("with %s, is refused and writes nothing", async (_name, answers, error) => {
    await expect(sell(answers)).rejects.toThrow(error);
    expect(rows()).toEqual([]);
  });

  it("asks once for each of two of the same size", async () => {
    f.rows("filling_template_placements").push({ template_id: 7, item_id: NECK, made_of_item_id: FILL });
    await expect(sell([{ itemId: NECK, madeOfItemId: FILL }])).rejects.toThrow(/Choose which filling/);
    await sell([{ itemId: NECK, madeOfItemId: FILL }, { itemId: NECK, madeOfItemId: OTHER }]);
    expect(rows()).toEqual([[BOX, -1], [FILL, -4], [OTHER, -1]]);
  });
});
