import { describe, expect, it, vi } from "vitest";

import {
  burstRing,
  createStarFx,
  HOLE,
  HOLE_R,
  HOLE_RIM,
  holeWindow,
  MAX_FLYING,
  POOL,
  qualityStep,
  roundEase,
  spiralAt,
  starIn,
  TRANSIENT,
  turnDir,
  woolAnchor,
  type Kind,
  type QualityState,
  type StarIn,
} from "@/components/explore/star-catch-fx";
import type { Star } from "@/lib/star-catch/schedule";
import { fitField, fieldToView, starPosF } from "@/lib/star-catch/view";
import { FX_DEMO_BURST, parseFxDemo } from "@/components/explore/star-catch-fx-demo";

const anchor = { x: 700, y: 560 };
const orbit = 1.15 * 44;

describe("spiralAt", () => {
  const a = { r0: 420, th0: Math.atan2(-300, -294), turn: 1.25 * Math.PI * 2 };
  const catchPoint = { x: anchor.x + a.r0 * Math.cos(a.th0), y: anchor.y + a.r0 * Math.sin(a.th0) };

  it("starts where the star was caught", () => {
    const p = spiralAt(a, 0, anchor, orbit);
    expect(p.x).toBeCloseTo(catchPoint.x, 9);
    expect(p.y).toBeCloseTo(catchPoint.y, 9);
  });

  it("ends in the wool's centre", () => {
    const p = spiralAt(a, 1, anchor, orbit);
    expect(p.x).toBeCloseTo(anchor.x, 9);
    expect(p.y).toBeCloseTo(anchor.y, 9);
  });

  it("is R = (1 - g)(r0 e^-5g + rho (1 - e^-5g)) at theta0 + turn g", () => {
    for (const g of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const e = Math.exp(-5 * g);
      const R = (1 - g) * (a.r0 * e + orbit * (1 - e));
      const th = a.th0 + a.turn * g;
      const p = spiralAt(a, g, anchor, orbit);
      expect(p.x).toBeCloseTo(anchor.x + R * Math.cos(th), 9);
      expect(p.y).toBeCloseTo(anchor.y + R * Math.sin(th), 9);
    }
  });

  it("crosses most of the distance early and circles near the wool's rim before it dives", () => {
    const at = (g: number) => {
      const p = spiralAt(a, g, anchor, orbit);
      return Math.hypot(p.x - anchor.x, p.y - anchor.y);
    };
    expect(at(0.3)).toBeLessThan(a.r0 * 0.4);
    expect(at(0.5)).toBeGreaterThan(orbit * 0.4);
    expect(at(0.5)).toBeLessThan(orbit * 1.2);
  });
});

describe("turnDir", () => {
  const woolR = 44;

  it("turns clockwise on screen for a star left of the sheep, and over the top", () => {
    expect(turnDir(-300, -200, 50, 120, woolR)).toBe(1);
    const a = { r0: Math.hypot(300, 200), th0: Math.atan2(-200, -300), turn: turnDir(-300, -200, 50, 120, woolR) * 0.9 * Math.PI * 2 };
    let over = false;
    let prev = spiralAt(a, 0, anchor, orbit);
    for (let g = 0.01; g < 0.4; g += 0.01) {
      const p = spiralAt(a, g, anchor, orbit);
      if (prev.x < anchor.x && p.x >= anchor.x) over = p.y < anchor.y;
      prev = p;
    }
    expect(over).toBe(true);
  });

  it("turns counter-clockwise for a star right of the sheep", () => {
    expect(turnDir(300, -200, -50, 120, woolR)).toBe(-1);
    expect(turnDir(woolR + 1, 0, 0, 0, woolR)).toBe(-1);
    expect(turnDir(-woolR - 1, 0, 0, 0, woolR)).toBe(1);
  });

  it("follows the star's own motion within woolR of the sheep's x", () => {
    expect(turnDir(10, -200, 100, 0, woolR)).toBe(1);
    expect(turnDir(10, -200, -100, 0, woolR)).toBe(-1);
  });
});

