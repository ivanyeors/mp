// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import type { HomePerson } from "@/lib/account-home/tiles";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

const { OwnPillowCard } = await import("../pillow-card");
const { PillowsTile } = await import("../home/pillows-tile");

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
async function show(el: ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(el));
}

const cell = (sub_section: string, slot: number, item_id: number, made_of_item_id?: number) => ({
  section: "center",
  sub_section,
  slot,
  item_id,
  ...(made_of_item_id ? { made_of_item_id } : {}),
});
const pillow = (placements: OwnPillowView["placements"]): OwnPillowView => ({
  source: "order",
  size: "M",
  name: "Type-8a",
  orderNumber: "MP-10482",
  date: "2026-11-14",
  readjusted: false,
  placements,
  items: [
    { id: 60, name: "6D+", subtype: null, size: "S", category: "filling" },
    { id: 62, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories" },
    { id: 67, name: "6D", subtype: null, size: "S", category: "filling" },
  ],
  colorOverrides: [],
  dimensionOverrides: undefined,
});

const card = async (placements: OwnPillowView["placements"]) => {
  await show(<OwnPillowCard pillow={pillow(placements)} />);
  const contents = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("What's inside"))!;
  await act(async () => contents.click());
  return [...host.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent).join(" × "));
};
const tile = async (placements: OwnPillowView["placements"]) => {
  const person: HomePerson = {
    key: "holder",
    name: null,
    pillow: { view: pillow(placements), product: "Premium Mpillow", tier: "premium", arrivedOn: null, orderNumber: null, orderItemId: "i1" },
    bolsters: [],
  };
  await show(<PillowsTile people={[person]} readjustmentOn={undefined} links={{ bookings: "/b", book: "/b", care: "/c", terms: "/t" }} />);
  return [...host.querySelectorAll("dl > div")].map((r) => [...r.children].map((c) => c.textContent).join(" × "));
};

const TWO = [cell("front", 1, 67), cell("back", 1, 62, 60), cell("back", 2, 62, 67)];
const NOT_KNOWN = [cell("front", 1, 67), cell("back", 1, 62), cell("back", 2, 62, 999)];

describe("the filling inside a neck support, as its owner sees it", () => {
  it("Profile: two neck supports with different fillings are two named lines", async () => {
    expect(await card(TWO)).toEqual(["Neck M · 6D+ S × 1", "Neck M · 6D S × 1", "6D S × 1"]);
  });

  it("Account home: the same names beside the drawing", async () => {
    expect(await tile(TWO)).toEqual(["Centre × 1 piece", "Neck M · 6D+ S × 1 piece", "Neck M · 6D S × 1 piece"]);
  });

  it("neither says not chosen or Item # when the filling is not known", async () => {
    await card(NOT_KNOWN);
    expect(host.textContent).toContain("Neck M");
    expect(host.textContent).not.toMatch(/not chosen|Item #/);
    act(() => root?.unmount());
    host.remove();
    expect(await tile(NOT_KNOWN)).toEqual(["Centre × 1 piece", "Neck M × 2 pieces"]);
  });
});
