import { describe, it, expect } from "vitest";
import {
  accessoryFitsProduct,
  addonMatchRank,
  addonsForAnswers,
  addonCategoryAllowed,
  addonLinesAtCustomerFinish,
  addonLinesOf,
  addonTotals,
  keepOfferedAddons,
  parseAddonQuantities,
  staffExtraAddons,
  staffSparesKeptAtFinish,
  suggestAddons,
} from "@/lib/results/addons";
import { addonDisplayRows } from "@/lib/results/addon-display-rows";

const prices = new Map([
  [1, { msrp: 20, currency: "SGD" }],
  [2, { msrp: 22, currency: "SGD" }],
  [3, { msrp: 18, currency: "SGD" }],
  [4, { msrp: 15, currency: "SGD" }],
  [5, { msrp: 12, currency: "SGD" }],
  [6, { msrp: 30, currency: "SGD" }],
  [7, { msrp: 25, currency: "SGD" }],
]);

const catalog = [
  { id: 1, name: "Cervical Neck Support", size: null },
  { id: 2, name: "Cervical Neck Support", size: "M" },
  { id: 3, name: "Travel Pouch", size: "XS" },
  { id: 4, name: "Bolster Sleeve", size: "BOLSTER" },
  { id: 5, name: "Bolster Sleeve", size: "medium" },
  { id: 6, name: "Knee Support", size: "S" },
  { id: 7, name: "Bolster Tie", size: "long" },
];

describe("accessoryFitsProduct", () => {
  it("keeps one-size and matching pillow size; drops other sizes and bolster tags", () => {
    expect(accessoryFitsProduct({ size: null }, "pillow", "M")).toBe(true);
    expect(accessoryFitsProduct({ size: "M" }, "pillow", "M")).toBe(true);
    expect(accessoryFitsProduct({ size: "XS" }, "pillow", "M")).toBe(false);
    expect(accessoryFitsProduct({ size: "BOLSTER" }, "pillow", "M")).toBe(false);
    expect(accessoryFitsProduct({ size: "medium" }, "pillow", "M")).toBe(false);
  });

  it("keeps bolster length / BOLSTER only; drops pillow sizes and one-size", () => {
    expect(accessoryFitsProduct({ size: "BOLSTER" }, "bolster", "medium")).toBe(true);
    expect(accessoryFitsProduct({ size: "medium" }, "bolster", "medium")).toBe(true);
    expect(accessoryFitsProduct({ size: "M" }, "bolster", "medium")).toBe(false);
    expect(accessoryFitsProduct({ size: "long" }, "bolster", "medium")).toBe(false);
    expect(accessoryFitsProduct({ size: null }, "bolster", "medium")).toBe(false);
    expect(accessoryFitsProduct({ size: "XS" }, "bolster", "medium")).toBe(false);
  });
});

describe("suggestAddons", () => {
  it("suggests pillow add-ons sized to the recommendation (prefers exact size)", () => {
    const addons = suggestAddons(catalog, prices, { productType: "pillow", sizeKey: "M" });
    expect(addons.map((a) => a.name).sort()).toEqual(["Cervical Neck Support"]);
    expect(addons.find((a) => a.name === "Cervical Neck Support")?.item_id).toBe(2);
    expect(addons.find((a) => a.name === "Cervical Neck Support")?.msrp).toBe(22);
    expect(addons.some((a) => a.name === "Travel Pouch")).toBe(false);
    expect(addons.some((a) => a.name.includes("Bolster"))).toBe(false);
  });

  it("suggests bolster add-ons for length, not pillow one-size accessories", () => {
    const addons = suggestAddons(catalog, prices, {
      productType: "bolster",
      sizeKey: "medium",
    });
    expect(addons.map((a) => a.name).sort()).toEqual(["Bolster Sleeve"]);
    expect(addons.find((a) => a.name === "Bolster Sleeve")?.item_id).toBe(5);
    expect(addons.some((a) => a.name === "Cervical Neck Support")).toBe(false);
    expect(addons.some((a) => a.name === "Travel Pouch")).toBe(false);
  });

  it("ranks exact length above BOLSTER", () => {
    expect(addonMatchRank({ size: "medium" }, "bolster", "medium")).toBeGreaterThan(
      addonMatchRank({ size: "BOLSTER" }, "bolster", "medium"),
    );
  });
});

