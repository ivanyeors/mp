import fc from "fast-check";
import { describe, it } from "vitest";
import { FIELDS, type FieldId } from "../field";
import { starX, starY } from "../path";
import { RULES } from "../rules";
import { advance, createRound, end, replay, tap, tapAllowed, type Round } from "../round";
import { buildStars, type Star } from "../schedule";

const RUNS = { numRuns: 2000 };
const seedArb = fc.integer({ min: 0, max: 0xffffffff });
const fieldArb = fc.constantFrom<FieldId>("wide", "tall");

const stepArb = fc.record({
  dt: fc.integer({ min: 0, max: 600 }),
  frame: fc.boolean(),
  aim: fc.integer({ min: 0, max: 3 }),
  x: fc.integer({ min: -30, max: 1630 }),
  y: fc.integer({ min: -30, max: 1230 }),
  side: fc.integer({ min: -3, max: 3 }),
});

type Step = { dt: number; frame: boolean; aim: number; x: number; y: number; side: number };

function aimed(round: Round, t: number, step: Step) {
  if (step.aim === 0) return { x: step.x, y: step.y };
  const live = round.stars.filter((s) => s.spawnMs <= t && t < s.endMs && !round.caught[s.index]);
  if (live.length === 0) return { x: step.x, y: step.y };
  const s = live[(step.x + 30) % live.length];
  const e = t - s.spawnMs;
  const off = step.aim === 2 ? Math.floor((s.radius * (10 + step.side * 3)) / 10) : step.aim === 3 ? step.side * 7 : 0;
  return { x: starX(s, e) + off, y: starY(s, e) };
}

function playLive(seed: number, field: FieldId, steps: Step[]) {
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

describe("simulation properties", () => {
  it("(a) live equals replay: the accepted taps replay to the same result and events", () => {
    fc.assert(
      fc.property(seedArb, fieldArb, fc.array(stepArb, { maxLength: 400 }), (seed, field, steps) => {
        const { live, taps, result } = playLive(seed, field, steps);
        const again = replay(RULES, seed, field, taps);
        return (
          again !== null &&
          JSON.stringify(again.result) === JSON.stringify(result) &&
          JSON.stringify(again.events) === JSON.stringify(live.events)
        );
      }),
      RUNS,
    );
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

  it("(c) catchScore is the sum of catch points, score adds the bonuses, and is a multiple of 10", () => {
    fc.assert(
      fc.property(seedArb, fieldArb, fc.array(stepArb, { maxLength: 400 }), (seed, field, steps) => {
        const { live, result } = playLive(seed, field, steps);
        const sum = live.events.reduce((n, e) => n + (e.type === "catch" ? e.points : 0), 0);
        return (
          sum === result.catchScore &&
          result.score === result.catchScore + result.steadyAim + result.sweep &&
          result.score % 10 === 0 &&
          result.rainbowLoss % 10 === 0
        );
      }),
      RUNS,
    );
  });

  it("(d) a tap that tapAllowed refuses changes nothing", () => {
    fc.assert(
      fc.property(
        seedArb,
        fieldArb,
        fc.array(stepArb, { maxLength: 200 }),
        fc.integer({ min: -100, max: 60100 }),
        fc.integer({ min: -50, max: 1650 }),
        fc.integer({ min: -50, max: 1250 }),
        (seed, field, steps, t, x, y) => {
          const { live } = playLive(seed, field, steps);
          live.ended = false;
          const allowed = tapAllowed(live, t, x, y);
          const before = JSON.stringify(live);
          const ok = tap(live, t, x, y);
          return ok === allowed && (ok || JSON.stringify(live) === before);
        },
      ),
      RUNS,
    );
  });

  it("(d') refused taps in a live round leave it exactly as it was", () => {
    fc.assert(
      fc.property(seedArb, fieldArb, fc.array(stepArb, { maxLength: 300 }), (seed, field, steps) => {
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
    const maxLife = Math.max(RULES.spawn.star.lifeBase, RULES.spawn.gold.lifeMs, RULES.spawn.rainbow.lifeMs);
    fc.assert(
      fc.property(seedArb, fieldArb, (seed, field) => {
        const { w, h } = FIELDS[field];
        const stars = buildStars(RULES, seed, field);
        const count = (k: string) => stars.filter((s) => s.kind === k).length;
        const common = count("star");
        if (count("gold") !== 5 || count("rainbow") !== 4 || common < 70 || common > 85) return false;
        for (const s of stars) {
          if (s.index !== stars.indexOf(s) || s.lifeMs > maxLife || s.lifeMs <= 0 || s.endMs > RULES.durationMs) return false;
          const coords = [s.x0, s.y0, s.x1, s.y1, s.x2, s.y2];
          if (coords.some((v) => !Number.isSafeInteger(v) || v < -s.radius || v > Math.max(w, h) + s.radius)) return false;
          if (s.kind === "rainbow") {
            for (let e = 0; e < s.lifeMs; e += 1) {
              const x = starX(s, e);
              const y = starY(s, e);
              if (x < 0 || x > w || y < 0 || y > h) return false;
            }
          }
        }
        for (let i = 1; i < stars.length; i += 1) if (stars[i].spawnMs < stars[i - 1].spawnMs) return false;
        return true;
      }),
      RUNS,
    );
  });
});
