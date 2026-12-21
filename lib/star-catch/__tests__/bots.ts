import { FIELDS, type FieldId } from "../field";
import { reachAt, starX, starY } from "../path";
import type { Rng } from "../prng";
import { rng } from "../prng";
import { createRound, tap, type Round } from "../round";
import { RULES, type Span } from "../rules";
import type { Star } from "../schedule";

export interface Masher {
  reactMs: Span;
  gapMs: Span;
  pausePct: number;
  pauseMs: Span;
  aimPct: Span;
  lagMs: Span;
  missPct: number;
  most: number;
}

export const HONEST_MASHER: Masher = {
  reactMs: [300, 700],
  gapMs: [95, 190],
  pausePct: 8,
  pauseMs: [120, 320],
  aimPct: [8, 60],
  lagMs: [0, 60],
  missPct: 0,
  most: 70,
};

export const FAST_MASHER: Masher = { ...HONEST_MASHER, reactMs: [250, 500], gapMs: [75, 130] };

export interface Planned {
  t: number;
  x: number;
  y: number;
  star: number;
}

function inside(field: FieldId, star: Star, t: number): boolean {
  const e = t - star.spawnMs;
  const x = starX(star, e);
  const y = starY(star, e);
  return x >= 0 && x <= FIELDS[field].w && y >= 0 && y <= FIELDS[field].h;
}

export function mashAim(r: Rng, field: FieldId, star: Star, t: number, m: Masher): { x: number; y: number } {
  const { w, h } = FIELDS[field];
  const e = Math.max(0, Math.min(star.lifeMs, t - r.range(m.lagMs[0], m.lagMs[1]) - star.spawnMs));
  const sx = starX(star, e);
  const sy = starY(star, e);
  const reach = reachAt(RULES.sky, field, star, sy);
  const miss = r.below(100) < m.missPct;
  const lo = miss ? Math.floor((reach * 13) / 10) : Math.max(4, Math.floor((reach * m.aimPct[0]) / 100));
  const hi = miss ? reach * 2 : Math.max(lo + 1, Math.floor((reach * m.aimPct[1]) / 100));
  for (;;) {
    const dx = r.range(-hi, hi);
    const dy = r.range(-hi, hi);
    const d2 = dx * dx + dy * dy;
    if (d2 >= lo * lo && d2 <= hi * hi) return { x: Math.min(w, Math.max(0, sx + dx)), y: Math.min(h, Math.max(0, sy + dy)) };
  }
}

export function mashTimes(r: Rng, field: FieldId, star: Star, m: Masher): number[] {
  const out: number[] = [];
  let t = star.spawnMs + r.range(m.reactMs[0], m.reactMs[1]);
  while (t < star.endMs && !inside(field, star, t)) t += 20;
  while (t < star.endMs && out.length < m.most) {
    out.push(t);
    t += r.range(m.gapMs[0], m.gapMs[1]) + (r.below(100) < m.pausePct ? r.range(m.pauseMs[0], m.pauseMs[1]) : 0);
  }
  return out;
}

export function mashPlan(r: Rng, field: FieldId, star: Star, m: Masher): Planned[] {
  return mashTimes(r, field, star, m).map((t) => ({ t, star: star.index, ...mashAim(r, field, star, t, m) }));
}

export function runPlan(round: Round, plan: Planned[]): number[] {
  const sorted = [...plan].sort((p, q) => p.t - q.t || p.star - q.star);
  const taps: number[] = [];
  for (const p of sorted) {
    const s = p.star >= 0 ? round.stars[p.star] : null;
    if (s && (round.caught[s.index] || p.t >= s.endMs)) continue;
    if (tap(round, p.t, p.x, p.y)) taps.push(p.t, p.x, p.y);
  }
  return taps;
}

export interface Aim {
  dx?: number;
  dy?: number;
  until?: number;
  reaction?: number;
  rainbows?: boolean;
  normal?: number;
  targets?: number[];
  mash?: Masher;
}

export function aimedTaps(seed: number, field: FieldId, opts: Aim = {}): number[] {
  const { dx = 7, dy = 7, until = 59000, reaction = 350, rainbows = false, normal = 0, mash } = opts;
  const round = createRound(RULES, seed, field);
  const { w, h } = FIELDS[field];
  const r = rng(seed ^ 0x3a5f, 11);
  const plan = round.stars
    .filter((s) => rainbows || s.kind !== "rainbow")
    .flatMap((s) => {
      if (mash && s.kind === "turquoise") return mashPlan(r, field, s, mash).filter((p) => p.t < until);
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
      if (off || t >= until) return [];
      return [{ t, star: s.index, x: Math.min(w, Math.max(0, x)), y: Math.min(h, Math.max(0, y)) }];
    })
    .sort((p, q) => p.t - q.t);
  const taps: number[] = [];
  for (const p of plan) {
    if (mash && round.caught[p.star] && round.stars[p.star].kind === "turquoise") continue;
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
