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
  normal?: number;
  targets?: number[];
}

export function aimedTaps(seed: number, field: FieldId, opts: Aim = {}): number[] {
  const { dx = 7, dy = 7, until = 59000, reaction = 350, rainbows = false, normal = 0 } = opts;
  const round = createRound(RULES, seed, field);
  const { w, h } = FIELDS[field];
  const plan = round.stars
    .filter((s) => rainbows || s.kind !== "rainbow")
    .map((s) => {
      const t = Math.min(s.spawnMs + reaction, s.endMs - 1);
      const e = t - s.spawnMs;
      const vx = starX(s, e) - starX(s, Math.max(0, e - 16));
      const vy = starY(s, e) - starY(s, Math.max(0, e - 16));
      const ax = vx - (starX(s, Math.max(0, e - 16)) - starX(s, Math.max(0, e - 32)));
      const ay = vy - (starY(s, Math.max(0, e - 16)) - starY(s, Math.max(0, e - 32)));
      const len = Math.hypot(vx, vy) || 1;
      const away = -vy * ax + vx * ay > 0 ? -1 : 1;
      const nx = Math.round((-vy * normal * away) / len);
      const ny = Math.round((vx * normal * away) / len);
      const x = starX(s, e) + dx + nx;
      const y = starY(s, e) + dy + ny;
      const off = normal !== 0 && (x < 0 || x > w || y < 0 || y > h);
      return { t: off ? -1 : t, star: s.index, x: Math.min(w, Math.max(0, x)), y: Math.min(h, Math.max(0, y)) };
    })
    .filter((p) => p.t >= 0 && p.t < until)
    .sort((p, q) => p.t - q.t);
  const taps: number[] = [];
  for (const p of plan) {
    if (!tap(round, p.t, p.x, p.y)) continue;
    taps.push(p.t, p.x, p.y);
    opts.targets?.push(p.star);
  }
  return taps;
}

export function admissible(seed: number, field: FieldId, taps: readonly number[]): number[] {
  const round = createRound(RULES, seed, field);
  const kept: number[] = [];
  for (let i = 0; i + 2 < taps.length; i += 3) if (tap(round, taps[i], taps[i + 1], taps[i + 2])) kept.push(taps[i], taps[i + 1], taps[i + 2]);
  return kept;
}
