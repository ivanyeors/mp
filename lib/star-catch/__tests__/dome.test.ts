import { describe, expect, it } from "vitest";
import { starIn } from "@/components/explore/star-catch-fx";
import { FIELDS, type FieldId } from "../field";
import { depthPct, reachAt, starX, starY } from "../path";
import { rng } from "../prng";
import { RULES } from "../rules";
import { createRound, tap, touch, type Round } from "../round";
import { buildStars, type Star } from "../schedule";
import { depthF, fieldRect, fieldToView, reachF, settingF, starMotionF, starPosF, viewToField, type ViewRect } from "../view";

const FIELD_IDS: FieldId[] = ["wide", "tall"];
const SEEDS = 120;
const seedOf = (i: number) => Math.imul(i + 1, 2654435761) >>> 0;

const VIEWS: Record<FieldId, ViewRect> = {
  wide: fieldRect({ vw: 1440, top: 88, floor: 561.65, field: "wide" })!,
  tall: fieldRect({ vw: 390, top: 84, floor: 589.81, field: "tall" })!,
};

type Start = "left" | "right" | "top" | "high";

function startOf(s: Star, field: FieldId): Start {
  if (s.x0 < 0) return "left";
  if (s.x0 > FIELDS[field].w) return "right";
  return s.y0 < 0 ? "top" : "high";
}

function quantile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * p)];
}

describe("the sky dome: where stars fly", () => {
  for (const field of FIELD_IDS) {
    const { w } = FIELDS[field];
    const hz = RULES.sky.horizon[field];

    it(`${field}: every star starts in the upper sky, never moves up or back, and sets on the horizon`, () => {
      for (let i = 0; i < SEEDS; i += 1) {
        for (const s of buildStars(RULES, seedOf(i), field)) {
          expect(s.y0).toBeLessThanOrEqual(Math.floor((hz * 40) / 100));
          let px = starX(s, 0);
          let py = starY(s, 0);
          const dir = Math.sign(s.x2 - s.x0);
          for (let e = 1; e <= s.lifeMs; e += 1) {
            const x = starX(s, e);
            const y = starY(s, e);
            if (y < py || (x - px) * dir < 0) throw new Error(`seed ${seedOf(i)} star ${s.index} turns back at e=${e}`);
            px = x;
            py = y;
          }
          expect([starX(s, s.lifeMs), starY(s, s.lifeMs)]).toEqual([s.x2, hz]);
          expect(s.x2 >= 0 && s.x2 <= w).toBe(true);
        }
      }
    });

    it(`${field}: starts and directions are spread, with long sweeps from each side and near-vertical drops`, () => {
      const starts: Record<Start, number> = { left: 0, right: 0, top: 0, high: 0 };
      let rightward = 0;
      let leftward = 0;
      let vertical = 0;
      let sweeps = 0;
      let total = 0;
      for (let i = 0; i < SEEDS; i += 1) {
        for (const s of buildStars(RULES, seedOf(i), field)) {
          total += 1;
          starts[startOf(s, field)] += 1;
          const run = s.x2 - s.x0;
          if (run > 0) rightward += 1;
          if (run < 0) leftward += 1;
          if (Math.abs(run) * 100 < 8 * w) vertical += 1;
          if (Math.abs(run) * 100 > 55 * w) sweeps += 1;
        }
      }
      for (const k of ["left", "right", "top", "high"] as const) expect(starts[k] / total).toBeGreaterThan(0.12);
      expect(rightward / total).toBeGreaterThan(0.35);
      expect(leftward / total).toBeGreaterThan(0.35);
      expect(vertical / total).toBeGreaterThan(0.03);
      expect(sweeps / total).toBeGreaterThan(0.15);
      for (const kind of ["gold", "rainbow"] as const) {
        const seen = new Set<Start>();
        for (let i = 0; i < SEEDS; i += 1) for (const s of buildStars(RULES, seedOf(i), field)) if (s.kind === kind) seen.add(startOf(s, field));
        expect([...seen].sort()).toEqual(["high", "left", "right", "top"]);
      }
    });

    it(`${field}: a path is more sideways high up and steeper as it nears the horizon`, () => {
      for (let i = 0; i < SEEDS; i += 1) {
        for (const s of buildStars(RULES, seedOf(i), field)) {
          const startSlope = (s.y1 - s.y0) * Math.abs(s.x2 - s.x1);
          const endSlope = (s.y2 - s.y1) * Math.abs(s.x1 - s.x0);
          expect(startSlope).toBeLessThanOrEqual(endSlope + (s.y2 - s.y0));
        }
      }
    });
  }
});