describe("qualityStep", () => {
  const state = (over: Partial<QualityState> = {}): QualityState => ({ quality: 2, ceiling: 2, avgMs: 30, slow: 0, fast: 0, ...over });

  it("drops a tier after 45 frames over 22 ms, not 44", () => {
    const s = state();
    for (let i = 0; i < 44; i += 1) qualityStep(s, 0.03);
    expect(s.quality).toBe(2);
    expect(qualityStep(s, 0.03)).toBe(true);
    expect(s.quality).toBe(1);
    for (let i = 0; i < 45; i += 1) qualityStep(s, 0.03);
    expect(s.quality).toBe(0);
    for (let i = 0; i < 200; i += 1) qualityStep(s, 0.03);
    expect(s.quality).toBe(0);
  });

  it("raises a tier after 300 frames under 14 ms, not 299", () => {
    const s = state({ quality: 0, avgMs: 8 });
    for (let i = 0; i < 299; i += 1) qualityStep(s, 0.008);
    expect(s.quality).toBe(0);
    qualityStep(s, 0.008);
    expect(s.quality).toBe(1);
  });

  it("never rises above the ceiling", () => {
    const s = state({ quality: 0, ceiling: 1, avgMs: 8 });
    for (let i = 0; i < 2000; i += 1) qualityStep(s, 0.008);
    expect(s.quality).toBe(1);
  });

  it("a frame between 14 and 22 ms resets both counts", () => {
    const s = state();
    for (let i = 0; i < 44; i += 1) qualityStep(s, 0.03);
    s.avgMs = 16;
    qualityStep(s, 0.016);
    for (let i = 0; i < 44; i += 1) qualityStep(s, 0.03);
    expect(s.quality).toBe(2);
  });
});

describe("burstRing", () => {
  it("has 117 transient slots after the 10 motes and the hole", () => {
    expect(TRANSIENT).toBe(117);
    expect(POOL - TRANSIENT).toBe(HOLE + 1);
  });

  it("overwrites the oldest of 117 on the 118th burst", () => {
    const ring = burstRing();
    const slots = Array.from({ length: 117 }, () => ring.next());
    expect(new Set(slots).size).toBe(117);
    expect(Math.min(...slots)).toBe(HOLE + 1);
    expect(Math.max(...slots)).toBe(POOL - 1);
    expect(ring.next()).toBe(slots[0]);
    expect(ring.next()).toBe(slots[1]);
  });
});

describe("roundEase", () => {
  it("reaches the night stop at 1,400 ms and starts and ends flat", () => {
    expect(roundEase(0, 1, 0, 1400)).toBe(0);
    expect(roundEase(0, 1, 700, 1400)).toBeCloseTo(0.5, 9);
    expect(roundEase(0, 1, 1400, 1400)).toBe(1);
    expect(roundEase(0, 1, 2000, 1400)).toBe(1);
    expect(roundEase(0, 1, 70, 1400)).toBeLessThan(0.01);
  });
});

