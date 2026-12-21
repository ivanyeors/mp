import { describe, expect, it } from "vitest";
import { FIELDS, type FieldId } from "../field";
import { starX, starY } from "../path";
import { FLAG_DEAD_CENTRE, FLAG_INSTANT, FLAG_METRONOME, plausibilityFlags } from "../plausible";
import { rng } from "../prng";
import { createRound, end, tap, type Round } from "../round";
import { RULES } from "../rules";
import { inField } from "./helpers";

const ROUNDS = 500;

type Aim = (r: ReturnType<typeof rng>, star: Round["stars"][number]) => { t: number; dx: number; dy: number } | null;

function play(seed: number, field: FieldId, aim: Aim, emptyEvery = 0): { round: Round; taps: number[] } {
  const round = createRound(RULES, seed, field);
  const r = rng(seed ^ 0x5eed, 9);
  const { w, h } = FIELDS[field];
  const plan: { t: number; x: number; y: number }[] = [];
  for (const star of round.stars) {
    const a = aim(r, star);
    if (!a) continue;
    let t = Math.min(a.t, star.endMs - 1);
    while (t < star.endMs && !inField(field, starX(star, t - star.spawnMs), starY(star, t - star.spawnMs))) t += 20;
    const e = t - star.spawnMs;
    if (e < 0 || t >= star.endMs) continue;
    const x = Math.min(w, Math.max(0, starX(star, e) + a.dx));
    const y = Math.min(h, Math.max(0, starY(star, e) + a.dy));
    plan.push({ t, x, y });
  }
  if (emptyEvery > 0) for (let t = 1500; t < 59000; t += emptyEvery + r.below(emptyEvery)) plan.push({ t, x: r.below(w + 1), y: r.below(h + 1) });
  plan.sort((p, q) => p.t - q.t);
  const taps: number[] = [];
  for (const p of plan) if (tap(round, p.t, p.x, p.y)) taps.push(p.t, p.x, p.y);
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

function rounds(aim: Aim, emptyEvery = 0): { flags: number; catches: number; score: number }[] {
  const out = [];
  for (let i = 0; i < ROUNDS; i += 1) {
    const field: FieldId = i % 2 === 0 ? "wide" : "tall";
    const { round, taps } = play(1000 + i * 7919, field, aim, emptyEvery);
    out.push({
      flags: plausibilityFlags(round, taps),
      catches: round.events.filter((e) => e.type === "catch").length,
      score: round.catchScore,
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

  it("always flags a bot that taps every star dead centre", () => {
    const all = rounds(centre);
    expect(all.every((r) => (r.flags & FLAG_DEAD_CENTRE) !== 0)).toBe(true);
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