describe("speeds", () => {
  const lives: Record<Star["kind"], number[]> = { star: [], gold: [], rainbow: [], turquoise: [] };
  const early: number[] = [];
  const late: number[] = [];
  const counts: Record<Star["kind"], number[]> = { star: [], gold: [], rainbow: [], turquoise: [] };
  for (let i = 0; i < 400; i += 1) {
    for (const field of FIELD_IDS) {
      const stars = buildStars(RULES, seedOf(i), field);
      for (const k of ["star", "gold", "rainbow", "turquoise"] as const) counts[k].push(stars.filter((s) => s.kind === k).length);
      for (const s of stars) {
        lives[s.kind].push(s.lifeMs);
        if (s.kind === "star" && s.spawnMs < 15000) early.push(s.lifeMs);
        if (s.kind === "star" && s.spawnMs >= 40000 && s.spawnMs < 55000) late.push(s.lifeMs);
      }
    }
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

  it("ordinary stars spread from slow to quick, most in the middle, and quicken a little over the round", () => {
    const l = lives.star;
    expect(Math.min(...l)).toBeGreaterThanOrEqual(750);
    expect(Math.max(...l)).toBeLessThanOrEqual(4500);
    expect(quantile(l, 0.05)).toBeLessThan(1400);
    expect(quantile(l, 0.95)).toBeGreaterThan(3500);
    expect(quantile(l, 0.25)).toBeGreaterThan(1700);
    expect(quantile(l, 0.75)).toBeLessThan(3300);
    expect(quantile(l, 0.5)).toBeGreaterThan(2100);
    expect(quantile(l, 0.5)).toBeLessThan(3000);
    expect(mean(late)).toBeLessThan(mean(early) * 0.95);
    expect(new Set(l).size).toBeGreaterThan(2000);
  });

  it("gold and rainbow are random above a fast floor and far quicker than ordinary stars", () => {
    for (const [kind, lo, hi] of [
      ["gold", 550, 900],
      ["rainbow", 400, 700],
    ] as const) {
      const l = lives[kind];
      expect(Math.min(...l)).toBe(lo);
      expect(Math.max(...l)).toBe(hi);
      expect(new Set(l).size).toBeGreaterThan((hi - lo) / 2);
      expect(Math.max(...l)).toBeLessThan(Math.max(...lives.star));
      expect(quantile(l, 0.5) * 3).toBeLessThan(quantile(lives.star, 0.5));
    }
    expect(RULES.kinds.gold.cueMs).toBeGreaterThan(0);
    expect(RULES.kinds.rainbow.cueMs).toBeGreaterThan(0);
  });

  it("turquoise stars are slow, 6 to 8 s, slower than any ordinary star, and never two at once", () => {
    const l = lives.turquoise;
    expect(Math.min(...l)).toBeGreaterThanOrEqual(6000);
    expect(Math.min(...l)).toBeLessThan(6050);
    expect(Math.max(...l)).toBeLessThanOrEqual(8000);
    expect(Math.max(...l)).toBeGreaterThan(7950);
    expect(new Set(l).size).toBeGreaterThan(500);
    expect(Math.min(...l)).toBeGreaterThan(Math.max(...lives.star));
    for (let i = 0; i < 400; i += 1) {
      for (const field of FIELD_IDS) {
        const [a, b] = buildStars(RULES, seedOf(i), field).filter((s) => s.kind === "turquoise");
        expect(a.endMs).toBeLessThanOrEqual(b.spawnMs);
        expect(b.endMs).toBeLessThanOrEqual(RULES.durationMs);
      }
    }
    expect(RULES.kinds.turquoise.cueMs).toBe(0);
  });

  it("keeps about today's counts: 73 to 80 ordinary, 5 gold, 4 rainbow, 2 turquoise, every one ending by 60 s", () => {
    expect(Math.min(...counts.star)).toBeGreaterThanOrEqual(73);
    expect(Math.max(...counts.star)).toBeLessThanOrEqual(80);
    expect(new Set(counts.gold)).toEqual(new Set([5]));
    expect(new Set(counts.rainbow)).toEqual(new Set([4]));
    expect(new Set(counts.turquoise)).toEqual(new Set([2]));
    for (let i = 0; i < 50; i += 1) for (const s of buildStars(RULES, seedOf(i), "tall")) expect(s.endMs).toBeLessThanOrEqual(RULES.durationMs);
  });
});

describe("perspective: what is drawn is what is caught", () => {
  it("the reach shrinks to 60% at the horizon, in integers, matching the drawn scale", () => {
    for (const field of FIELD_IDS) {
      const hz = RULES.sky.horizon[field];
      expect(depthPct(RULES.sky, field, -50)).toBe(100);
      expect(depthPct(RULES.sky, field, 0)).toBe(100);
      expect(depthPct(RULES.sky, field, hz)).toBe(60);
      expect(depthPct(RULES.sky, field, hz + 40)).toBe(60);
      for (const kind of ["star", "gold", "rainbow"] as const) {
        const r = RULES.kinds[kind].radius[field];
        const s = { radius: r } as Star;
        expect(reachAt(RULES.sky, field, s, 0)).toBe(r);
        expect(reachAt(RULES.sky, field, s, hz)).toBe(Math.floor((r * 60) / 100));
        let last = r;
        for (let y = 0; y <= hz; y += 1) {
          const got = reachAt(RULES.sky, field, s, y);
          expect(Number.isSafeInteger(got)).toBe(true);
          expect(got).toBeLessThanOrEqual(last);
          expect(Math.abs(got - reachF(r, field, y))).toBeLessThan(2);
          last = got;
        }
      }
    }
  });

  it("starIn draws a star at its perspective scale, dimmer low down, and gone as it sets", () => {
    for (const field of FIELD_IDS) {
      const rect = VIEWS[field];
      const stars = buildStars(RULES, 7, field);
      for (const s of stars) {
        const top = starIn(rect, s, 0);
        const mid = starIn(rect, s, Math.floor(s.lifeMs / 2));
        const set = starIn(rect, s, s.lifeMs - 1);
        expect(top.scale).toBeCloseTo(depthF(field, starPosF(s, 0).y), 9);
        expect(set.scale!).toBeLessThan(0.62);
        expect(set.scale!).toBeGreaterThanOrEqual(0.6);
        expect(mid.scale!).toBeGreaterThanOrEqual(set.scale!);
        expect(set.alpha!).toBeLessThan(0.05);
        expect(top.alpha!).toBeGreaterThanOrEqual(mid.alpha! - 1e-9);
      }
      expect(settingF(field, RULES.sky.horizon[field])).toBe(0);
      expect(settingF(field, 0)).toBe(1);
    }
  });

  it("a tap on the drawn star anywhere along its path catches it, and a tap that visibly misses does not", () => {
    let hits = 0;
    let misses = 0;
    for (const field of FIELD_IDS) {
      const rect = VIEWS[field];
      const { w, h } = FIELDS[field];
      for (let i = 0; i < 30; i += 1) {
        const seed = seedOf(i);
        const base = createRound(RULES, seed, field);
        const stars = base.stars;
        const fresh = (): Round => ({ ...base, caught: stars.map(() => false), events: [], caughtBy: { ...base.caughtBy }, escapedBy: { ...base.escapedBy } });
        const r = rng(seed, 77);
        for (const s of stars) {
          for (const k of [0, 1, 2, 3, 4, 5]) {
            const e = Math.min(s.lifeMs - 1, Math.floor((s.lifeMs * k) / 5));
            const t = s.spawnMs + e;
            const m = starMotionF(s, e);
            const drawn = fieldToView(rect, m.x, m.y);
            const drawnReach = reachF(s.radius, field, m.y) * rect.s;
            const speed = Math.hypot(m.vx, m.vy) || 1;
            let nx = -m.vy / speed;
            let ny = m.vx / speed;
            if (nx * m.ax + ny * m.ay > 0) {
              nx = -nx;
              ny = -ny;
            }
            const spin = r.below(2) === 0 ? 1 : -1;
            for (const [gain, wanted] of [
              [0.85, true],
              [1.25, false],
            ] as const) {
              const along = wanted ? spin * 0.5 : 0;
              const ox = (nx * Math.sqrt(1 - along * along) + (m.vx / speed) * along) * gain * drawnReach;
              const oy = (ny * Math.sqrt(1 - along * along) + (m.vy / speed) * along) * gain * drawnReach;
              const p = viewToField(rect, drawn.x + ox, drawn.y + oy);
              if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
              const round = fresh();
              const others = round.stars.some((o) => o.index !== s.index && o.spawnMs <= t && t < o.endMs && touch(round, o, t, p.x, p.y)[1] >= 0);
              if (others) continue;
              expect(tap(round, t, p.x, p.y)).toBe(true);
              const ev = round.events[round.events.length - 1];
              const caught = ev.type === "catch" && ev.star === s.index;
              if (caught !== wanted) throw new Error(`${field} seed ${seed} star ${s.index} e=${e} gain ${gain}: ${ev.type}`);
              if (wanted) hits += 1;
              else misses += 1;
            }
          }
        }
      }
    }
    expect(hits).toBeGreaterThan(3000);
    expect(misses).toBeGreaterThan(3000);
  }, 60_000);
});

describe("integers over the extremes", () => {
  it("every path product and reach stays a safe integer for the longest life, widest coordinates and largest radius", () => {
    const life = Math.max(RULES.spawn.star.lifeMs[1], RULES.spawn.gold.lifeMs[1], RULES.spawn.rainbow.lifeMs[1]);
    for (const field of FIELD_IDS) {
      const { w, h } = FIELDS[field];
      const r = Math.max(...(["star", "gold", "rainbow"] as const).map((k) => RULES.kinds[k].radius[field]));
      const hz = RULES.sky.horizon[field];
      for (const [x0, x1, x2] of [
        [-r, -r, w],
        [w + r, w + r, 0],
        [-r, w + r, w + r],
      ]) {
        const s: Star = { index: 0, kind: "star", spawnMs: 0, lifeMs: life, endMs: life, radius: r, curve: true, x0, y0: -r, x1, y1: hz, x2, y2: hz };
        for (const e of [0, 1, Math.floor(life / 2), life - 1, life]) {
          const u = life - e;
          for (const p of [x0, x1, x2, -r, hz, h + r]) expect(Number.isSafeInteger(u * u * p + 2 * u * e * p + e * e * p)).toBe(true);
          expect(Number.isSafeInteger(starX(s, e)) && Number.isSafeInteger(starY(s, e))).toBe(true);
          const d = (w + 2 * r) ** 2 + (h + 2 * r) ** 2;
          expect(Number.isSafeInteger(d * RULES.nearFactor ** 2)).toBe(true);
        }
        expect(Number.isSafeInteger((100 - RULES.sky.farPct) * hz)).toBe(true);
        expect(Number.isSafeInteger(r * 100)).toBe(true);
      }
    }
  });
});
