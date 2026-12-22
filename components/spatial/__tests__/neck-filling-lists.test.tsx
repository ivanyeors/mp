// @vitest-environment jsdom
import "@/components/block-editor/__tests__/dom";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PillowPlacement } from "@/lib/spatial-fillings/core";
import { PillowContents } from "@/components/customer-pillow/pillow-drawing";
import { InsertOrderList } from "../insert-order-list";
import { XrayPackList } from "../xray-pack-list";

const items = [
  { id: 60, name: "6D+", subtype: null, size: "S" },
  { id: 55, name: "6D", subtype: null, size: "L" },
  { id: 62, name: "Cervical Neck Support", subtype: null, size: "M", label: "Cervical Neck Support M" },
];
const neck = (slot: number, madeOfItemId?: number): PillowPlacement => ({
  section: "center",
  subSection: "front",
  slot,
  itemId: 62,
  ...(madeOfItemId ? { madeOfItemId } : {}),
});

let root: Root;
let host: HTMLElement;
let mix: PillowPlacement[];
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function Pack({ initial }: { initial: PillowPlacement[] }) {
  const [placements, setPlacements] = useState(initial);
  const change = (next: PillowPlacement[]) => {
    mix = next;
    setPlacements(next);
  };
  return <XrayPackList placements={placements} onPlacementsChange={change} items={items} />;
}
const rows = () => [...host.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].slice(0, 2).map((c) => c.textContent).join(" | "));

describe("the Derived pack list", () => {
  it("removing one of two Neck support lines leaves the others", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    act(() => root.render(<Pack initial={[neck(1, 60), neck(2, 55), neck(3, 60), neck(4)]} />));
    expect(rows()).toEqual(["Neck M · filling not chosen | 1", "Neck M · 6D L | 1", "Neck M · 6D+ S | 2"]);
    expect(errors).not.toHaveBeenCalled();

    act(() => host.querySelector<HTMLElement>('[aria-label="Remove all Neck M · 6D+ S from the pack list"]')!.click());
    expect(mix.map((p) => p.madeOfItemId)).toEqual([55, undefined]);
    act(() => host.querySelector<HTMLElement>('[aria-label="Remove all Neck M · filling not chosen from the pack list"]')!.click());
    expect(mix.map((p) => p.madeOfItemId)).toEqual([55]);
  });

  it("marks not chosen with an icon as well as the colour, and leaves it out of a list nobody can edit", () => {
    act(() => root.render(<XrayPackList placements={[neck(1)]} onPlacementsChange={() => {}} items={items} />));
    const mark = host.querySelector("[data-filling-not-chosen]")!;
    expect(mark.textContent).toBe("filling not chosen");
    expect(mark.querySelector("svg")).not.toBeNull();
    act(() => root.render(<XrayPackList placements={[neck(1)]} items={items} />));
    expect(rows()).toEqual(["Neck M | 1"]);
  });

  it("a read-only pack list says not chosen to staff, never to the customer", async () => {
    const show = async (forStaff: boolean) => {
      act(() => root.render(<PillowContents key={String(forStaff)} label="Contents" placements={[neck(1), neck(2, 60)]} items={items.map((i) => ({ ...i, category: i.id === 62 ? "accessories" : "filling" }))} forStaff={forStaff} />));
      await act(async () => host.querySelector("button")!.click());
      return rows();
    };
    expect(await show(true)).toEqual(["Neck M · filling not chosen | 1", "Neck M · 6D+ S | 1"]);
    expect(await show(false)).toEqual(["Neck M | 1", "Neck M · 6D+ S | 1"]);
  });
});

describe("the insert order", () => {
  it("names each Neck support by its filling", () => {
    act(() => root.render(<InsertOrderList placements={[neck(1, 60), neck(2)]} onPlacementsChange={() => {}} items={items} />));
    expect(host.textContent).toContain("Neck M · 6D+ S");
    expect(host.querySelector('[aria-label^="Remove step 1, Neck M · 6D+ S"]')).not.toBeNull();
    expect(host.querySelector('[aria-label^="Remove step 2, Neck M · filling not chosen"]')).not.toBeNull();
    expect(host.querySelectorAll("[data-filling-not-chosen]")).toHaveLength(1);
  });
});
