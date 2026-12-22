import { describe, expect, it } from "vitest";

import { carrySelectionsToLength } from "@/lib/configurator/staff-assist";
import { bolsterLengthOfVariant, variantForBolsterLength } from "@/lib/shop/bolster-variant";

const variant = (option1: string | null, title: string, sku: string | null = null) => ({
  id: title,
  option1,
  title,
  sku,
});
const SHOP_VARIANTS = [
  variant("short", "Mbolster Short"),
  variant("medium", "Mbolster Medium"),
  variant("long", "Mbolster Long"),
];

describe("variantForBolsterLength", () => {
  it("prices each length from its own Variant, not the first one listed", () => {
    expect(variantForBolsterLength(SHOP_VARIANTS, "short")?.id).toBe("Mbolster Short");
    expect(variantForBolsterLength(SHOP_VARIANTS, "medium")?.id).toBe("Mbolster Medium");
    expect(variantForBolsterLength(SHOP_VARIANTS, "long")?.id).toBe("Mbolster Long");
    expect(variantForBolsterLength([...SHOP_VARIANTS].reverse(), "short")?.id).toBe("Mbolster Short");
  });

  it("reads the length from the title or SKU when option1 is empty", () => {
    expect(bolsterLengthOfVariant(variant(null, "Mbolster Long"))).toBe("long");
    expect(bolsterLengthOfVariant(variant(null, "Bolster", "MB-M"))).toBe("medium");
    expect(bolsterLengthOfVariant(variant(null, "Mbolster"))).toBeNull();
  });

  it("shows no price rather than another length's when that length has no Variant", () => {
    expect(variantForBolsterLength(SHOP_VARIANTS.slice(0, 2), "long")).toBeNull();
    expect(variantForBolsterLength([variant(null, "Mbolster")], "long")?.id).toBe("Mbolster");
    expect(variantForBolsterLength([variant("medium", "Medium")], "long")).toBeNull();
  });
});

describe("carrySelectionsToLength", () => {
  const SHORT_CASES = [
    { item_id: 64, name: "Camel" },
    { item_id: 25, name: "Colored" },
  ];
  const LONG_CASES = [
    { item_id: 86, name: "Camel" },
    { item_id: 25, name: "Colored" },
  ];
  const SHORT_ADDONS = [
    { item_id: 164, name: "Camel" },
    { item_id: 300, name: "Laundry net" },
    { item_id: 301, name: "Short-only pouch" },
  ];
  const LONG_ADDONS = [
    { item_id: 186, name: "camel " },
    { item_id: 300, name: "Laundry net" },
  ];
  const carry = (over: Partial<Parameters<typeof carrySelectionsToLength>[0]>) =>
    carrySelectionsToLength({
      caseId: null,
      addonIds: [],
      addonQuantities: {},
      fromCases: SHORT_CASES,
      toCases: LONG_CASES,
      fromAddons: SHORT_ADDONS,
      toAddons: LONG_ADDONS,
      ...over,
    });

  it("moves the picked case to the same case made for the new length", () => {
    expect(carry({ caseId: 64 })).toMatchObject({ caseId: 86, clearedNames: [] });
  });

  it("keeps a case the new length offers too", () => {
    expect(carry({ caseId: 25 })).toMatchObject({ caseId: 25, clearedNames: [] });
  });

  it("clears a case the new length has no twin for, and names it", () => {
    expect(carry({ caseId: 64, toCases: [{ item_id: 25, name: "Colored" }] })).toMatchObject({
      caseId: null,
      clearedNames: ["Camel"],
    });
  });

  it("moves add-ons and their quantities to the new length's twins, dropping the rest by name", () => {
    expect(carry({ addonIds: [164, 300, 301], addonQuantities: { 164: 2, 300: 1, 301: 4 } })).toEqual({
      caseId: null,
      addonIds: [186, 300],
      addonQuantities: { 186: 2, 300: 1 },
      addonDiscounts: {},
      clearedNames: ["Short-only pouch"],
    });
  });

  it("moves a line's discount with its add-on, and drops it with one that is dropped", () => {
    const half = { kind: "percent", value: 50 } as const;
    expect(
      carry({ addonIds: [164, 301], addonQuantities: { 164: 2, 301: 1 }, addonDiscounts: { 164: half, 301: half } }).addonDiscounts,
    ).toEqual({ 186: half });
  });
});
