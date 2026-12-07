import { describe, expect, it } from "vitest";
import { WORLD_GRID } from "@/lib/geo/world-dots";
import {
  dotPath,
  flagEmoji,
  frameFor,
  isCountryCode,
  marketFor,
  nearestCopy,
  regionGroups,
  spreadApart,
  viewOf,
  wrapPan,
} from "./market";

describe("what choosing a country sets", () => {
  it("gives China Chinese and yuan, Malaysia ringgit, Singapore its own dollar, and everyone else English and US dollars", () => {
    expect(marketFor("CN")).toEqual({ locale: "zh-CN", currency: "CNY" });
    expect(marketFor("my")).toEqual({ locale: "en-US", currency: "MYR" });
    expect(marketFor("SG")).toEqual({ locale: "en-US", currency: "SGD" });
    expect(marketFor("JP")).toEqual({ locale: "en-US", currency: "USD" });
    expect(marketFor("TW")).toEqual({ locale: "en-US", currency: "USD" });
  });

  it("knows a country code from anything else", () => {
    expect([
      isCountryCode("SG"),
      isCountryCode("sg"),
      isCountryCode("ZZ"),
      isCountryCode(""),
      isCountryCode(null),
    ]).toEqual([true, true, false, false, false]);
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
    expect(regionGroups([])).toEqual([
      { region: "southeast_asia", codes: ["SG"] },
    ]);
  });
});

describe("the part of the map a region shows", () => {
  it("centres on its countries and zooms in further when they sit closer together", () => {
    const near = frameFor(["SG", "MY"]);
    const far = frameFor(["SG", "US", "GB", "AU"]);
    expect(near.scale).toBeGreaterThan(far.scale);
    expect(near.scale).toBeLessThanOrEqual(2.4);
    expect(far.scale).toBeGreaterThanOrEqual(1);
    expect(frameFor(["ZZ"])).toEqual({
      cx: WORLD_GRID.cols / 2,
      cy: WORLD_GRID.rows / 2,
      scale: 1,
    });
  });

  it("puts the region's centre in the middle of the canvas at any zoom, moved by the visitor's drag", () => {
    const frame = frameFor(["SG", "MY"]);
    for (const zoom of [0.6, 1, 4]) {
      const view = viewOf(frame, zoom, { x: 0, y: 0 });
      expect(view.x + frame.cx * view.scale).toBeCloseTo(WORLD_GRID.cols / 2);
      expect(view.y + frame.cy * view.scale).toBeCloseTo(WORLD_GRID.rows / 2);
    }
    const dragged = viewOf(frame, 1, { x: 10, y: -4 });
    const still = viewOf(frame, 1, { x: 0, y: 0 });
    expect([dragged.x - still.x, dragged.y - still.y]).toEqual([10, -4]);
  });

  it("lets a drag go round the world for ever by bringing it back within one world", () => {
    const world = WORLD_GRID.cols * 2;
    expect(wrapPan(world + 5, 2)).toBeCloseTo(5);
    expect(wrapPan(-world * 3 - 7, 2)).toBeCloseTo(-7);
    expect(Math.abs(wrapPan(12345.6, 2))).toBeLessThanOrEqual(world / 2);
    expect(wrapPan(3, 2)).toBe(3);
  });

  it("draws each dot as a zero-length stroke", () => {
    expect(dotPath([1, 2, 30, 4])).toBe("M1 2h0M30 4h0");
  });
});

describe("flags that sit on the map", () => {
  it("pushes flags that share a spot apart until none overlap", () => {
    const placed = spreadApart(
      [
        { code: "MY", x: 117.4, y: 28.6 },
        { code: "BN", x: 117.3, y: 28.2 },
        { code: "SG", x: 113, y: 29.5 },
        { code: "ID", x: 117.1, y: 30.1 },
      ],
      2,
    );
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        expect(
          Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y),
        ).toBeGreaterThan(1.9);
      }
    }
    expect(placed.map((p) => p.code)).toEqual(["MY", "BN", "SG", "ID"]);
  });

  it("separates two flags on exactly the same spot", () => {
    const [a, b] = spreadApart(
      [
        { code: "A", x: 5, y: 5 },
        { code: "B", x: 5, y: 5 },
      ],
      2,
    );
    expect(Math.abs(a.x - b.x)).toBeCloseTo(2);
  });

  it("moves only the other flag away from one that is held in place", () => {
    const [held, other] = spreadApart(
      [
        { code: "SG", x: 10, y: 10, fixed: true },
        { code: "ID", x: 11, y: 10 },
      ],
      3,
    );
    expect(held).toMatchObject({ x: 10, y: 10 });
    expect(other.x).toBeCloseTo(13);
  });

  it("leaves flags that are already apart where they are", () => {
    const far = [
      { code: "US", x: 32, y: 14 },
      { code: "CA", x: 31.9, y: 6.6 },
    ];
    expect(spreadApart(far, 2)).toEqual(far);
  });

  it("keeps a flag on the copy of the world nearest the middle of the screen", () => {
    expect(nearestCopy(72, 1)).toBe(72);
    expect(nearestCopy(72 + WORLD_GRID.cols, 1)).toBe(72);
    expect(nearestCopy(-100, 2)).toBe(188);
  });
});
