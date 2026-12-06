import { describe, expect, it } from "vitest";

import { bolsterAnswersOf, productBadge, resultBreadcrumbName, storedHeightCm } from "../admin/detail-pair";
import { formatHeight } from "../measurement-units";
import { isMbolsterResult } from "../product-kind";
import { productLabel } from "../queue-pairs";

const orderSynced = { product_type: null, source: "online_bolster_customization" };

describe("height in the unit toggle", () => {
  it("shows cm as stored and inches as feet and inches", () => {
    expect(formatHeight(170, "cm")).toBe("170 cm");
    expect(formatHeight(170, "in")).toBe("5 ft 7 in");
    expect(formatHeight(182.88, "in")).toBe("6 ft 0 in");
    expect(formatHeight(150, "in")).toBe("4 ft 11 in");
  });
});

describe("is this Result an Mbolster", () => {
  it("knows one held as a bolster and one synced from a shop order", () => {
    expect(isMbolsterResult({ product_type: "bolster" })).toBe(true);
    expect(isMbolsterResult(orderSynced)).toBe(true);
    expect(isMbolsterResult({ product_type: "pillow", source: "online_customization" })).toBe(false);
    expect(isMbolsterResult({ product_type: null, source: "manual" })).toBe(false);
  });

  it("gives the list and the detail page the same name", () => {
    for (const row of [{ product_type: "bolster" }, orderSynced, { product_type: "pillow" }, { product_type: null }]) {
      expect(productBadge(row).startsWith(productLabel(row))).toBe(true);
    }
    expect(productLabel(orderSynced)).toBe("Mbolster");
  });
});

describe("product badge", () => {
  it("names the product, with the tier when known", () => {
    expect(productBadge({ product_type: "bolster", suggested_tier: "premium" })).toBe("Mbolster");
    expect(productBadge(orderSynced)).toBe("Mbolster");
    expect(productBadge({ product_type: "pillow", suggested_tier: "premium" })).toBe("Mpillow Premium");
    expect(productBadge({ product_type: "pillow", suggested_tier: "premium", assigned_tier: "basic" })).toBe(
      "Mpillow Basic",
    );
    expect(productBadge({ product_type: null })).toBe("Mpillow");
  });
});

describe("stored height", () => {
  it("reads height_cm from hold and the cm string an order sync keeps as height", () => {
    expect(storedHeightCm({ height_cm: 172 })).toBe(172);
    expect(storedHeightCm({ height: "165" })).toBe(165);
    expect(storedHeightCm({ height: " 158.5 " })).toBe(158.5);
    expect(storedHeightCm({ height_cm: 172, height: "165" })).toBe(172);
  });

  it("treats a blank, zero or non-numeric height as not recorded", () => {
    for (const data of [{}, null, { height: "" }, { height: "0" }, { height: "5ft 7" }, { height_cm: "abc" }]) {
      expect(storedHeightCm(data)).toBeNull();
    }
  });

  it("takes an order-synced Mbolster's length from the size the order recommended", () => {
    const answers = bolsterAnswersOf({
      data: { height: "165", sleep_position: "side", online_recommended_size: "M" },
      recommendation_record: null,
      suggested_length: null,
    });
    expect(answers).toEqual({ height_cm: 165, sleep_position: "side", band: null, length: "medium", basis: null });
  });
});

describe("resultBreadcrumbName", () => {
  const anchor = (name: unknown) =>
    ({ role: "anchor", id: "a", status: null, tier: null, size: null, answers: { name } }) as const;

  it("names a paired Mbolster after the customer on its Mpillow", () => {
    expect(resultBreadcrumbName("", anchor(" Eliza Nguyen "), "MP-1")).toBe("Eliza Nguyen");
  });

  it("prefers the Result's own name", () => {
    expect(resultBreadcrumbName("Own Name", anchor("Eliza Nguyen"), null)).toBe("Own Name");
  });

  it("falls back to the order number, then nothing", () => {
    expect(resultBreadcrumbName(" ", anchor(42), "MP-1")).toBe("MP-1");
    expect(resultBreadcrumbName("", null, null)).toBeNull();
  });
});
