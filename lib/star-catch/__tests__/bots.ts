import { FIELDS, type FieldId } from "../field";
import { starX, starY } from "../path";
import { createRound, tap } from "../round";
import { RULES } from "../rules";

export interface Aim {
  dx?: number;
  dy?: number;
  until?: number;
  reaction?: number;
  rainbows?: boolean;
}

export function aimedTaps(seed: number, field: FieldId, opts: Aim = {}): number[] {
  const { dx = 7, dy = 7, until = 59000, reaction = 350, rainbows = false } = opts;
  const round = createRound(RULES, seed, field);
  const { w, h } = FIELDS[field];
  const plan = round.stars
    .filter((s) => rainbows || s.kind !== "rainbow")
    .map((s) => {
      const t = Math.min(s.spawnMs + reaction, s.endMs - 1);
      const e = t - s.spawnMs;
      return { t, x: Math.min(w, Math.max(0, starX(s, e) + dx)), y: Math.min(h, Math.max(0, starY(s, e) + dy)) };
    })
    .filter((p) => p.t >= 0 && p.t < until)
    .sort((p, q) => p.t - q.t);
  const taps: number[] = [];
  for (const p of plan) if (tap(round, p.t, p.x, p.y)) taps.push(p.t, p.x, p.y);
  return taps;
}

export function admissible(seed: number, field: FieldId, taps: readonly number[]): number[] {
  const round = createRound(RULES, seed, field);
  const kept: number[] = [];
  for (let i = 0; i + 2 < taps.length; i += 3) if (tap(round, taps[i], taps[i + 1], taps[i + 2])) kept.push(taps[i], taps[i + 1], taps[i + 2]);
  return kept;
}
