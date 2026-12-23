// @vitest-environment jsdom
import { press, settle, until } from "@/components/block-editor/__tests__/dom";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { PillowPlacement } from "@/lib/spatial-fillings/core";
import { NeckFillingAnswers } from "../neck-filling-answers";

const items = [
  { id: 60, name: "6D+", subtype: null, size: "S", category: "filling" },
  { id: 67, name: "6D", subtype: null, size: "S", category: "filling" },
  { id: 41, name: "Ear Comfort Pad", subtype: null, size: "M", category: "accessories" },
  { id: 62, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories" },
];
const neck = (slot: number, over: Partial<PillowPlacement> = {}): PillowPlacement => ({
  section: "center",
  subSection: "middle",
  slot,
  itemId: 62,
  ...over,
});

let root: Root;
const seen: { mix: PillowPlacement[] } = { mix: [] };
function Host({ initial, editable }: { initial: PillowPlacement[]; editable: boolean }) {
  const [placements, setPlacements] = useState(initial);
  const change = (next: PillowPlacement[]) => {
    seen.mix = next;
    setPlacements(next);
  };
  return <NeckFillingAnswers placements={placements} onPlacementsChange={editable ? change : undefined} items={items} />;
}
const mount = (initial: PillowPlacement[], editable = true) => {
  seen.mix = initial;
  return act(async () => root.render(<Host initial={initial} editable={editable} />));
};
const buttons = () => [...document.querySelectorAll("[data-neck-filling-answers] button")];
const labels = () => buttons().map((b) => b.textContent?.trim()).filter(Boolean);
const click = async (el: Element | undefined) => {
  if (!el) throw new Error("Nothing to click.");
  await act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
};
const wedges = () => [...document.querySelectorAll("[data-sunburst-bloom] [role=menuitem]")];
const pick = async (label: string) => {
  await click(await until(() => wedges().filter((w) => w.getAttribute("aria-label") === label).at(-1)));
  await settle(400);
};
const madeOf = () => seen.mix.map((p) => p.madeOfItemId ?? null);

beforeEach(() => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  act(() => root.unmount());
  await settle();
  document.body.innerHTML = "";
});

describe("NeckFillingAnswers", () => {
  it("asks for each neck support on its own", async () => {
    await mount([neck(1, { suggestedMadeOfItemId: 60 }), neck(2)]);
    expect(labels()).toEqual(["Use 6D+ S", "Choose another", "Choose filling"]);
    await click(buttons()[0]);
    expect(madeOf()).toEqual([60, null]);
    expect(labels()).toEqual(["Choose filling"]);
    await click(buttons()[0]);
    await pick("6D");
    await pick("S");
    expect(madeOf()).toEqual([60, 67]);
    expect(document.querySelector("[data-neck-filling-answers]")).toBeNull();
  });

  it("the picker offers fillings only, pre-selects nothing, and Escape answers nothing", async () => {
    await mount([neck(1, { suggestedMadeOfItemId: 60 })]);
    await click(buttons()[1]);
    await until(() => wedges().length > 0);
    expect(wedges().map((w) => w.getAttribute("aria-label")).sort()).toEqual(["6D", "6D+"]);
    expect(document.querySelector("[data-sunburst-bloom] .fill-primary")).toBeNull();
    press("Escape");
    await settle(400);
    expect(wedges()).toEqual([]);
    expect(madeOf()).toEqual([null]);
    expect(labels()).toEqual(["Use 6D+ S", "Choose another"]);
  });

  it("shows nothing for answered pieces, loose fillings, or a pillow that cannot be edited", async () => {
    await mount([neck(1, { madeOfItemId: 60 }), { ...neck(2), itemId: 67 }]);
    expect(document.querySelector("[data-neck-filling-answers]")).toBeNull();
    await mount([]);
    act(() => root.unmount());
    root = createRoot(document.body.firstElementChild!);
    await mount([neck(1)], false);
    expect(document.querySelector("[data-neck-filling-answers]")).toBeNull();
  });
});
