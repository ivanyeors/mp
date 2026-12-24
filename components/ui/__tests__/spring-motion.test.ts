import { describe, expect, it } from "vitest";
import { BADGE_SPRING, PRESS_SPRING, springValues } from "../spring-motion";

const frames = (values: number[]) => values.length - 1;

describe("springValues", () => {
  it.each([
    ["hover", 1, 1.02, 5, 7],
    ["press", 1.02, 0.95, 6, 9],
    ["release", 0.95, 1.02, 6, 9],
    ["leave", 1.02, 1, 5, 7],
  ])("%s starts and ends exactly, in as many frames as Motion took", (_, from, to, least, most) => {
    const values = springValues(from, to, PRESS_SPRING);
    expect(values[0]).toBe(from);
    expect(values.at(-1)).toBe(to);
    expect(frames(values)).toBeGreaterThanOrEqual(least);
    expect(frames(values)).toBeLessThanOrEqual(most);
  });

  it("moves towards the target without a jump", () => {
    const values = springValues(1.02, 0.95, PRESS_SPRING);
    const steps = values.slice(1).map((value, i) => Math.abs(value - values[i]!));
    expect(Math.max(...steps)).toBeLessThan(0.02);
  });

  it("lets the cart badge bounce to 1.12 and settle, as Motion did", () => {
    const values = springValues(0, 1, BADGE_SPRING);
    expect(Math.max(...values)).toBeCloseTo(1.12, 2);
    expect(Math.min(...values.slice(values.indexOf(Math.max(...values))))).toBeCloseTo(0.986, 2);
    expect(frames(values) * (1000 / 60)).toBeGreaterThan(400);
    expect(frames(values) * (1000 / 60)).toBeLessThan(700);
  });
});
