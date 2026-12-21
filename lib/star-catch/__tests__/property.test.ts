import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FIELDS, type FieldId } from "../field";
import { starX, starY } from "../path";
import { RULES } from "../rules";
import { advance, createRound, end, replay, tap, tapAllowed, type Round } from "../round";
import { buildStars, type Star } from "../schedule";

const RUNS = { numRuns: 2000 };
const seedArb = fc.integer({ min: 0, max: 0xffffffff });
const fieldArb = fc.constantFrom<FieldId>("wide", "tall");

const stepArb = fc.record({
  dt: fc.integer({ min: 0, max: 300 }),
  frame: fc.boolean(),
  aim: fc.integer({ min: 0, max: 4 }),
  x: fc.integer({ min: -30, max: 1630 }),
  y: fc.integer({ min: -30, max: 1230 }),
  side: fc.integer({ min: -3, max: 3 }),
  turquoise: fc.integer({ min: 0, max: 4 }),
  chase: fc.integer({ min: 0, max: 2 }),
});

type Step = { dt: number; frame: boolean; aim: number; x: number; y: number; side: number; turquoise: number; chase: number };

const playArb = fc.array(stepArb, { minLength: 50, maxLength: 400, size: "max" });

function aimed(round: Round, t: number, step: Step) {
  if (step.aim === 0) return { x: step.x, y: step.y };
  const alive = round.stars.filter((s) => s.spawnMs <= t && t < s.endMs && !round.caught[s.index]);
  const turquoise = alive.filter((s) => s.kind === "turquoise");
  const mash = step.turquoise === 0 && turquoise.length > 0 && alive.every((s) => s.kind !== "rainbow");
  const live = mash ? turquoise : alive.filter((s) => s.kind !== "turquoise");
  if (live.length === 0) return { x: step.x, y: step.y };
  const rainbows = live.filter((s) => s.kind === "rainbow");
  const ranked = rainbows.length > 0 ? rainbows : live.filter((s) => s.kind !== "star");
  const pool = step.aim === 4 && ranked.length > 0 ? ranked : step.chase > 0 && rainbows.length > 0 ? rainbows : live;
  const s = pool[(step.x + 30) % pool.length];
  const e = t - s.spawnMs;
  const off = step.aim === 2 ? Math.floor((s.radius * (10 + step.side * 3)) / 10) : step.aim === 3 ? step.side * 7 : 0;
  return { x: starX(s, e) + off, y: starY(s, e) };
}

function playSteps(seed: number, field: FieldId, steps: Step[]) {
  const live = createRound(RULES, seed, field);
  const taps: number[] = [];
  let t = 0;
  for (const st of steps) {
    t += st.dt;
    if (st.frame) {
      advance(live, t);
      continue;
    }
    const { x, y } = aimed(live, t, st);
    if (tap(live, t, x, y)) taps.push(t, x, y);
  }
  return { live, taps };
}

function playLive(seed: number, field: FieldId, steps: Step[]) {
  const { live, taps } = playSteps(seed, field, steps);
  return { live, taps, result: end(live) };
}

const B0 = BigInt(0);
const B1 = BigInt(1);
const B2 = BigInt(2);

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== B0 && a < B0 !== b < B0 ? q - B1 : q;
}

function bigAt(s: Star, e: number, p0: number, p1: number, p2: number): number {
  const L = BigInt(s.lifeMs);
  const E = BigInt(e);
  const U = L - E;
  if (s.curve) return Number(floorDiv(U * U * BigInt(p0) + B2 * U * E * BigInt(p1) + E * E * BigInt(p2), L * L));
  return Number(floorDiv(U * BigInt(p0) + E * BigInt(p2), L));
}

