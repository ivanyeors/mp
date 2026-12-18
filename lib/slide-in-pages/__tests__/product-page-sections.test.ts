import { describe, expect, it } from "vitest";

import { SLIDE_IN_PAGES, slideInPageForProduct } from "@/lib/slide-in-pages/pages";

describe("a shop product that is also a Learn more popup", () => {
  it("finds the popup whose page is that product's page", () => {
    expect(SLIDE_IN_PAGES["cervical-neck-support"].path).toBe("/shop/cervical-neck-support");
    expect(slideInPageForProduct("cervical-neck-support")).toBe("cervical-neck-support");
  });

  it("finds nothing for other products, or for a popup with its own page", () => {
    expect(slideInPageForProduct("natural-white-linen-pillow-case")).toBeNull();
    expect(slideInPageForProduct("mbolster")).toBeNull();
    expect(slideInPageForProduct("bolster")).toBeNull();
    expect(slideInPageForProduct("")).toBeNull();
  });
});
