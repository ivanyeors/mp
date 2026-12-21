import { describe, expect, it } from "vitest";
import { FIELDS, type FieldId } from "../field";
import { starX, starY } from "../path";
import { FLAG_DEAD_CENTRE, FLAG_INSTANT, FLAG_METRONOME, plausibilityFlags } from "../plausible";
import { rng } from "../prng";
import { createRound, end, tap, type Round } from "../round";
import { RULES } from "../rules";
import { FAST_MASHER, HONEST_MASHER, mashPlan, mashTimes, runPlan, type Planned } from "./bots";
import { d2At, inField } from "./helpers";

const ROUNDS = 500;

type Aim = (r: ReturnType<typeof rng>, star: Round["stars"][number]) => { t: number; dx: number; dy: number } | null;
type Mash = (r: ReturnType<typeof rng>, field: FieldId, star: Round["stars"][number]) => Planned[];

function play(seed: number, field: FieldId, aim: Aim, emptyEvery = 0, masher?: Mash): { round: Round; taps: number[] } {
  const round = createRound(RULES, seed, field);
  const r = rng(seed ^ 0x5eed, 9);
  const { w, h } = FIELDS[field];
  const plan: Planned[] = [];
  for (const star of round.stars) {
    if (masher && star.kind === "turquoise") {
      plan.push(...masher(r, field, star));
      continue;
    }
    const a = aim(r, star);
    if (!a) continue;
    let t = Math.min(a.t, star.endMs - 1);
    while (t < star.endMs && !inField(field, starX(star, t - star.spawnMs), starY(star, t - star.spawnMs))) t += 20;
    const e = t - star.spawnMs;
    if (e < 0 || t >= star.endMs) continue;
    const x = Math.min(w, Math.max(0, starX(star, e) + a.dx));
    const y = Math.min(h, Math.max(0, starY(star, e) + a.dy));
    plan.push({ t, x, y, star: star.kind === "turquoise" ? star.index : -1 });
  }
  if (emptyEvery > 0) for (let t = 1500; t < 59000; t += emptyEvery + r.below(emptyEvery)) plan.push({ t, x: r.below(w + 1), y: r.below(h + 1), star: -1 });
  const taps = runPlan(round, plan);
  end(round);
  return { round, taps };
}

function noisy(r: ReturnType<typeof rng>, lo: number, hi: number): { dx: number; dy: number } {
  for (;;) {
    const dx = r.range(-hi, hi);
    const dy = r.range(-hi, hi);
    const d2 = dx * dx + dy * dy;
    if (d2 >= lo * lo && d2 <= hi * hi) return { dx, dy };
  }
}

const human: Aim = (r, star) => {
  if (r.below(100) >= (star.kind === "rainbow" ? 55 : 88)) return null;
  const cue = RULES.kinds[star.kind].cueMs;
  return { t: star.spawnMs - cue + 300 + r.below(700), ...noisy(r, 4, 25) };
};

const centre: Aim = (r, star) => ({ t: star.spawnMs - RULES.kinds[star.kind].cueMs + 300 + r.below(300), dx: 0, dy: 0 });

const instant: Aim = (r, star) => {
  if (star.kind === "rainbow") return null;
  return { t: star.spawnMs + 30 + r.below(60), ...noisy(r, 0, 6) };
};

const honestMasher: Mash = (r, field, star) => mashPlan(r, field, star, HONEST_MASHER);
const fastMasher: Mash = (r, field, star) => mashPlan(r, field, star, FAST_MASHER);

const centreMasher: Mash = (r, field, star) =>
  mashTimes(r, field, star, { ...HONEST_MASHER, gapMs: [100, 100], pausePct: 0 }).map((t) => ({
    t,
    star: star.index,
    x: starX(star, t - star.spawnMs),
    y: starY(star, t - star.spawnMs),
  }));

const OFF_CENTRE: readonly (readonly [number, number])[] = [
  [4, 0],
  [-4, 0],
  [0, 4],
  [0, -4],
];

const offCentreMasher: Mash = (r, field, star) =>
  mashTimes(r, field, star, { ...HONEST_MASHER, most: 25 }).flatMap((t) => {
    const sx = starX(star, t - star.spawnMs);
    const sy = starY(star, t - star.spawnMs);
    for (const [dx, dy] of OFF_CENTRE) {
      const x = sx + dx;
      const y = sy + dy;
      if (inField(field, x, y) && d2At(star, t, x, y) > 9) return [{ t, star: star.index, x, y }];
    }
    return [];
  });