describe("simulation properties", { timeout: 120000 }, () => {
  it("(a) live equals replay: the accepted taps replay to the same result and events", () => {
    const seen = { rainbow: 0, gold: 0, turquoise: 0, x3: 0, x5: 0, near: 0, rush: 0, empty: 0, steady: 0, sweep: 0 };
    fc.assert(
      fc.property(seedArb, fieldArb, playArb, (seed, field, steps) => {
        const { live, taps, result } = playLive(seed, field, steps);
        const again = replay(RULES, seed, field, taps);
        const catches = live.events.filter((e) => e.type === "catch");
        if (catches.some((e) => e.kind === "rainbow")) seen.rainbow += 1;
        if (catches.some((e) => e.kind === "gold")) seen.gold += 1;
        if (catches.filter((e) => e.kind === "turquoise").length >= 5) seen.turquoise += 1;
        if (catches.some((e) => e.mult >= 3)) seen.x3 += 1;
        if (catches.some((e) => e.mult === 5)) seen.x5 += 1;
        if (catches.some((e) => e.rush)) seen.rush += 1;
        if (live.events.some((e) => e.type === "near")) seen.near += 1;
        if (live.events.some((e) => e.type === "empty")) seen.empty += 1;
        if (result.steadyAim > 0) seen.steady += 1;
        if (result.sweep > 0) seen.sweep += 1;
        return (
          again !== null &&
          JSON.stringify(again.result) === JSON.stringify(result) &&
          JSON.stringify(again.events) === JSON.stringify(live.events)
        );
      }),
      RUNS,
    );
    expect(seen.rainbow).toBeGreaterThan(100);
    expect(seen.gold).toBeGreaterThan(100);
    expect(seen.turquoise).toBeGreaterThan(100);
    expect(seen.x3).toBeGreaterThan(100);
    expect(seen.near).toBeGreaterThan(100);
    expect(seen.rush).toBeGreaterThan(50);
    expect(seen.empty).toBeGreaterThan(100);
    expect(seen.steady).toBeGreaterThan(10);
    expect(seen.sweep).toBeGreaterThan(10);
  });

  it("(b) starX and starY equal BigInt floor division", () => {
    fc.assert(
      fc.property(seedArb, fieldArb, fc.nat(), fc.nat(), (seed, field, pick, at) => {
        const stars = buildStars(RULES, seed, field);
        const s = stars[pick % stars.length];
        const e = at % s.lifeMs;
        return (
          starX(s, e) === bigAt(s, e, s.x0, s.x1, s.x2) &&
          starY(s, e) === bigAt(s, e, s.y0, s.y1, s.y2) &&
          starX(s, s.lifeMs - 1) === bigAt(s, s.lifeMs - 1, s.x0, s.x1, s.x2) &&
          starY(s, s.lifeMs - 1) === bigAt(s, s.lifeMs - 1, s.y0, s.y1, s.y2)
        );
      }),
      RUNS,
    );
  });

  it("(c) the score is the catch points plus bonuses recomputed from the events, a multiple of 5", () => {
    const b = RULES.bonus;
    fc.assert(
      fc.property(seedArb, fieldArb, playArb, (seed, field, steps) => {
        const { live, result } = playLive(seed, field, steps);
        const caught = { star: 0, gold: 0, rainbow: 0, turquoise: 0 };
        const hits = new Map<number, number>();
        let sum = 0;
        let empties = 0;
        let turquoiseTaps = 0;
        for (const e of live.events) {
          if (e.type === "catch") {
            sum += e.points;
            hits.set(e.star, (hits.get(e.star) ?? 0) + 1);
            if (e.hits !== hits.get(e.star)) return false;
            if (e.hits === RULES.kinds[e.kind].hits) caught[e.kind] += 1;
            if (e.kind === "turquoise") turquoiseTaps += 1;
          }
          if (e.type === "empty") empties += 1;
        }
        const firsts = hits.size;
        const steady = firsts >= 20 ? 20 * Math.max(0, Math.floor((100 * firsts) / (firsts + empties)) - 60) : 0;
        const sweep = caught.rainbow === 4 ? 1000 : 0;
        return (
          b.steadyMinCatches === 20 &&
          b.sweep === 1000 &&
          sum === result.catchScore &&
          JSON.stringify(caught) === JSON.stringify(result.caught) &&
          turquoiseTaps === result.turquoiseTaps &&
          empties === result.emptyTaps &&
          steady === result.steadyAim &&
          sweep === result.sweep &&
          result.score === sum + steady + sweep &&
          result.score % 5 === 0 &&
          result.rainbowLoss % 5 === 0
        );
      }),
      RUNS,
    );
  });

  it("(d) every kind of refused tap leaves a round in play exactly as it was", () => {
    const kinds = ["left", "right", "top", "bottom", "fraction", "before now", "lockout", "gap", "max taps", "ended"] as const;
    const exercised = new Map<string, number>();
    fc.assert(
      fc.property(
        seedArb,
        fieldArb,
        fc.array(stepArb, { minLength: 10, maxLength: 150, size: "max" }),
        fc.constantFrom(...kinds),
        fc.nat(),
        (seed, field, steps, kind, k) => {
          const { w, h } = FIELDS[field];
          const { live } = playSteps(seed, field, steps);
          let t = Math.max(live.now, live.lastTapMs + RULES.minTapGapMs, live.lockUntil);
          if (t >= RULES.durationMs - 1000) return true;
          advance(live, t);
          const x = k % (w + 1);
          const y = k % (h + 1);
          let tx = x;
          let ty = y;
          if (kind === "left") tx = -1 - (k % 40);
          if (kind === "right") tx = w + 1 + (k % 40);
          if (kind === "top") ty = -1 - (k % 40);
          if (kind === "bottom") ty = h + 1 + (k % 40);
          if (kind === "fraction") {
            if (k % 3 === 0) t += 0.5;
            else if (k % 3 === 1) tx += 0.25;
            else ty += 0.75;
          }
          if (kind === "before now") {
            if (live.now < 1) return true;
            t = live.now - 1 - (k % live.now);
          }
          if (kind === "lockout") {
            let spot: { x: number; y: number } | null = null;
            for (let sy = 0; sy <= h && !spot; sy += 50) {
              for (let sx = 0; sx <= w && !spot; sx += 50) {
                const clear = live.stars.every((s) => {
                  if (s.spawnMs > t || t >= s.endMs) return true;
                  for (const lag of RULES.hitLagsMs) {
                    const e = t - lag - s.spawnMs;
                    if (e < 0) continue;
                    const dx = starX(s, e) - sx;
                    const dy = starY(s, e) - sy;
                    if (dx * dx + dy * dy <= 4 * s.radius * s.radius) return false;
                  }
                  return true;
                });
                if (clear) spot = { x: sx, y: sy };
              }
            }
            if (!spot || !tap(live, t, spot.x, spot.y) || live.events[live.events.length - 1].type !== "empty") return true;
            t += RULES.minTapGapMs + (k % (RULES.combo.emptyLockMs - RULES.minTapGapMs));
          }
          if (kind === "gap") {
            if (!tap(live, t, x, y)) return true;
            t += 1 + (k % (RULES.minTapGapMs - 1));
          }
          if (kind === "max taps") live.taps = RULES.maxTaps;
          if (kind === "ended") end(live);
          exercised.set(kind, (exercised.get(kind) ?? 0) + 1);
          const before = JSON.stringify(live);
          const events = live.events.length;
          return !tapAllowed(live, t, tx, ty) && !tap(live, t, tx, ty) && JSON.stringify(live) === before && live.events.length === events;
        },
      ),
      RUNS,
    );
    for (const kind of kinds) expect(exercised.get(kind) ?? 0, kind).toBeGreaterThan(50);
  });

  it("(d') refused taps met during play leave the round exactly as it was", () => {
    fc.assert(
      fc.property(seedArb, fieldArb, playArb, (seed, field, steps) => {
        const live = createRound(RULES, seed, field);
        let t = 0;
        for (const st of steps) {
          t += st.dt;
          const { x, y } = aimed(live, t, st);
          if (tapAllowed(live, t, x, y)) {
            tap(live, t, x, y);
            continue;
          }
          const before = JSON.stringify(live);
          if (tap(live, t, x, y) || JSON.stringify(live) !== before) return false;
        }
        return true;
      }),
      RUNS,
    );
  });

  it("(e) buildStars stays inside the bounds the check asserts, with fixed counts", () => {
    const maxLife = Math.max(RULES.spawn.star.lifeMs[1], RULES.spawn.gold.lifeMs[1], RULES.spawn.rainbow.lifeMs[1], RULES.spawn.turquoise.lifeMs[1]);
    fc.assert(
      fc.property(seedArb, fieldArb, (seed, field) => {
        const { w, h } = FIELDS[field];
        const hz = RULES.sky.horizon[field];
        const stars = buildStars(RULES, seed, field);
        const count = (k: string) => stars.filter((s) => s.kind === k).length;
        const common = count("star");
        if (count("gold") !== 5 || count("rainbow") !== 4 || count("turquoise") !== 2 || common < 70 || common > 85) return false;
        for (const s of stars) {
          if (s.index !== stars.indexOf(s) || s.lifeMs > maxLife || s.lifeMs <= 0 || s.endMs > RULES.durationMs) return false;
          const coords = [s.x0, s.y0, s.x1, s.y1, s.x2, s.y2];
          if (coords.some((v) => !Number.isSafeInteger(v) || v < -s.radius || v > Math.max(w, h) + s.radius)) return false;
          if (s.x0 < -s.radius || s.x0 > w + s.radius || s.y0 < -s.radius || s.y2 !== hz || hz > h) return false;
          if (s.y1 < s.y0 || s.y2 < s.y1 || s.x1 < Math.min(s.x0, s.x2) || s.x1 > Math.max(s.x0, s.x2)) return false;
          const end = { x: starX(s, s.lifeMs - 1), y: starY(s, s.lifeMs - 1) };
          if (end.x < 0 || end.x > w || end.y > hz || hz - end.y > 12) return false;
        }
        for (let i = 1; i < stars.length; i += 1) if (stars[i].spawnMs < stars[i - 1].spawnMs) return false;
        return true;
      }),
      RUNS,
    );
  });
});
