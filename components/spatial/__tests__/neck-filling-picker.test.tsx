// @vitest-environment jsdom
import { press, settle, until } from "@/components/block-editor/__tests__/dom";
import { act, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PillowPlacement } from "@/lib/spatial-fillings/core";
import { fitPillow } from "@/lib/spatial-fillings/fit";
import { XrayCrossSection } from "../xray-cross-section";
import { XrayEditor } from "../xray-editor";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const identity = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
Object.assign(SVGElement.prototype, {
  getScreenCTM: () => ({ ...identity, inverse: () => identity }),
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
  hasPointerCapture: () => false,
});

const NECKS = { XS: 66, S: 61, M: 62, L: 63 } as const;
const PLUS_S = 60;
const PLUS_L = 57;
const PLAIN_L = 55;
const ALTERED = 90;
const EAR = 41;
const items = [
  { id: PLUS_S, name: "6D+", subtype: null, size: "S" },
  { id: PLUS_L, name: "6D+", subtype: null, size: "L" },
  { id: PLAIN_L, name: "6D", subtype: null, size: "L" },
  { id: ALTERED, name: "6D (soft)", subtype: null, size: "L" },
  { id: EAR, name: "Ear Comfort Pad", subtype: null, size: "S" },
  ...Object.entries(NECKS).map(([size, id]) => ({ id, name: "Cervical Neck Support", subtype: null, size })),
];
const QUESTION = "Which filling is this one made of?";

let root: Root | null = null;
let host: HTMLElement;
let mix: PillowPlacement[] = [];
let changes = 0;

function Host({ view, initial }: { view: "xray" | "cut"; initial: PillowPlacement[] }) {
  const [placements, setPlacements] = useState(initial);
  const change = (next: PillowPlacement[]) => {
    changes += 1;
    mix = next;
    setPlacements(next);
  };
  if (view === "xray") return <XrayEditor placements={placements} items={items} onPlacementsChange={change} />;
  return (
    <XrayCrossSection
      fit={fitPillow(placements, { size: "M" })}
      cut={{ section: "center" }}
      onCutChange={() => {}}
      tabs={false}
      collapsible={false}
      itemSubtypes={new Map(items.map((i) => [i.id, i.name]))}
      itemSizes={new Map(items.map((i) => [i.id, i.size]))}
      placements={placements}
      onPlacementsChange={change}
      items={items}
    />
  );
}

async function mount(view: "xray" | "cut", initial: PillowPlacement[] = []) {
  mix = initial;
  changes = 0;
  await act(async () => root!.render(<Host view={view} initial={initial} />));
}

