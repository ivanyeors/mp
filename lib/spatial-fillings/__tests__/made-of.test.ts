import { describe, expect, it } from "vitest";

import {
  asSuggestions,
  derivePackList,
  draftRowsToPillowPlacements,
  fingerprintPlacements,
  flattenToPackList,
  pillowPlacementsToDraftRows,
  pillowPlacementsToRows,
  placementKind,
  placementsExactMatch,
  rowsToPillowPlacements,
  sameMix,
  stockItemId,
  validateBolsterPlacements,
  validatePillowPlacements,
  type PillowPlacement,
  type PillowPlacementRow,
} from "@/lib/spatial-fillings";

const NECK = { XS: 66, S: 61, M: 62, L: 63 } as const;
const EAR_PAD = 80;
const COVER = 9;
const FILLING_A = 60;
const FILLING_B = 67;

const kinds = new Map<number, string>([
  ...Object.values(NECK).map((id): [number, string] => [
    id,
    placementKind({ category: "accessories", name: "Cervical Neck Support" }),
  ]),
  [EAR_PAD, placementKind({ category: "accessories", name: "Ear Comfort Pad" })],
  [COVER, "cover"],
  [FILLING_A, "filling"],
  [FILLING_B, "filling"],
]);

const at = (slot: number, itemId: number, madeOfItemId?: number): PillowPlacement => ({
  section: "center",
  subSection: "middle",
  slot,
  itemId,
  ...(madeOfItemId === undefined ? {} : { madeOfItemId }),
});

describe("a recipe's filling on a customer's pillow", () => {
  const recipe = [at(1, FILLING_B), at(2, NECK.M, FILLING_A), at(3, NECK.S)];

  it("becomes a suggestion, and no answer is sent", () => {
    const loaded = asSuggestions(recipe);
    expect(loaded).toEqual([at(1, FILLING_B), { ...at(2, NECK.M), suggestedMadeOfItemId: FILLING_A }, at(3, NECK.S)]);
    const rows = pillowPlacementsToRows(loaded);
    expect(rows.map((r) => r.made_of_item_id)).toEqual([null, null, null]);
    expect(JSON.stringify(rows)).not.toContain(String(FILLING_A));
    expect(validatePillowPlacements(loaded, kinds, { requireNeckFilling: true }).ok).toBe(false);
  });

  it("is kept in a draft, apart from the answer", () => {
    const mix = [...asSuggestions([at(2, NECK.M, FILLING_A)]), { ...at(3, NECK.M, FILLING_B), suggestedMadeOfItemId: FILLING_A }];
    const stored = JSON.parse(JSON.stringify(pillowPlacementsToDraftRows(mix)));
    expect(draftRowsToPillowPlacements(stored)).toEqual(mix);
    expect(draftRowsToPillowPlacements(pillowPlacementsToRows([at(3, NECK.S)]))).toEqual([at(3, NECK.S)]);
  });
});

describe("sameMix", () => {
  it("sees a change of filling alone, which placementsExactMatch does not", () => {
    const a = [at(1, NECK.M, FILLING_A), at(2, FILLING_B)];
    const b = [at(1, NECK.M, FILLING_B), at(2, FILLING_B)];
    expect(placementsExactMatch(a, b)).toBe(true);
    expect(sameMix(a, b)).toBe(false);
    expect(sameMix(a, [at(1, NECK.M), at(2, FILLING_B)])).toBe(false);
    expect(sameMix(a, [at(2, NECK.M, FILLING_A), at(1, FILLING_B)])).toBe(true);
    expect(sameMix(a, [at(1, NECK.M, FILLING_A), at(2, FILLING_A)])).toBe(false);
  });

  it("does not count a suggestion", () => {
    expect(sameMix(asSuggestions([at(1, NECK.M, FILLING_A)]), [at(1, NECK.M)])).toBe(true);
  });
});