describe("createStarFx", () => {
  const star = (id: number, kind: Kind, x: number): StarIn => ({ id, kind, x, y: 120, vx: 0, vy: 200, age: 0.5 });

  it("a seventh absorb lands the oldest at once", () => {
    const onLand = vi.fn();
    const fx = createStarFx({ reducedMotion: false, onLand });
    fx.resize(1440, 900);
    fx.setAnchor(720, 600, 44, 0.5);
    const list = [star(1, 1, 100), ...Array.from({ length: 6 }, (_, i) => star(i + 2, 0, 200 + i * 100))];
    fx.setStars(list);
    fx.update(1 / 60, 1);
    for (let i = 1; i <= 6; i += 1) fx.absorb(i);
    fx.update(1 / 60, 1.01);
    expect(onLand).not.toHaveBeenCalled();
    expect(fx.stats().flying).toBe(MAX_FLYING);
    fx.absorb(7);
    fx.update(1 / 60, 1.02);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(onLand).toHaveBeenCalledWith(1);
    expect(fx.stats().flying).toBe(MAX_FLYING);
    fx.dispose();
  });

  it("returns the time to landing, and onLand fires once for each kind", () => {
    const onLand = vi.fn();
    const fx = createStarFx({ reducedMotion: false, onLand });
    fx.resize(390, 844);
    fx.setAnchor(195, 560, 30);
    fx.setStars([star(1, 0, 50), star(2, 1, 150), star(3, 2, 250)]);
    fx.update(1 / 60, 0);
    expect([fx.absorb(1), fx.absorb(2), fx.absorb(3)]).toEqual([580, 760, 1010]);
    expect(fx.absorb(1)).toBe(0);
    for (let t = 0; t < 1.2; t += 1 / 60) fx.update(1 / 60, t);
    expect(onLand.mock.calls.map((c) => c[0])).toEqual([0, 1, 2]);
    fx.dispose();
  });

  it("in reduced motion: no trails, no well, no warp; the caught star fades where it was in 150 ms", () => {
    const onLand = vi.fn();
    const fx = createStarFx({ reducedMotion: true, onLand });
    fx.resize(1440, 900);
    fx.setAnchor(720, 600, 44);
    fx.setNight(1);
    fx.setStars([star(1, 2, 400), star(2, 0, 600)]);
    fx.update(1 / 60, 0);
    expect(fx.stats().trails).toBe(0);
    expect(fx.stats().stars).toBe(3);
    expect(fx.absorb(1)).toBe(150);
    for (let t = 0; t < 0.3; t += 1 / 60) {
      fx.update(1 / 60, t);
      expect(fx.stats().well).toBe(false);
      expect(fx.stats().warp).toBe(0);
      expect(fx.glow.kick).toBe(0);
    }
    expect(onLand).toHaveBeenCalledWith(2);
    fx.dispose();
  });

  it("draws nothing by day with no round, and only the motes at night", () => {
    const fx = createStarFx({ reducedMotion: false });
    fx.resize(1440, 900);
    fx.setAnchor(720, 600, 44);
    fx.setNight(0);
    fx.update(1 / 60, 0);
    const visible = () => [...fx.over.children, ...fx.front.children].filter((o) => o.visible).length;
    expect(visible()).toBe(0);
    fx.setNight(1);
    fx.update(1 / 60, 0.1);
    expect(visible()).toBe(1);
    fx.dispose();
  });
});