describe("addonsForAnswers", () => {
  const offered = [
    { item_id: 62, name: "Cervical Neck Support" },
    { item_id: 41, name: "Ear Comfort Pad" },
    { item_id: 93, name: "Slope Mattress" },
  ];

  it("offers the Ear Comfort Pad on a yes to ear discomfort", () => {
    expect(addonsForAnswers(offered, { earDiscomfortSideSleep: "yes" })).toEqual(offered);
  });

  it("hides it on a no or no answer, and keeps everything else", () => {
    for (const answer of ["no", "", undefined, null]) {
      expect(
        addonsForAnswers(offered, { earDiscomfortSideSleep: answer }).map((a) => a.name),
      ).toEqual(["Cervical Neck Support", "Slope Mattress"]);
    }
  });
});

describe("keepOfferedAddons", () => {
  const picked = new Set([62, 41]);

  it("keeps a sized pick while the build's size is unknown", () => {
    const unscoped = [{ item_id: 63 }, { item_id: 41 }];
    expect([...keepOfferedAddons(picked, unscoped, null)].sort()).toEqual([41, 62]);
    expect([...keepOfferedAddons(picked, unscoped, "")].sort()).toEqual([41, 62]);
  });

  it("drops picks the size-scoped list no longer offers", () => {
    expect([...keepOfferedAddons(picked, [{ item_id: 62 }, { item_id: 41 }], "M")].sort()).toEqual([
      41, 62,
    ]);
    expect([...keepOfferedAddons(picked, [{ item_id: 63 }], "L")]).toEqual([]);
  });

  it("never hands back the caller's set", () => {
    expect(keepOfferedAddons(picked, [], null)).not.toBe(picked);
  });
});

describe("staffExtraAddons", () => {
  const parts = [
    { id: 10, name: "Satin White", size: "M", category: "cover" },
    { id: 11, name: "Satin White", size: "L", category: "cover" },
    { id: 12, name: "Fibrecool", size: "M", category: "pillow_case" },
    { id: 13, name: "Waterproof Inner", size: "M", category: "pillow_protector" },
    { id: 14, name: "6D", size: "L", category: "filling" },
    { id: 15, name: "Camel", size: "M", category: "bolster_case" },
    { id: 16, name: "Colored", size: "Bolster", category: "bolster_case" },
    { id: 17, name: "Cotton", size: "L", category: "bolster_protector" },
    { id: 18, name: "Zip Lock Bag", size: "L", category: "packaging" },
    { id: 19, name: "Unpriced", size: "M", category: "pillow_case" },
    { id: 20, name: "Re-adjustment", size: "Service", category: "other" },
  ];
  const partPrices = new Map(
    parts.filter((p) => p.id !== 19).map((p) => [p.id, { msrp: p.id, currency: "SGD" }]),
  );

  it("offers a pillow its own size's cover, case and protector, then every filling", () => {
    const extras = staffExtraAddons(parts, partPrices, { productType: "pillow", sizeKey: "M" });
    expect(extras.map((e) => [e.group, e.name])).toEqual([
      ["Spare covers", "Satin White"],
      ["Spare pillow cases", "Fibrecool"],
      ["Spare protectors", "Waterproof Inner"],
      ["Spare fillings", "6D (L)"],
    ]);
    expect(extras[0].item_id).toBe(10);
    expect(extras[0].msrp).toBe(10);
  });

  it("offers a bolster the cases and protectors of its length, never a pillow part", () => {
    const extras = staffExtraAddons(parts, partPrices, { productType: "bolster", sizeKey: "medium" });
    expect(extras.map((e) => e.item_id)).toEqual([15, 16, 14]);
    const long = staffExtraAddons(parts, partPrices, { productType: "bolster", sizeKey: "long" });
    expect(long.map((e) => e.item_id)).toEqual([16, 17, 14]);
  });

  it("offers only fillings until the size is known", () => {
    const extras = staffExtraAddons(parts, partPrices, { productType: "pillow", sizeKey: null });
    expect(extras.map((e) => e.item_id)).toEqual([14]);
  });
});