describe("made_of_item_id through the row mappers", () => {
  const row = (made_of_item_id: number | null): PillowPlacementRow => ({
    section: "center",
    sub_section: "middle",
    slot: 1,
    item_id: NECK.M,
    row_index: 2,
    insert_order: 3,
    offset_x_mm: 12,
    offset_y_mm: -4,
    made_of_item_id,
  });

  it("keeps the choice from rows to placements and back", () => {
    const [placement] = rowsToPillowPlacements([row(FILLING_A)]);
    expect(placement).toMatchObject({ itemId: NECK.M, madeOfItemId: FILLING_A });
    expect(pillowPlacementsToRows([placement])).toEqual([row(FILLING_A)]);
  });

  it("reads a row without one, or with null, as not chosen and writes null", () => {
    const without = row(null);
    delete without.made_of_item_id;
    for (const source of [without, row(null)]) {
      const [placement] = rowsToPillowPlacements([source]);
      expect(placement).not.toHaveProperty("madeOfItemId");
      expect(pillowPlacementsToRows([placement])).toEqual([row(null)]);
    }
  });
});

describe("pack list by Item and Made of", () => {
  const packs = (placements: PillowPlacement[]) => [
    flattenToPackList(placements),
    derivePackList(pillowPlacementsToRows(placements), []),
  ];

  it("lists two M neck supports made of different fillings as two lines", () => {
    for (const pack of packs([at(1, NECK.M, FILLING_B), at(2, NECK.M, FILLING_A)])) {
      expect(pack).toEqual([
        { item_id: NECK.M, made_of_item_id: FILLING_A, count: 1 },
        { item_id: NECK.M, made_of_item_id: FILLING_B, count: 1 },
      ]);
    }
  });

  it("lists two made of the same filling as a single line of 2", () => {
    for (const pack of packs([at(1, NECK.M, FILLING_A), at(2, NECK.M, FILLING_A)])) {
      expect(pack).toEqual([{ item_id: NECK.M, made_of_item_id: FILLING_A, count: 2 }]);
    }
  });

  it("keeps one not chosen, and loose pouches of the same filling, on their own lines", () => {
    for (const pack of packs([at(1, NECK.M, FILLING_A), at(2, NECK.M), at(3, FILLING_A)])) {
      expect(pack).toEqual([
        { item_id: FILLING_A, count: 1 },
        { item_id: NECK.M, count: 1 },
        { item_id: NECK.M, made_of_item_id: FILLING_A, count: 1 },
      ]);
    }
  });
});

describe("a recipe with no choice", () => {
  const rows: PillowPlacementRow[] = [
    { section: "left", sub_section: "front", slot: 1, item_id: 60 },
    { section: "left", sub_section: "front", slot: 2, item_id: 67, row_index: 1 },
    { section: "center", sub_section: "middle", slot: 1, item_id: 62, insert_order: 1 },
    { section: "center", sub_section: "middle", slot: 2, item_id: 60, offset_x_mm: 12 },
    { section: "right", sub_section: "front", slot: 1, item_id: 60 },
    { section: "right", sub_section: "front", slot: 2, item_id: 67 },
  ];
  const RECORDED_ON_92ED607 = {
    packList: '[{"item_id":60,"count":3},{"item_id":62,"count":1},{"item_id":67,"count":2}]',
    fingerprint: "d5828b9083041f24890c03df5ffd72af9e7a19a998e6880387b8087e06fd0300",
  };

  it.each([
    ["no column", rows],
    ["a null column", rows.map((r) => ({ ...r, made_of_item_id: null }))],
  ])("gives the same pack list and fingerprint as before: %s", (_label, source) => {
    const placements = rowsToPillowPlacements(source);
    expect(JSON.stringify(derivePackList(source, []))).toBe(RECORDED_ON_92ED607.packList);
    expect(JSON.stringify(flattenToPackList(placements))).toBe(RECORDED_ON_92ED607.packList);
    expect(fingerprintPlacements(placements)).toBe(RECORDED_ON_92ED607.fingerprint);
  });
});

