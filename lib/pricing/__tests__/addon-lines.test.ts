import { describe, expect, it } from "vitest";
import { priceAddonLine, priceAddonLines, withDiscountLabel } from "@/lib/pricing/addon-lines";
import { priceComposedBuild } from "@/lib/pricing/composed-price";
import { priceResult } from "@/lib/result-pricing";

const percent = (value: number) => ({ kind: "percent" as const, value });
const dollars = (value: number) => ({ kind: "amount" as const, value });

describe("priceAddonLine", () => {
  it("takes a percent off list price × quantity", () => {
    expect(priceAddonLine({ msrp: 45, quantity: 2, discount: percent(10) })).toMatchObject({ gross: 90, off: 9, net: 81, tooMuch: false });
    expect(priceAddonLine({ msrp: 19.99, quantity: 3, discount: percent(12.5) })).toMatchObject({ off: 7.5, net: 52.47 });
  });

  it("takes dollars off the whole line once, not once per piece", () => {
    expect(priceAddonLine({ msrp: 45, quantity: 2, discount: dollars(10) })).toMatchObject({ gross: 90, off: 10, net: 80 });
  });

  it("is free at 100%", () => {
    expect(priceAddonLine({ msrp: 45, quantity: 3, discount: percent(100) })).toMatchObject({ off: 135, net: 0, tooMuch: false });
  });

  it("caps dollars more than the line at the line, and says they were too much", () => {
    expect(priceAddonLine({ msrp: 45, quantity: 1, discount: dollars(60) })).toEqual({
      gross: 45,
      off: 45,
      net: 0,
      tooMuch: true,
      applied: { kind: "amount", value: 60, amount: 45 },
    });
  });

  it("takes nothing off a line with no discount or no price", () => {
    expect(priceAddonLine({ msrp: 45, quantity: 2 })).toMatchObject({ gross: 90, off: 0, net: 90, applied: null });
    expect(priceAddonLine({ msrp: null, quantity: 2, discount: percent(50) })).toMatchObject({ gross: 0, off: 0, net: 0, applied: null });
  });
});

describe("priceAddonLines", () => {
  it("adds discounted and undiscounted lines", () => {
    expect(
      priceAddonLines([
        { msrp: 45, quantity: 2, discount: dollars(10) },
        { msrp: 30, quantity: 1, discount: percent(100) },
        { msrp: 20, quantity: 1 },
      ]),
    ).toEqual({ gross: 140, off: 40 });
  });
});

describe("withDiscountLabel", () => {
  const money = (n: number) => `SGD ${n.toFixed(2)}`;
  it("names what came off, a capped amount included", () => {
    expect(withDiscountLabel("Pad ×1", { ...percent(10), amount: 2 }, money)).toContain("10%");
    expect(withDiscountLabel("Pad ×1", { ...dollars(60), amount: 45 }, money)).toContain("45.00");
    expect(withDiscountLabel("Pad ×1", null, money)).toBe("Pad ×1");
  });
});

describe("line discounts in a build's price", () => {
  const goods = priceComposedBuild({
    msrpByFamily: { "": 300 },
    defaultCover: null,
    defaultCase: null,
    caseOptions: [],
    chosenCover: null,
    chosenCase: null,
    addonLines: [{ msrp: 50, quantity: 2, discount: dollars(40) }],
  });

  it("keeps the subtotal at list price and gives the goods after line discounts beside it", () => {
    expect(goods).toMatchObject({ ok: true, addons: 100, subtotal: 400, lineDiscounts: 40, net: 360 });
  });

  it("takes line discounts and the code's off the total, never off services or shipping", () => {
    expect(
      priceResult({ goods: 400, lineDiscounts: 40, discount: 36, services: 40, shipping: 8, tax: 5 }),
    ).toMatchObject({ goods: 400, subtotal: 440, lineDiscounts: 40, discount: 36, total: 377 });
  });

  it("a code cannot take more than the line discounts left of the goods", () => {
    expect(priceResult({ goods: 100, lineDiscounts: 90, discount: 50, services: 40, shipping: 8 })).toMatchObject({ discount: 10, total: 48 });
  });
});