describe("addonCategoryAllowed", () => {
  it("lets only Staff sell a filling, case or protector as an add-on", () => {
    for (const cat of ["filling", "pillow_case", "bolster_case", "case", "pillow_protector", "bolster_protector", "protector"]) {
      expect(addonCategoryAllowed(cat, { staff: false })).toBe(false);
      expect(addonCategoryAllowed(cat, { staff: true })).toBe(true);
    }
    expect(addonCategoryAllowed("accessories", { staff: false })).toBe(true);
    expect(addonCategoryAllowed("", { staff: true })).toBe(false);
    expect(addonCategoryAllowed(undefined, { staff: true })).toBe(false);
  });
});

describe("add-on quantities", () => {
  it("prices and sends each selected add-on at its quantity, one when none is set", () => {
    const selected = new Set([1, 2]);
    const quantities = { 1: 3, 5: 4 };
    expect(addonLinesOf(selected, quantities)).toEqual([
      { item_id: 1, quantity: 3 },
      { item_id: 2, quantity: 1 },
    ]);
    const priced = [
      { item_id: 1, name: "Pad", msrp: 20 },
      { item_id: 2, name: "Case", msrp: 22 },
      { item_id: 5, name: "Cover", msrp: 12 },
    ];
    expect(addonTotals(priced, selected, quantities)).toEqual({ gross: 82, off: 0, tooMuch: null });
    const discounts = { 1: { kind: "amount" as const, value: 15 }, 2: { kind: "percent" as const, value: 100 }, 5: { kind: "percent" as const, value: 50 } };
    expect(addonTotals(priced, selected, quantities, discounts)).toEqual({ gross: 82, off: 37, tooMuch: null });
    expect(addonLinesOf(selected, quantities, discounts)[0]).toEqual({ item_id: 1, quantity: 3, discount: discounts[1] });
    expect(addonTotals(priced, selected, quantities, { 2: { kind: "amount", value: 23 } })).toEqual({ gross: 82, off: 0, tooMuch: "Case" });
  });

  it("keeps a quantity between 1 and 20 and drops what is not a quantity", () => {
    expect(addonLinesOf([1], { 1: 99 })).toEqual([{ item_id: 1, quantity: 20 }]);
    expect(addonLinesOf([1], { 1: 0 })).toEqual([{ item_id: 1, quantity: 1 }]);
    expect(parseAddonQuantities({ 1: 2, 2: "3", x: 4, 3: 50 })).toEqual({ 1: 2, 3: 20 });
    expect(parseAddonQuantities(null)).toEqual({});
  });
});

describe("addonLinesAtCustomerFinish", () => {
  const categories = new Map([
    [1, "accessories"],
    [2, "accessories"],
    [3, "pillow_case"],
    [4, "filling"],
    [5, "cover"],
  ]);

  it("keeps the spares Staff saved and takes the customer's own choice of accessories", () => {
    const stored = [
      { item_id: 1, quantity: 1 },
      { item_id: 3, quantity: 2 },
      { item_id: 4, quantity: 5 },
      { item_id: 5, quantity: 1 },
    ];
    const sent = [{ item_id: 2, quantity: 1 }];
    expect(addonLinesAtCustomerFinish(stored, sent, categories)).toEqual([
      { item_id: 2, quantity: 1 },
      { item_id: 3, quantity: 2 },
      { item_id: 4, quantity: 5 },
      { item_id: 5, quantity: 1 },
    ]);
  });

  it("drops a stored line whose Item is gone, and never doubles a line", () => {
    const stored = [
      { item_id: 99, quantity: 1 },
      { item_id: 5, quantity: 3 },
    ];
    expect(addonLinesAtCustomerFinish(stored, [{ item_id: 5, quantity: 1 }], categories)).toEqual([
      { item_id: 5, quantity: 1 },
    ]);
  });
});