function rounds(aim: Aim, emptyEvery = 0, masher?: Mash) {
  const out = [];
  for (let i = 0; i < ROUNDS; i += 1) {
    const field: FieldId = i % 2 === 0 ? "wide" : "tall";
    const { round, taps } = play(1000 + i * 7919, field, aim, emptyEvery, masher);
    const all = round.events.filter((e) => e.type === "catch");
    out.push({
      flags: plausibilityFlags(round, taps),
      centredPctOfEveryTap: Math.floor((100 * all.filter((e) => e.d2 <= 9).length) / Math.max(1, all.length)),
      catches: round.events.filter((e) => e.type === "catch").length,
      score: round.catchScore,
      turquoiseTaps: round.turquoiseTaps,
      turquoiseCaught: round.caughtBy.turquoise,
    });
  }
  return out;
}

describe("plausibility flags on synthetic rounds", () => {
  it("never flags a human-like player (aim error 4 to 25 units, reaction from 300 ms) over 500 rounds", () => {
    const all = rounds(human, 2500);
    expect(all.filter((r) => r.flags !== 0)).toEqual([]);
    expect(Math.min(...all.map((r) => r.catches))).toBeGreaterThan(40);
  });

  it("never flags an honest masher on turquoise stars (uneven gaps and pauses, off-centre, following the moving star) over 500 rounds", () => {
    const all = rounds(human, 2500, honestMasher);
    expect(all.filter((r) => r.flags !== 0)).toEqual([]);
    const taps = all.map((r) => r.turquoiseTaps).sort((a, b) => a - b);
    expect(taps[Math.floor(taps.length / 2)]).toBeGreaterThanOrEqual(60);
  });

  it("never flags a fast honest masher that catches turquoise stars fully over 500 rounds", () => {
    const all = rounds(human, 2500, fastMasher);
    expect(all.filter((r) => r.flags !== 0)).toEqual([]);
    expect(all.filter((r) => r.turquoiseCaught > 0).length).toBeGreaterThan(ROUNDS / 2);
    expect(all.filter((r) => r.turquoiseCaught === 2).length).toBeGreaterThan(ROUNDS / 10);
  });

  it("always flags a bot that taps every star dead centre", () => {
    const all = rounds(centre);
    expect(all.every((r) => (r.flags & FLAG_DEAD_CENTRE) !== 0)).toBe(true);
  });

  it("always flags a bot that taps every star dead centre and mashes turquoise stars dead centre on a fixed beat", () => {
    const all = rounds(centre, 0, centreMasher);
    expect(all.every((r) => (r.flags & FLAG_DEAD_CENTRE) !== 0)).toBe(true);
    expect(all.every((r) => (r.flags & FLAG_METRONOME) !== 0)).toBe(false);
    expect(Math.min(...all.map((r) => r.turquoiseTaps))).toBeGreaterThan(40);
  });

  it("always flags a bot that taps every star dead centre and mashes each turquoise star 25 times about 4 px off centre", () => {
    const all = rounds(centre, 0, offCentreMasher);
    expect(Math.min(...all.map((r) => r.turquoiseTaps))).toBeGreaterThanOrEqual(25);
    expect(Math.max(...all.map((r) => r.centredPctOfEveryTap))).toBeLessThan(80);
    expect(all.filter((r) => (r.flags & FLAG_DEAD_CENTRE) === 0)).toEqual([]);
  });

  it("always flags a bot that taps stars faster than sight allows", () => {
    const all = rounds(instant);
    expect(all.every((r) => (r.flags & FLAG_INSTANT) !== 0)).toBe(true);
  });

  it("flags metronome timing: 40 taps or more with at most three distinct gaps", () => {
    const round = createRound(RULES, 77, "wide");
    const taps: number[] = [];
    for (let t = 500; t < 59000 && taps.length < 300; t += 600) if (tap(round, t, 800, 400)) taps.push(t, 800, 400);
    expect(taps.length / 3).toBeGreaterThanOrEqual(40);
    expect(plausibilityFlags(round, taps) & FLAG_METRONOME).toBe(FLAG_METRONOME);
  });

  it("a round with no taps carries no flag", () => {
    const round = createRound(RULES, 1, "tall");
    end(round);
    expect(plausibilityFlags(round, [])).toBe(0);
  });
});
