import { describe, expect, it } from "vitest";

import { measurementsSaveBody, productBadge } from "../admin/detail-pair";
import { formatHeight } from "../measurement-units";

describe("height in the unit toggle", () => {
  it("shows cm as stored and inches as feet and inches", () => {
    expect(formatHeight(170, "cm")).toBe("170 cm");
    expect(formatHeight(170, "in")).toBe("5 ft 7 in");
    expect(formatHeight(182.88, "in")).toBe("6 ft 0 in");
    expect(formatHeight(150, "in")).toBe("4 ft 11 in");
  });
});

describe("product badge", () => {
  it("names the product, with the tier when known", () => {
    expect(productBadge({ product_type: "bolster", suggested_tier: "premium" })).toBe("Mbolster");
    expect(productBadge({ product_type: "pillow", suggested_tier: "premium" })).toBe("Mpillow Premium");
    expect(productBadge({ product_type: "pillow", suggested_tier: "premium", assigned_tier: "basic" })).toBe(
      "Mpillow Basic",
    );
    expect(productBadge({ product_type: null })).toBe("Mpillow");
  });
});

describe("saving a Result's customer details", () => {
  const own = (data: unknown) => ({ name: String((data as { name?: string } | null)?.name ?? "") });

  it("sends the draft for an Mpillow", () => {
    const row = { id: "a", paired_build_id: "a", data: { name: "Old" } };
    expect(measurementsSaveBody(row, { name: "New" }, own)).toEqual({ id: "a", data: { name: "New" } });
  });

  it("never sends the anchor's answers onto a companion", () => {
    const row = { id: "b", paired_build_id: "a", data: { height_cm: 170 } };
    const body = measurementsSaveBody(row, { name: "Mei Lin Tan" }, own);
    expect(body).toEqual({ id: "b", data: { name: "" } });
    expect(JSON.stringify(body)).not.toContain("Mei Lin Tan");
  });
});
