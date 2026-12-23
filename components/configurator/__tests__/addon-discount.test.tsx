// @vitest-environment jsdom
import { byLabel, choose, click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { AddonOptionList, type AddonOption } from "@/components/configurator/addon-cards";
import { setAddonDiscount, type AddonDiscounts } from "@/lib/results/addon-discounts";

const FITTED = "Cervical Neck Support";
const SPARE = "Satin White";
const ADDONS: AddonOption[] = [
  { item_id: 1, name: FITTED, msrp: 50, currency: "SGD" },
  { item_id: 2, name: SPARE, msrp: 45, currency: "SGD", group: "Spare covers" },
];

function Harness({ staff }: { staff: boolean }) {
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [discounts, setDiscounts] = useState<AddonDiscounts>({});
  return (
    <AddonOptionList
      addons={ADDONS}
      selectedIds={new Set(Object.keys(quantities).map(Number).filter((id) => quantities[id] > 0))}
      quantities={quantities}
      onQuantity={(id, n) => {
        setQuantities((prev) => ({ ...prev, [id]: n }));
        if (n <= 0) setDiscounts((prev) => setAddonDiscount(prev, id, undefined));
      }}
      discounts={discounts}
      onDiscount={staff ? (id, d) => setDiscounts((prev) => setAddonDiscount(prev, id, d)) : undefined}
    />
  );
}

let root: Root | null = null;
let host: HTMLElement;
const mount = async (staff: boolean) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<Harness staff={staff} />));
};
afterEach(async () => {
  act(() => root?.unmount());
  host.remove();
  await settle();
});

const rowOf = (id: number) => host.querySelector<HTMLElement>(`[data-addon-row="${id}"]`)!;
const toggle = () => rowOf(1).querySelector("button")!;
const kebab = (name: string) => byLabel(`More for ${name}`);
const openEditor = async (name: string, item: string) => {
  await choose(kebab(name)!, item);
  return until(() => host.querySelector<HTMLInputElement>('input[inputmode="decimal"]'));
};

describe("AddonOptionList: discounts", () => {
  it("offers a menu only on rows that are added, and only when discounts can be given", async () => {
    await mount(true);
    expect(host.querySelectorAll('[aria-haspopup="menu"]')).toHaveLength(0);
    await click(byLabel(`One more ${SPARE}`)!);
    expect(kebab(SPARE)).not.toBeNull();
    expect(kebab(FITTED)).toBeNull();
    await click(byLabel(`One fewer ${SPARE}`)!);
    expect(kebab(SPARE)).toBeNull();
  });

  it("a customer never sees the menu, added or not", async () => {
    await mount(false);
    await click(toggle());
    await click(byLabel(`One more ${SPARE}`)!);
    expect(rowOf(1).querySelector("svg")).not.toBeNull();
    expect(host.querySelectorAll('[aria-haspopup="menu"]')).toHaveLength(0);
  });

  it("opens the editor under the row with the amount focused, and Apply shows the price before and after", async () => {
    await mount(true);
    await click(byLabel(`One more ${SPARE}`)!);
    await click(byLabel(`One more ${SPARE}`)!);
    const input = await openEditor(SPARE, "Add discount…");
    expect(rowOf(2).contains(input)).toBe(true);
    expect(document.activeElement).toBe(input);
    await click(byLabel("Dollars off")!);
    await typeField(input, "10");
    await click(byLabel("Apply")!);
    expect(host.querySelector('input[inputmode="decimal"]')).toBeNull();
    expect(rowOf(2).querySelector("s")?.textContent).toBe("SGD 90.00");
    expect(rowOf(2).textContent).toContain("SGD 80.00");
    expect(document.activeElement).toBe(kebab(SPARE));
  });

  it("100% reads Free; then the menu offers Change and Remove", async () => {
    await mount(true);
    await click(toggle());
    await typeField(await openEditor(FITTED, "Add discount…"), "100");
    await click(byLabel("Apply")!);
    expect(rowOf(1).querySelector("s")?.textContent).toBe("SGD 50.00");
    expect(rowOf(1).textContent).toContain("Free");
    expect((await openEditor(FITTED, "Change discount…")).value).toBe("100");
    await click(byLabel("Cancel")!);
    await choose(kebab(FITTED)!, "Remove discount");
    expect(rowOf(1).querySelector("s")).toBeNull();
    expect(rowOf(1).textContent).toContain("SGD 50.00");
  });

  it("an amount that quantity made more than its line says so, at list price", async () => {
    await mount(true);
    await click(byLabel(`One more ${SPARE}`)!);
    await click(byLabel(`One more ${SPARE}`)!);
    const input = await openEditor(SPARE, "Add discount…");
    await click(byLabel("Dollars off")!);
    await typeField(input, "60");
    await click(byLabel("Apply")!);
    await click(byLabel(`One fewer ${SPARE}`)!);
    expect(rowOf(2).textContent).toContain("is more than this line");
    expect(rowOf(2).querySelector("s")).toBeNull();
  });

  it("keeps the row's own controls: no button inside a button, each named, and the toggle still removes", async () => {
    await mount(true);
    await click(toggle());
    await click(byLabel(`One more ${SPARE}`)!);
    expect(host.querySelector("button button")).toBeNull();
    for (const b of host.querySelectorAll("button")) {
      expect((b.getAttribute("aria-label") ?? b.textContent ?? "").trim()).not.toBe("");
    }
    await typeField(await openEditor(FITTED, "Add discount…"), "20");
    await click(toggle());
    expect(kebab(FITTED)).toBeNull();
    expect(host.querySelector('input[inputmode="decimal"]')).toBeNull();
    await click(toggle());
    expect(host.querySelector('input[inputmode="decimal"]')).toBeNull();
    expect(rowOf(1).querySelector("s")).toBeNull();
  });
});
