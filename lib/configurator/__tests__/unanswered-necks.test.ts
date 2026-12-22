import { describe, expect, it } from "vitest";

import { addPiece, mirrorSection, mixAfterTierChange, movePiece, setMadeOf, unansweredNecks, unansweredNecksReason } from "@/lib/configurator/staff-assist";
import { asSuggestions, type PillowPlacement } from "@/lib/spatial-fillings/core";

const items = [
  { id: 60, name: "6D+", subtype: null, size: "S", category: "filling" },
  { id: 67, name: "6D", subtype: null, size: "S", category: "filling" },
  { id: 62, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories" },
];
const neck = (slot: number, over: Partial<PillowPlacement> = {}): PillowPlacement => ({
  section: "center",
  subSection: "middle",
  slot,
  itemId: 62,
  row: 0,
  ...over,
});
const loose: PillowPlacement = { section: "left", subSection: "front", slot: 1, itemId: 67 };

describe("the neck supports still to be answered", () => {
  it("names each one with its place and the recipe's filling, and nothing once all are answered", () => {
    const mix = [loose, ...asSuggestions([neck(1, { madeOfItemId: 60 })]), neck(1, { section: "right" })];
    expect(unansweredNecks(mix, items).map((n) => [n.name, n.where, n.suggested?.id])).toEqual([
      ["Neck M", "center middle", 60],
      ["Neck M", "right middle", undefined],
    ]);
    expect(unansweredNecksReason(unansweredNecks(mix, items))).toBe(
      "Choose the filling of Neck M (center middle) and Neck M (right middle) to save.",
    );
    const one = setMadeOf(mix, { section: "center", subSection: "middle", slot: 1 }, 60);
    expect(unansweredNecksReason(unansweredNecks(one, items))).toBe("Choose the filling of Neck M (right middle) to save.");
    const both = setMadeOf(one, { section: "right", subSection: "middle", slot: 1 }, 67);
    expect(unansweredNecks(both, items)).toEqual([]);
    expect(unansweredNecksReason([])).toBeNull();
  });

  it("tells two in one place apart", () => {
    expect(unansweredNecks([neck(1), neck(2)], items).map((n) => n.where)).toEqual(["center middle, 1 of 2", "center middle, 2 of 2"]);
    expect(unansweredNecks([neck(1, { madeOfItemId: 60 }), neck(2)], items).map((n) => n.where)).toEqual(["center middle, 2 of 2"]);
  });

  it("offers no suggestion that cannot be picked", () => {
    expect(unansweredNecks([neck(1, { suggestedMadeOfItemId: 999 })], items)[0].suggested).toBeUndefined();
    expect(unansweredNecks([neck(1, { suggestedMadeOfItemId: 62 })], items)[0].suggested).toBeUndefined();
  });

  it("an answer and a suggestion survive a move, a copy to the other side, a new piece and a tier change", () => {
    const start = [neck(1, { section: "left", suggestedMadeOfItemId: 60 }), neck(2, { section: "left", madeOfItemId: 67 })];
    const kept = (mix: PillowPlacement[]) =>
      mix.filter((p) => p.itemId === 62).map((p) => [p.madeOfItemId ?? null, p.suggestedMadeOfItemId ?? null]).sort();
    const both = kept(start);
    const moved = movePiece(start, { section: "left", subSection: "middle", slot: 1 }, { cell: { section: "center", subSection: "front" } });
    if (!moved.ok) throw new Error(moved.error);
    expect(kept(moved.placements)).toEqual(both);
    const added = addPiece(start, { section: "left", subSection: "middle" }, 67);
    if (!added.ok) throw new Error(added.error);
    expect(kept(added.placements)).toEqual(both);
    expect(kept(mirrorSection(start, "left"))).toEqual([...both, ...both].sort());
    const tier = mixAfterTierChange({ size: "M", tier: "basic" }, { size: "M", tier: "premium" }, start, () => true)!;
    expect(kept(tier.placements)).toEqual(both);
  });
});
