import { describe, expect, it } from "vitest";
import { drawingRatio, ISLAND_CENTRE, islandLayout, WAYPOINTS, walkable } from "@/components/explore/explore-scene";

describe("drawingRatio", () => {
  it("draws a laptop's screen at its full density", () => {
    expect(drawingRatio(1470, 956, 2, false)).toBe(2);
    expect(drawingRatio(1440, 900, 1, false)).toBe(1);
  });

  it("draws a phone at 2 at most, whatever its density", () => {
    expect(drawingRatio(393, 852, 3, false)).toBe(2);
  });

  it("keeps a big screen near the budget instead of 2.5 times over it", () => {
    const r = drawingRatio(2560, 1440, 2, false);
    expect(r).toBeLessThan(1.3);
    expect(2560 * r * 1440 * r).toBeCloseTo(6_000_000, -3);
  });

  it("never draws softer than the CSS pixels to stay under the budget", () => {
    expect(drawingRatio(3840, 2160, 1, false)).toBe(1);
  });

  it("follows a zoomed-out page below 1", () => {
    expect(drawingRatio(1440, 900, 0.5, false)).toBe(0.5);
  });

  it("draws one pixel per CSS pixel while the window is being resized", () => {
    expect(drawingRatio(1470, 956, 2, true)).toBe(1);
    expect(drawingRatio(1440, 900, 0.5, true)).toBe(0.5);
  });
});

describe("islandLayout", () => {
  const rows = [
    { size: [1440, 900], portrait: false, scale: 1.04, position: [-0.3432, -0.728, 1.636], horizon: 553 },
    { size: [1280, 600], portrait: false, scale: 1.196, position: [-0.39468, -0.8372, 1.3864], horizon: 368 },
    { size: [390, 844], portrait: true, scale: 0.75, position: [-0.2475, -0.525, 0.47], horizon: 557 },
    { size: [1024, 768], portrait: false, scale: 0.8667, position: [-0.286, -0.6067, 1.9133], horizon: 472 },
    { size: [768, 1024], portrait: true, scale: 1.05, position: [-0.3465, -0.735, -0.01], horizon: 676 },
    { size: [360, 640], portrait: true, scale: 0.9131, position: [-0.3013, -0.6392, 0.2091], horizon: 423 },
  ] as const;

  it.each(rows)("places the island at $size.0 x $size.1 as the concept art measured", ({ size, portrait, scale, position, horizon }) => {
    const plan = islandLayout(size[0], size[1]);
    expect(plan.portrait).toBe(portrait);
    expect(plan.scale).toBeCloseTo(scale, 3);
    plan.position.forEach((v, i) => expect(v).toBeCloseTo(position[i]!, 3));
    expect(Math.abs(plan.horizonY - horizon)).toBeLessThan(1.5);
  });

  it("pins the front waterline wherever the scale lands", () => {
    for (const [w, h] of [[1440, 900], [1280, 600], [1024, 768], [1920, 1080], [844, 390]] as const) {
      const plan = islandLayout(w, h);
      expect(plan.position[2] + 1.6 * plan.scale).toBeCloseTo(3.3, 6);
    }
    for (const [w, h] of [[390, 844], [360, 640], [768, 1024], [390, 664]] as const) {
      const plan = islandLayout(w, h);
      expect(plan.position[2] + 1.6 * plan.scale).toBeCloseTo(1.67, 6);
    }
  });

  it("centres x = 0.33 of the island on the screen's middle", () => {
    for (const [w, h] of [[1440, 900], [390, 844], [800, 800]] as const) {
      const plan = islandLayout(w, h);
      expect(plan.position[0] + 0.33 * plan.scale).toBeCloseTo(0, 9);
    }
  });

  it("puts the sun and moon wheel in the middle in landscape and on an ellipse in portrait", () => {
    expect(islandLayout(1440, 900).wheel).toEqual({ x: 0.5, r: 0.672, ry: 0.672 });
    expect(islandLayout(1280, 600).wheel.x).toBe(0.5);
    expect(islandLayout(1280, 600).wheel.r).toBeCloseTo(0.68, 6);
    const phone = islandLayout(390, 844).wheel;
    expect(phone.x).toBe(0);
    expect(phone.r).toBeCloseTo(0.34, 6);
    expect(phone.ry).toBe(0.44);
  });
});

describe("the walk graph", () => {
  const byId = new Map(WAYPOINTS.map((w) => [w.id, w]));

  it("has the island's centre as its game waypoint", () => {
    expect(byId.get("C")).toMatchObject({ x: ISLAND_CENTRE.x, z: ISLAND_CENTRE.z, use: "game" });
    expect(WAYPOINTS.filter((w) => w.use === "stargaze").map((w) => w.id).sort()).toEqual(["B", "G"]);
  });

  it.each(WAYPOINTS)("waypoint $id stands on walkable ground", (w) => {
    expect(walkable(w.x, w.z)).toBe(true);
  });

  it("links both ways", () => {
    for (const w of WAYPOINTS) for (const id of w.links) expect(byId.get(id)?.links).toContain(w.id);
  });

  it.each(WAYPOINTS.flatMap((w) => w.links.map((to) => [w.id, to] as const)))("keeps every clearance walking %s to %s", (from, to) => {
    const a = byId.get(from)!;
    const b = byId.get(to)!;
    for (let i = 0; i <= 100; i += 1) {
      const t = i / 100;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      expect(walkable(x, z), `${from} to ${to} at ${t}`).toBe(true);
    }
  });

  it("says no to the knoll, the flowers, the stones, the reeds and the sea", () => {
    expect(walkable(1.7, 0.25)).toBe(false);
    expect(walkable(-1.2, 0.95)).toBe(false);
    expect(walkable(0.1, -1.2)).toBe(false);
    expect(walkable(-1.3, -0.95)).toBe(false);
    expect(walkable(0, 2)).toBe(false);
  });
});
