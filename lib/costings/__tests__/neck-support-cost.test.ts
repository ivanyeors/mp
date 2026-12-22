import { describe, expect, it, vi } from "vitest";
import { buildCostOptions, componentsCostCents, costParts, withRetiredCosts } from "../build-costs";
import { derivePackList, pieceCost } from "@/lib/spatial-fillings/core";

vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});
const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const { orderLinesCosts } = await import("@/lib/ecommerce/order-line-cost");

const COVER = 1;
const THREE_D = 55;
const SIX_D = 60;
const UNPRICED = 61;
const NECK = 62;

const DOLLARS: Record<number, number> = { [COVER]: 12, [THREE_D]: 2.5, [SIX_D]: 1.6, [NECK]: 4 };
const costByItem = new Map<number, number | null>([
  ...Object.entries(DOLLARS).map(([id, cost]): [number, number] => [Number(id), Math.round(cost * 100)]),
  [UNPRICED, null],
]);

type Placed = { item_id: number; made_of_item_id: number | null };
const loose = { item_id: THREE_D, made_of_item_id: null };
const neck = (made_of_item_id: number | null): Placed => ({ item_id: NECK, made_of_item_id });

function costings(placements: Placed[], allowNeckSupport = true, costs: ReadonlyMap<number, number | null> = costByItem) {
  return buildCostOptions({
    baseComponents: [{ itemId: COVER, quantity: 1 }],
    templates: [
      {
        id: 1,
        name: "Recipe",
        pack: derivePackList(placements, []).map((l) => ({
          itemId: l.item_id,
          madeOfItemId: l.made_of_item_id,
          count: l.count,
        })),
      },
    ],
    defaultTemplateId: null,
    costByItem: costs,
    neckSupportItemIds: new Set([NECK]),
    earPadMsrpByItem: new Map(),
    allowNeckSupport,
  }).options[0];
}

const PREMIUM_M = { id: "v", pillow_product_id: 3, item_id: null, track_inventory: true, stock_quantity: 0, option1: "M", cost_price: 99 };

async function orderCogs(placements: Placed[]) {
  f.resetDb({
    pillow_products: [{ id: 3, size: "M", kind: "premium", default_filling_template_id: null }],
    bom_lines: [{ product_id: 3, item_id: COVER, quantity: 1 }],
    items: [
      { id: COVER, category: "cover", name: "Cover", subtype: null, size: "M" },
      { id: THREE_D, category: "filling", name: "3D", subtype: null, size: "S" },
      { id: SIX_D, category: "filling", name: "6D", subtype: null, size: "S" },
      { id: UNPRICED, category: "filling", name: "6D+", subtype: null, size: "S" },
      { id: NECK, category: "accessories", name: "Cervical Neck Support", subtype: null, size: "M" },
    ],
    item_prices: Object.entries(DOLLARS).map(([id, cost_price]) => ({ item_id: Number(id), cost_price })),
  });
  const filling_lines = derivePackList(placements, []).map(({ count, ...l }) => ({ ...l, quantity: count }));
  const [cost] = await orderLinesCosts(f.fakeAdmin as never, [
    {
      variant: PREMIUM_M as never,
      quantity: 1,
      customization_id: "cfg-1",
      customization_snapshot: { source: "staff_order", product_type: "pillow", pillow_product_id: 3, config_lines: [], filling_lines },
    },
  ]);
  return cost.unit_cost;
}

describe("a Neck support's cost in Costings", () => {
  it.each([
    { name: "no neck", placements: [loose, loose], cents: 1700, uncosted: [], notChosen: false },
    { name: "one neck made of a filling", placements: [loose, loose, neck(SIX_D)], cents: 2260, uncosted: [], notChosen: false },
    { name: "two necks, different fillings", placements: [loose, loose, neck(SIX_D), neck(THREE_D)], cents: 2910, uncosted: [], notChosen: false },
    { name: "one neck, none chosen", placements: [loose, loose, neck(null)], cents: 2100, uncosted: [], notChosen: true },
    { name: "a filling with no price row", placements: [loose, loose, neck(UNPRICED)], cents: 2100, uncosted: [UNPRICED], notChosen: false },
  ])("is what the Order's COGS is: $name", async ({ placements, cents, uncosted, notChosen }) => {
    const option = costings(placements);
    expect(option.buildCents).toBe(cents);
    expect(option.uncostedItemIds).toEqual(uncosted);
    expect(option.neckFillingNotChosen).toBe(notChosen);
    expect(await orderCogs(placements)).toBe(option.buildCents / 100);
  });

  it.each([
    { name: "a retired filling inside a neck", placements: [loose, neck(SIX_D)], retired: SIX_D, cents: 2010 },
    { name: "a retired loose filling", placements: [loose, neck(SIX_D)], retired: THREE_D, cents: 2010 },
  ])("is what the Order's COGS is: $name", async ({ placements, retired, cents }) => {
    const active = new Map([...costByItem].filter(([id]) => id !== retired));
    const option = costings(placements, true, withRetiredCosts(active, [{ id: retired, costCents: costByItem.get(retired)! }]));
    expect(option).toMatchObject({ buildCents: cents, uncostedItemIds: [] });
    expect(await orderCogs(placements)).toBe(cents / 100);
  });

  it("keeps the price being edited for an Item that is active again", () => {
    expect(withRetiredCosts(new Map([[SIX_D, 200]]), [{ id: SIX_D, costCents: 160 }]).get(SIX_D)).toBe(200);
  });

  it("is the neck's own cost plus the filling's: 4 + 1.60 = 5.60", () => {
    expect(costings([neck(SIX_D)]).fillingCents).toBe(560);
    expect(pieceCost({ item_id: NECK, made_of_item_id: SIX_D }, new Map([[NECK, 400], [SIX_D, 160]]))).toBe(560);
  });

  it("differs between two recipes by exactly the two fillings' costs", () => {
    expect(costings([neck(THREE_D)]).buildCents - costings([neck(SIX_D)]).buildCents).toBe(250 - 160);
  });

  it("with none chosen costs 4 and carries the note, and is not uncosted", () => {
    expect(costings([neck(null)])).toMatchObject({ fillingCents: 400, neckFillingNotChosen: true, uncostedItemIds: [] });
  });

  it("is left out of a basic pillow, its filling and its note too", () => {
    expect(costings([loose, neck(SIX_D)], false)).toMatchObject({
      neckSupport: "left_out",
      fillingCents: 250,
      pieces: 1,
      lines: [{ itemId: THREE_D, quantity: 1 }],
    });
    expect(costings([loose, neck(null)], false).neckFillingNotChosen).toBe(false);
  });

  it("names whichever of the two has no cost, and still counts the other", () => {
    const line = [{ itemId: NECK, madeOfItemId: SIX_D, quantity: 2 }];
    expect(componentsCostCents(line, new Map([[NECK, 400], [SIX_D, null]]))).toEqual({ cents: 800, uncostedItemIds: [SIX_D] });
    expect(componentsCostCents(line, new Map([[NECK, null], [SIX_D, 160]]))).toEqual({ cents: 320, uncostedItemIds: [NECK] });
  });

  it("splits into parts that add up to it", () => {
    const parts = costParts({ itemId: NECK, madeOfItemId: SIX_D }, costByItem);
    expect(parts).toEqual([{ itemId: NECK, cents: 400 }, { itemId: SIX_D, cents: 160 }]);
    expect(costParts({ itemId: NECK }, costByItem)).toEqual([{ itemId: NECK, cents: 400 }]);
  });
});
