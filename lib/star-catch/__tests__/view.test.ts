import { describe, expect, it } from "vitest";
import { starX, starY } from "../path";
import { RULES } from "../rules";
import { buildStars } from "../schedule";
import { fieldRect, fieldToView, fitField, starMotionF, starPosF, viewToField } from "../view";

describe("view", () => {
  it("fits the field at one scale, centred", () => {
    const v = fitField({ left: 10, top: 100, width: 1440, height: 600 }, "wide");
    expect(v.s).toBeCloseTo(0.75);
    expect(v.width).toBeCloseTo(1200);
    expect(v.height).toBeCloseTo(600);
    expect(v.ox).toBeCloseTo(10 + 120);
    expect(v.oy).toBeCloseTo(100);
  });

  it("maps field to view and back, rounding half up", () => {
    const v = fitField({ left: 0, top: 84, width: 390, height: 600 }, "tall");
    for (const [x, y] of [[0, 0], [900, 1200], [451, 77], [3, 1199]]) {
      const p = fieldToView(v, x, y);
      expect(viewToField(v, p.x, p.y)).toEqual({ x, y });
    }
    const exact = fitField({ left: 0, top: 0, width: 450, height: 600 }, "tall");
    expect(exact.s).toBe(0.5);
    expect(viewToField(exact, 5.25, 10)).toEqual({ x: 11, y: 20 });
    expect(viewToField(exact, 5.24, 9.74)).toEqual({ x: 10, y: 19 });
  });

  it("gives no field under 220 px tall", () => {
    expect(fieldRect({ vw: 844, top: 88, floor: 300, field: "wide" })).toBeNull();
    const ok = fieldRect({ vw: 1440, top: 88, floor: 760, field: "wide" });
    expect(ok).not.toBeNull();
    expect(ok!.height).toBeGreaterThanOrEqual(220);
    expect(ok!.oy).toBeGreaterThanOrEqual(88);
    expect(ok!.oy + ok!.height).toBeLessThanOrEqual(760 + 1e-9);
    expect(fieldRect({ vw: 390, top: 84, floor: 84, field: "tall" })).toBeNull();
  });

  it("starPosF agrees with the integer path and starMotionF differentiates it", () => {
    for (const s of buildStars(RULES, 99, "tall")) {
      for (const e of [0, 17, Math.floor(s.lifeMs / 2), s.lifeMs - 1]) {
        const p = starPosF(s, e);
        expect(Math.floor(p.x + 1e-9)).toBe(starX(s, e));
        expect(Math.floor(p.y + 1e-9)).toBe(starY(s, e));
        const m = starMotionF(s, e);
        const q = starPosF(s, e + 0.001);
        expect(m.vx).toBeCloseTo((q.x - p.x) / 0.001, 3);
        expect(m.vy).toBeCloseTo((q.y - p.y) / 0.001, 3);
        const m2 = starMotionF(s, e + 1);
        expect(m.ax).toBeCloseTo(m2.vx - m.vx, 9);
        if (!s.curve) expect(m.ax).toBe(0);
      }
    }
  });
});
