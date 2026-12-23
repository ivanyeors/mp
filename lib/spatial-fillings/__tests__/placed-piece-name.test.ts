import { describe, expect, it } from "vitest";

import { addPiece, movePiece, setMadeOf } from "@/lib/configurator/staff-assist";
import { fillingItemsToSunburst, fillingsOnly, placedPieceName, placedPieceText } from "../filling-groups";

const items = [
  { id: 60, name: "6D+", subtype: null, size: "S", category: "filling" },
  { id: 90, name: "6D+ (soft)", subtype: null, size: "S", category: "filling" },
  { id: 62, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories" },
  { id: 41, name: "Ear Comfort Pad", subtype: null, size: null, category: "accessories" },
];

describe("placedPieceName", () => {
  it("names a Neck support by its filling, and says when none is chosen", () => {
    expect(placedPieceText(placedPieceName(items, { itemId: 62, madeOfItemId: 60 }))).toBe("Neck M · 6D+ S");
    expect(placedPieceName(items, { itemId: 62 })).toEqual({ name: "Neck M", notChosen: true });
    expect(placedPieceText(placedPieceName(items, { itemId: 62 }))).toBe("Neck M · filling not chosen");
  });

  it("a read-only surface says plain Neck M", () => {
    expect(placedPieceText(placedPieceName(items, { itemId: 62 }, { markNotChosen: false }))).toBe("Neck M");
  });

  it("never marks an ordinary filling or an Ear Comfort Pad, and survives an Item it was not given", () => {
    expect(placedPieceText(placedPieceName(items, { itemId: 60 }))).toBe("6D+ S");
    expect(placedPieceText(placedPieceName(items, { itemId: 41 }))).toBe("Ear Comfort Pad");
    expect(placedPieceText(placedPieceName(items, { itemId: 7 }))).toBe("Item #7");
    expect(placedPieceText(placedPieceName(items, { itemId: 62, madeOfItemId: 7 }))).toBe("Neck M · Item #7");
  });
});

it("fillingsOnly keeps altered fillings and drops accessories, with or without a category", () => {
  expect(fillingsOnly(items).map((i) => i.id)).toEqual([60, 90]);
  const bare = items.map(({ id, name, subtype, size }) => ({ id, name, subtype, size }));
  expect(fillingsOnly(bare).map((i) => i.id)).toEqual([60, 90]);
  expect(fillingItemsToSunburst(fillingsOnly(items))[0].children?.map((c) => c.id)).toEqual(["60", "90"]);
});

it("the choice stays with the piece when it moves, and setMadeOf changes only that piece", () => {
  const cell = { section: "center", subSection: "front" } as const;
  const one = addPiece([], cell, 62, null, 60);
  const two = one.ok ? addPiece(one.placements, cell, 62, null, 60) : one;
  if (!two.ok) throw new Error(two.error);
  const changed = setMadeOf(two.placements, { ...cell, slot: 2 }, 90);
  expect(changed.map((p) => p.madeOfItemId)).toEqual([60, 90]);
  const moved = movePiece(changed, { ...cell, slot: 2 }, { cell: { section: "left", subSection: "back" } });
  expect(moved.ok && moved.placements.find((p) => p.section === "left")?.madeOfItemId).toBe(90);
});