describe("the hole", () => {
  it("is 0.20, 0.32 and 0.49 of the wool's radius for star, gold and rainbow", () => {
    expect([...HOLE_R]).toEqual([0.2, 0.32, 0.49]);
  });

  it("opens for at most 220 ms around an ordinary star's landing, longer for gold, the whole flight for a rainbow", () => {
    const star = holeWindow(0, 1, 1.58);
    expect(star.until - star.start).toBeLessThanOrEqual(0.22 + 1e-9);
    expect(star.start).toBeLessThan(1.58);
    expect(star.until).toBeGreaterThan(1.58);
    const gold = holeWindow(1, 1, 1.76);
    expect(gold.until - gold.start).toBeGreaterThan(0.22);
    expect(gold.start).toBeGreaterThan(1);
    expect(holeWindow(2, 1, 2.01)).toEqual({ start: 1, until: 2.01 + 0.18 });
  });

  it("anchors on the wool's upper back, lifted until an ordinary star's hole clears the top of the face", () => {
    const woolR = 30;
    const face = { x: 700, y: 588 };
    const low = woolAnchor({ x: 702, y: 590 }, face, woolR);
    expect(low.x).toBe(702);
    expect(low.y + HOLE_R[0] * HOLE_RIM * woolR).toBeCloseTo(face.y, 9);
    expect(woolAnchor({ x: 702, y: 560 }, face, woolR)).toEqual({ x: 702, y: 560 });
  });

  function holeOf(fx: ReturnType<typeof createStarFx>) {
    const bursts = fx.over.children.find((o) => o.renderOrder === 22) as unknown as { geometry: { attributes: Record<string, { getX(i: number): number; getY(i: number): number; getZ(i: number): number }> } };
    const t = bursts.geometry.attributes.aT!;
    return { start: t.getX(HOLE), life: t.getY(HOLE), size: t.getZ(HOLE) };
  }

  it("in eight catches 700 ms apart with one gold, each star's hole is 0.20 woolR and open at most 220 ms, the gold's 0.32 woolR", () => {
    const fx = createStarFx({ reducedMotion: false });
    fx.resize(1440, 900);
    fx.setAnchor(720, 580, 30, 0.5, 0.4);
    const seen = new Map<number, { start: number; life: number; r: number }>();
    let t = 0;
    let next = 0;
    while (t < 10) {
      t += 1 / 60;
      fx.setStars(FX_DEMO_BURST.slice(next).map((c, j) => ({ id: next + j + 1, kind: c.kind, x: 300 + j * 40, y: 100, vx: 0, vy: 200, age: 0.5 })));
      fx.update(1 / 60, t);
      while (next < FX_DEMO_BURST.length && t >= FX_DEMO_BURST[next]!.at) {
        fx.absorb(next + 1);
        next += 1;
      }
      const h = holeOf(fx);
      if (h.life > 0) seen.set(h.start, { start: h.start, life: h.life, r: (h.size * 0.56 * 1.7) / 30 });
    }
    const holes = [...seen.values()];
    expect(holes).toHaveLength(8);
    const stars = holes.filter((h) => Math.abs(h.r - 0.2) < 1e-6);
    const gold = holes.filter((h) => Math.abs(h.r - 0.32) < 1e-6);
    expect(stars).toHaveLength(7);
    expect(gold).toHaveLength(1);
    for (const h of stars) expect(h.life).toBeLessThanOrEqual(0.22 + 1e-6);
    holes.sort((a, b) => a.start - b.start);
    holes.slice(1).forEach((h, i) => expect(h.start).toBeGreaterThanOrEqual(holes[i]!.start + holes[i]!.life - 1e-6));
    fx.dispose();
  });

  it("the burst demo is eight ordinary catches 700 ms apart with one gold", () => {
    expect(FX_DEMO_BURST).toHaveLength(8);
    expect(FX_DEMO_BURST.filter((b) => b.kind === 1)).toHaveLength(1);
    expect(FX_DEMO_BURST.filter((b) => b.kind === 0)).toHaveLength(7);
    FX_DEMO_BURST.slice(1).forEach((b, i) => expect(b.at - FX_DEMO_BURST[i]!.at).toBeCloseTo(0.7, 9));
    expect(parseFxDemo("demo", "5", "burst", undefined)).toMatchObject({ kind: 0, burst: true });
    expect(parseFxDemo("demo", "5", "gold", undefined)).toMatchObject({ kind: 1, burst: false });
  });
});

describe("starIn", () => {
  it("is the one conversion from field units to CSS px, px/s and px/s2", () => {
    const rect = fitField({ left: 0, top: 88, width: 1440, height: 520 }, "wide");
    const s: Star = { index: 9, kind: "rainbow", spawnMs: 0, lifeMs: 1100, endMs: 1100, radius: 44, curve: true, x0: 0, y0: 300, x1: 800, y1: 0, x2: 1600, y2: 400 };
    const e = 400;
    const got = starIn(rect, s, e);
    const at = fieldToView(rect, starPosF(s, e).x, starPosF(s, e).y);
    expect(got.id).toBe(9);
    expect(got.kind).toBe(2);
    expect(got.x).toBeCloseTo(at.x, 9);
    expect(got.y).toBeCloseTo(at.y, 9);
    const h = 0.5;
    const ahead = fieldToView(rect, starPosF(s, e + h).x, starPosF(s, e + h).y);
    const back = fieldToView(rect, starPosF(s, e - h).x, starPosF(s, e - h).y);
    expect(got.vx).toBeCloseTo(((ahead.x - back.x) / (2 * h)) * 1000, 3);
    expect(got.vy).toBeCloseTo(((ahead.y - back.y) / (2 * h)) * 1000, 3);
    expect(got.ay).toBeCloseTo(((ahead.y - 2 * got.y + back.y) / (h * h)) * 1e6, 0);
    expect(got.age).toBeCloseTo(0.4, 9);
  });
});