describe("staffSparesKeptAtFinish", () => {
  const items = [
    { id: 1, name: "Ear Comfort Pad", category: "accessories", msrp: 20 },
    { id: 2, name: "Satin White", category: "pillow_case", msrp: 46 },
    { id: 3, name: "Unpriced filling", category: "filling", msrp: null },
  ];

  it("shows the customer the spares Staff saved, with what they cost", () => {
    const kept = staffSparesKeptAtFinish(
      [
        { item_id: 1, quantity: 1 },
        { item_id: 2, quantity: 3 },
        { item_id: 3, quantity: 2 },
        { item_id: 9, quantity: 1 },
      ],
      items,
    );
    expect(kept).toEqual([{ item_id: 2, name: "Satin White", quantity: 3, msrp: 46 }]);
    const given = { kind: "percent" as const, value: 50 };
    expect(staffSparesKeptAtFinish([{ item_id: 2, quantity: 3, discount: given }], items)).toEqual([{ ...kept[0], discount: given }]);
  });
});

describe("addonDisplayRows", () => {
  const items = [
    { id: 2, name: "Satin White", msrp: 46 },
    { id: 3, name: "Unpriced filling", msrp: null },
    { id: 4, name: "Ear Comfort Pad", msrp: "20.50" },
  ];

  it("lists each sold line with its quantity and MSRP × quantity", () => {
    expect(
      addonDisplayRows(
        [
          { item_id: 2, quantity: 3 },
          { item_id: 4, quantity: 1 },
        ],
        items,
      ),
    ).toEqual([
      { item_id: 2, name: "Satin White", quantity: 3, amount: 138, net: 138, discount: null },
      { item_id: 4, name: "Ear Comfort Pad", quantity: 1, amount: 20.5, net: 20.5, discount: null },
    ]);
  });

  it("still lists a line whose Item is gone or has no MSRP, without an amount", () => {
    expect(
      addonDisplayRows(
        [
          { item_id: 9, quantity: 2 },
          { item_id: 3, quantity: 4 },
        ],
        items,
      ),
    ).toEqual([
      { item_id: 9, name: "Item #9", quantity: 2, amount: null, net: null, discount: null },
      { item_id: 3, name: "Unpriced filling", quantity: 4, amount: null, net: null, discount: null },
    ]);
  });

  it("shows what Staff took off a line beside its list price, capped at the line", () => {
    expect(
      addonDisplayRows(
        [
          { item_id: 2, quantity: 2, discount: { kind: "percent", value: 25 } },
          { item_id: 4, quantity: 1, discount: { kind: "amount", value: 30 } },
        ],
        items,
      ).map((r) => [r.amount, r.net, r.discount]),
    ).toEqual([
      [92, 69, "25% off"],
      [20.5, 0, "SGD 20.50 off"],
    ]);
  });

  it("treats a line saved without a quantity as one", () => {
    expect(addonDisplayRows([{ item_id: 2 }], items)).toEqual([
      { item_id: 2, name: "Satin White", quantity: 1, amount: 46, net: 46, discount: null },
    ]);
  });

  it("has no rows for empty or malformed addon_lines", () => {
    expect(addonDisplayRows(null, items)).toEqual([]);
    expect(addonDisplayRows([], items)).toEqual([]);
    expect(addonDisplayRows({ item_id: 2, quantity: 1 }, items)).toEqual([]);
    expect(addonDisplayRows("[]", items)).toEqual([]);
    expect(addonDisplayRows([null, 5, { item_id: "x" }, { item_id: -1, quantity: 2 }], items)).toEqual([]);
  });
});
