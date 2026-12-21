import { describe, expect, it } from "vitest";
import { rng } from "../prng";

describe("rng (Mulberry32)", () => {
  it("matches the design's vectors", () => {
    expect(rng(1, 1).next()).toBe(2197834832);
    expect(rng(1, 1).below(1000)).toBe(511);
    expect(rng(0xffffffff, 4).range(-5, 5)).toBe(-1);
  });

  it("gives independent streams", () => {
    expect(rng(1, 2).next()).not.toBe(rng(1, 1).next());
    const a = rng(7, 3);
    const b = rng(7, 3);
    for (let i = 0; i < 1000; i += 1) expect(a.next()).toBe(b.next());
  });

  it("keeps range inclusive and inside its bounds", () => {
    const r = rng(42, 9);
    const seen = new Set<number>();
    for (let i = 0; i < 5000; i += 1) {
      const v = r.range(-3, 3);
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThanOrEqual(3);
      seen.add(v);
    }
    expect(seen.size).toBe(7);
  });
});