const click = (el: Element) => act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const labelled = (label: string) => {
  const el = [...document.querySelectorAll("[aria-label]")].find((e) => e.getAttribute("aria-label") === label);
  if (!el) throw new Error(`Nothing labelled ${label}`);
  return el;
};
const wedges = () => [...document.querySelectorAll("[data-sunburst-bloom] [role=menuitem]")].map((e) => e.getAttribute("aria-label"));
const showsOnceExitsEnd = async (want: string[]) => {
  const same = () => JSON.stringify([...wedges()].sort()) === JSON.stringify([...want].sort());
  await until(() => same() || null, 100).catch(() => null);
  expect([...wedges()].sort()).toEqual([...want].sort());
};
const FAMILIES = ["6D", "6D+", "Neck support", "Ear pad"];
const pick = async (label: string) => {
  const el = [...document.querySelectorAll("[data-sunburst-bloom] [role=menuitem]")].filter((e) => e.getAttribute("aria-label") === label).at(-1);
  if (!el) throw new Error(`No wedge ${label} among ${wedges().join(", ")}`);
  await click(el);
  await settle(400);
};
const asks = () => document.body.textContent!.includes(QUESTION);
const open = {
  xray: async () => {
    await click(labelled("Dive into center section"));
    await click(labelled("Add filling to center front"));
  },
  cut: async () => {
    const svg = host.querySelector("svg[viewBox]")!;
    for (const type of ["pointerdown", "pointerup"]) {
      await act(async () => {
        svg.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, pointerType: "mouse", clientX: 332, clientY: 40 }));
      });
    }
  },
};

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe.each(["xray", "cut"] as const)("the %s picker, given Items without a category as Configure passes them, asks what a Neck support is made of", (view) => {
  it.each(Object.entries(NECKS))("%s: the size places nothing, the filling places exactly one with both ids", async (size, neckId) => {
    await mount(view);
    await open[view]();
    await pick("Neck support");
    await pick(size);
    expect(changes).toBe(0);
    expect(asks()).toBe(true);

    await pick("6D+");
    expect(changes).toBe(0);
    await pick("S");
    expect(changes).toBe(1);
    expect(mix).toHaveLength(1);
    expect(mix[0]).toMatchObject({ itemId: neckId, madeOfItemId: PLUS_S });
    expect(asks()).toBe(false);
  });

  it("offers every filling of any size, altered ones too, and no accessory; none is pre-selected", async () => {
    await mount(view);
    await open[view]();
    await pick("Neck support");
    await pick("M");
    await showsOnceExitsEnd(["6D", "6D+"]);
    await pick("6D");
    await showsOnceExitsEnd(["6D", "6D+", "L", "soft L"]);
    expect(document.querySelector("[data-sunburst-bloom] .fill-primary")).toBeNull();
    await pick("soft L");
    expect(mix[0]).toMatchObject({ itemId: NECKS.M, madeOfItemId: ALTERED });
  });

  it("Escape goes back one ring at a time and places nothing", async () => {
    await mount(view);
    await open[view]();
    await pick("Neck support");
    await pick("M");
    await pick("6D");
    press("Escape");
    expect(asks()).toBe(true);
    await showsOnceExitsEnd(["6D", "6D+"]);

    press("Escape");
    expect(asks()).toBe(false);
    await showsOnceExitsEnd([...FAMILIES, "XS", "S", "M", "L"]);
    press("Escape");
    await showsOnceExitsEnd(FAMILIES);
    press("Escape");
    await showsOnceExitsEnd([]);
    expect(changes).toBe(0);
  });

  it("holds the x-ray's own Escape off while it is open", async () => {
    await mount(view);
    await open[view]();
    const picker = document.querySelector("[data-filling-picker]")!;
    press("Escape", {}, window);
    await settle();
    expect(picker.isConnected).toBe(false);
    if (view === "xray") expect(document.querySelector("[data-xray-dive]")).not.toBeNull();
  });

  it("the centre button goes back to the sizes too, and clicking away places nothing", async () => {
    await mount(view);
    await open[view]();
    await pick("Neck support");
    await pick("M");
    await click(labelled("Back"));
    await settle(400);
    expect(asks()).toBe(false);
    expect(wedges()).toEqual(expect.arrayContaining(["XS", "S", "M", "L"]));
    await pick("L");
    expect(asks()).toBe(true);
    await act(async () => void document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    await settle(400);
    expect(asks()).toBe(false);
    expect(changes).toBe(0);
  });

  it.each([
    ["6D+", "L", PLUS_L],
    ["Ear pad", "S", EAR],
  ])("%s %s is still placed with one pick", async (family, leaf, id) => {
    await mount(view);
    await open[view]();
    await pick(family);
    await pick(leaf);
    expect(changes).toBe(1);
    expect(mix).toHaveLength(1);
    expect(mix[0].itemId).toBe(id);
    expect(mix[0].madeOfItemId).toBeUndefined();
    expect(asks()).toBe(false);
  });
});

describe("Change filling on a placed Neck support", () => {
  const neck = (madeOfItemId?: number): PillowPlacement => ({
    section: "center",
    subSection: "front",
    slot: 1,
    itemId: NECKS.M,
    row: 0,
    ...(madeOfItemId ? { madeOfItemId } : {}),
  });
  const pouch = () => document.querySelector("[data-pouch-hit]")!;
  const change = () => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Change filling"));

  it("asks only for the filling, keeps the piece, and Undo restores the choice it had", async () => {
    await mount("xray", [neck(PLUS_S)]);
    await click(pouch());
    await click(change()!);
    expect(asks()).toBe(true);
    await pick("6D");
    await pick("L");
    expect(mix).toEqual([neck(PLAIN_L)]);
    expect(pouch().getAttribute("aria-label")).toContain("Neck M · 6D L");

    const undo = toast.success.mock.calls.at(-1)![1].action.onClick as () => void;
    await act(async () => undo());
    expect(mix).toEqual([neck(PLUS_S)]);
  });

  it("Escape and the arrow keys belong to the open picker, not to the piece under it", async () => {
    await mount("xray", [neck(PLUS_S)]);
    await click(pouch());
    await click(change()!);
    press("ArrowRight");
    press("Backspace");
    await settle(400);
    expect(asks()).toBe(false);
    expect(changes).toBe(0);
    expect(pouch().getAttribute("aria-pressed")).toBe("true");
  });

  it.each([
    ["Change filling", () => change()!],
    ["Add filling", () => labelled("Add filling to center front")],
  ])("a key that closes the %s picker does nothing else, though a browser unmounts it before the window hears the key", async (_name, opener) => {
    const unmountBeforeWindowHears = () => flushSync(() => {});
    document.addEventListener("keydown", unmountBeforeWindowHears);
    try {
      for (const key of ["Backspace", "Escape"]) {
        await mount("xray", [neck(PLUS_S)]);
        if (pouch().getAttribute("aria-pressed") !== "true") await click(pouch());
        await click(opener());
        press(key);
        expect(document.querySelector("[data-filling-picker]")).toBeNull();
        expect(mix).toEqual([neck(PLUS_S)]);
        expect(changes).toBe(0);
        expect(pouch().getAttribute("aria-pressed")).toBe("true");
      }
      press("Backspace");
      expect(mix).toEqual([]);
    } finally {
      document.removeEventListener("keydown", unmountBeforeWindowHears);
    }
  });

  it("Escape never reaches a dialog around it, steps back from the ring it is on, and gives focus back once shut", async () => {
    const heardByDialog = vi.fn();
    const asDialogsListen = (e: KeyboardEvent) => e.key === "Escape" && heardByDialog();
    document.addEventListener("keydown", asDialogsListen, { capture: true });
    try {
      await mount("xray", [neck(PLUS_S)]);
      await click(pouch());
      const button = change()!;
      button.focus();
      await click(button);
      const menu = document.activeElement!;
      expect(menu.getAttribute("role")).toBe("menu");
      await pick("6D");
      expect(document.activeElement).toBe(menu);
      press("Escape");
      expect(asks()).toBe(true);
      expect(document.activeElement).toBe(menu);
      press("Escape");
      expect(document.querySelector("[data-filling-picker]")).toBeNull();
      expect(document.activeElement).toBe(button);
      expect(heardByDialog).not.toHaveBeenCalled();
      press("Escape");
      expect(heardByDialog).toHaveBeenCalledOnce();
    } finally {
      document.removeEventListener("keydown", asDialogsListen, { capture: true });
    }
  });

  it("is not offered for an ordinary filling", async () => {
    await mount("xray", [{ ...neck(), itemId: PLAIN_L }]);
    await click(pouch());
    expect(change()).toBeUndefined();
  });

  it("one with no choice says so to a screen reader, in the x-ray and in the cut", async () => {
    await mount("xray", [neck()]);
    expect(pouch().getAttribute("aria-label")).toContain("Neck M · filling not chosen");
    await mount("cut", [neck()]);
    expect(host.querySelector("[data-slab-hit]")!.getAttribute("aria-label")).toContain("Neck M · filling not chosen");
  });

  it("the cut names what it is made of", async () => {
    await mount("cut", [neck(PLUS_S)]);
    const slab = host.querySelector("[data-slab-hit]")!;
    expect(slab.getAttribute("aria-label")).toContain("Neck M · 6D+ S");
    expect([...slab.closest("[data-piece]")!.querySelectorAll("tspan")].map((t) => t.textContent)).toEqual(["Neck M", "6D+ S"]);
  });
});