describe("the filling inside a neck support is not part of the recipe", () => {
  const recipe = (madeOf?: number) => [at(1, FILLING_A), at(2, NECK.M, madeOf), at(3, FILLING_B)];
  const variants = [
    ["filling A", recipe(FILLING_A)],
    ["filling B", recipe(FILLING_B)],
    ["not chosen", recipe()],
  ] as const;
  const pairs = variants.flatMap(([a, left], i) =>
    variants.slice(i + 1).map(([b, right]) => [a, b, left, right] as const),
  );

  it.each(pairs)("%s and %s give the same fingerprint", (_a, _b, left, right) => {
    expect(left).not.toEqual(right);
    expect(fingerprintPlacements(left)).toBe(fingerprintPlacements(right));
  });

  it.each(pairs)("%s and %s are an exact match", (_a, _b, left, right) => {
    expect(placementsExactMatch(left, right)).toBe(true);
  });
});

describe("validatePillowPlacements: made of", () => {
  const sizes = Object.entries(NECK);
  const NOT_CHOSEN = "Choose which filling the Cervical Neck Support is made of.";

  it.each(sizes)("accepts a neck support %s made of a filling", (_size, id) => {
    for (const requireNeckFilling of [false, true]) {
      expect(validatePillowPlacements([at(1, id, FILLING_A)], kinds, { requireNeckFilling })).toEqual({ ok: true });
    }
  });

  it.each([
    ["a filling", FILLING_B],
    ["an Ear Comfort Pad", EAR_PAD],
  ])("refuses a choice on %s", (_label, id) => {
    expect(validatePillowPlacements([at(1, id)], kinds)).toEqual({ ok: true });
    expect(validatePillowPlacements([at(1, id, FILLING_A)], kinds)).toEqual({
      ok: false,
      error: `Only a Cervical Neck Support can be made of a filling (rejected item_id: ${id})`,
    });
  });

  it.each([
    ["a cover", COVER],
    ["an Ear Comfort Pad", EAR_PAD],
    ["another neck support", NECK.S],
  ])("refuses a neck support made of %s", (_label, madeOf) => {
    expect(validatePillowPlacements([at(1, NECK.M, madeOf)], kinds)).toEqual({
      ok: false,
      error: `A Cervical Neck Support must be made of a filling (rejected item_id: ${madeOf})`,
    });
  });

  it("refuses a neck support made of an Item that does not exist", () => {
    expect(validatePillowPlacements([at(1, NECK.M, 999)], kinds)).toEqual({
      ok: false,
      error: "Unknown item_id: 999",
    });
  });

  it.each(sizes)("refuses a neck support %s with none chosen only when asked to", (_size, id) => {
    expect(validatePillowPlacements([at(1, id)], kinds)).toEqual({ ok: true });
    expect(validatePillowPlacements([at(1, id)], kinds, { tier: "premium" })).toEqual({ ok: true });
    expect(validatePillowPlacements([at(1, id)], kinds, { requireNeckFilling: true })).toEqual({
      ok: false,
      error: NOT_CHOSEN,
    });
  });

  it("asks nothing of other pieces, and finds the one neck support with none chosen", () => {
    const others = [at(1, FILLING_A), at(2, EAR_PAD), at(3, NECK.M, FILLING_B)];
    expect(validatePillowPlacements(others, kinds, { requireNeckFilling: true })).toEqual({ ok: true });
    expect(validatePillowPlacements([...others, at(4, NECK.M)], kinds, { requireNeckFilling: true })).toEqual({
      ok: false,
      error: NOT_CHOSEN,
    });
  });

  it("leaves the bolster as it was: no neck support", () => {
    expect(validateBolsterPlacements([{ slot: 1, itemId: NECK.M }], kinds)).toEqual({
      ok: false,
      error: "A Cervical Neck Support is for premium pillows only",
    });
  });
});

describe("stockItemId", () => {
  it("is the filling once chosen, else the Item itself", () => {
    expect(stockItemId({ item_id: NECK.M, made_of_item_id: FILLING_A })).toBe(FILLING_A);
    expect(stockItemId({ item_id: NECK.M, made_of_item_id: null })).toBe(NECK.M);
    expect(stockItemId({ item_id: FILLING_B })).toBe(FILLING_B);
  });
});
