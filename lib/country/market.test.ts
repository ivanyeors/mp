import { describe, expect, it } from "vitest";
import { WORLD_GRID } from "@/lib/geo/world-dots";
import { dotPath, flagEmoji, frameFor, isCountryCode, marketFor, regionGroups } from "./market";

describe("what choosing a country sets", () => {
  it("gives China Chinese and yuan, Malaysia ringgit, Singapore its own dollar, and everyone else English and US dollars", () => {
    expect(marketFor("CN")).toEqual({ locale: "zh-CN", currency: "CNY" });
    expect(marketFor("my")).toEqual({ locale: "en-US", currency: "MYR" });
    expect(marketFor("SG")).toEqual({ locale: "en-US", currency: "SGD" });
    expect(marketFor("JP")).toEqual({ locale: "en-US", currency: "USD" });
    expect(marketFor("TW")).toEqual({ locale: "en-US", currency: "USD" });
  });

  it("knows a country code from anything else", () => {
    expect([isCountryCode("SG"), isCountryCode("sg"), isCountryCode("ZZ"), isCountryCode(""), isCountryCode(null)]).toEqual([true, true, false, false, false]);
  });

  it("draws a flag from the code", () => {
    expect(flagEmoji("sg")).toBe("\u{1F1F8}\u{1F1EC}");
  });
});

describe("the regions a visitor steps through", () => {
  it("are only those with a country we deliver to, in the map's order, always with Singapore", () => {
    expect(regionGroups(["us", "MY", "JP", "ZZ", "MY"])).toEqual([
      { region: "southeast_asia", codes: ["SG", "MY"] },
      { region: "east_asia", codes: ["JP"] },
      { region: "north_america", codes: ["US"] },
    ]);
    expect(regionGroups([])).toEqual([{ region: "southeast_asia", codes: ["SG"] }]);
  });
});

describe("the part of the map a region shows", () => {
  it("zooms in on its countries and never slides past the map's edge", () => {
    for (const codes of [["SG", "MY"], ["US", "CA"], ["NZ"], ["SG", "US", "GB", "AU"]]) {
      const { x, y, scale } = frameFor(codes);
      expect(scale).toBeGreaterThanOrEqual(1);
      expect(scale).toBeLessThanOrEqual(2.4);
      expect(x).toBeLessThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(0);
      expect(x).toBeGreaterThanOrEqual(WORLD_GRID.cols * (1 - scale));
      expect(y).toBeGreaterThanOrEqual(WORLD_GRID.rows * (1 - scale));
    }
    expect(frameFor(["SG", "MY"]).scale).toBeGreaterThan(frameFor(["SG", "US", "GB", "AU"]).scale);
    expect(frameFor(["ZZ"])).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it("draws each dot as a zero-length stroke", () => {
    expect(dotPath([1, 2, 30, 4])).toBe("M1 2h0M30 4h0");
  });
});
