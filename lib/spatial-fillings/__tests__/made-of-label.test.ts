import { describe, expect, it } from "vitest";

import { madeOfLabel, neckNames, orderLineLabel, pieceLabel } from "../filling-groups";

const NECK = { id: 62, name: "Cervical Neck Support", subtype: null, size: "M" };
const FILLING = { id: 60, name: "6D+ Small", subtype: "6D+", size: "S" };
const items = new Map([NECK, FILLING].map((i) => [i.id, i]));

describe("the short name of a placed piece (Profile, pillow sheet)", () => {
  it("names the filling inside a neck support when known, and nothing when not", () => {
    expect(pieceLabel(NECK, FILLING)).toBe("Neck M · 6D+ S");
    expect(pieceLabel(NECK)).toBe("Neck M");
    expect(pieceLabel(NECK, null)).toBe("Neck M");
  });

  it("leaves every other piece as it was", () => {
    expect(pieceLabel(FILLING)).toBe("6D+ S");
    expect(pieceLabel({ id: 41, name: "Ear Comfort Pad", subtype: null, size: null })).toBe("Ear Comfort Pad");
  });
});

describe("the names a sale keeps", () => {
  it("keeps the neck support's size and its filling's name, for a neck support only", () => {
    expect(neckNames({ item_id: 62, made_of_item_id: 60 }, items)).toEqual({ name: "Cervical Neck Support (M)", made_of_name: "6D+ S" });
    expect(neckNames({ item_id: 62 }, items)).toEqual({ name: "Cervical Neck Support (M)" });
    expect(neckNames({ item_id: 62, made_of_item_id: 999 }, items)).toEqual({ name: "Cervical Neck Support (M)" });
    expect(neckNames({ item_id: 60 }, items)).toEqual({});
    expect(neckNames({ item_id: 999 }, items)).toEqual({});
  });

  it("does not repeat a size the name already holds", () => {
    const named = new Map([[62, { ...NECK, name: "Cervical Neck Support (M)" }]]);
    expect(neckNames({ item_id: 62 }, named)).toEqual({ name: "Cervical Neck Support (M)" });
  });
});

describe("an Order line as Staff read it", () => {
  it("says what a neck support is made of, or that nobody chose", () => {
    const line = { item_id: 62, name: "Cervical Neck Support (M)" };
    expect(orderLineLabel({ ...line, made_of_item_id: 60, made_of_name: "6D+ S" }, true)).toBe("Cervical Neck Support (M), made of 6D+ S");
    expect(orderLineLabel(line, true)).toBe("Cervical Neck Support (M), filling not chosen");
    expect(orderLineLabel({ ...line, made_of_item_id: 60 }, true)).toBe("Cervical Neck Support (M), made of Item #60");
  });

  it("only names one bought on its own, and any other Item", () => {
    expect(orderLineLabel({ item_id: 62, name: "Cervical Neck Support" }, false)).toBe("Cervical Neck Support");
    expect(orderLineLabel({ item_id: 60, name: "6D+ S" }, true)).toBe("6D+ S");
    expect(orderLineLabel({ item_id: 7 }, true)).toBe("Item #7");
  });
});

describe("a line as the customer reads it", () => {
  it("names a known filling, and otherwise reads as it always did", () => {
    expect(madeOfLabel({ name: "Cervical Neck Support (M)", made_of_name: "6D+ S" }, "Cervical Neck Support")).toBe("Cervical Neck Support (M), made of 6D+ S");
    expect(madeOfLabel({ name: "Cervical Neck Support (M)" }, "Cervical Neck Support")).toBe("Cervical Neck Support");
  });
});
