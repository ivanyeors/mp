import { describe, expect, it } from "vitest";

import { SLIDE_IN_PAGES, slideInPageForProduct } from "@/lib/slide-in-pages/pages";

describe("a shop product that is also a Learn more popup", () => {
  it("does not find the Cervical Neck Support, whose popup now leads to the Premium page", () => {
    expect(SLIDE_IN_PAGES["cervical-neck-support"].path).toBe("/mpillow-premium");
    expect(slideInPageForProduct("cervical-neck-support")).toBeNull();
  });

  it("finds nothing for other products, or for a popup with its own page", () => {
    expect(slideInPageForProduct("natural-white-linen-pillow-case")).toBeNull();
    expect(slideInPageForProduct("mbolster")).toBeNull();
    expect(slideInPageForProduct("bolster")).toBeNull();
    expect(slideInPageForProduct("")).toBeNull();
  });
});
