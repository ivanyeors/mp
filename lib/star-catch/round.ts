import { FIELDS, type FieldId } from "./field";
import { reachAt, starX, starY } from "./path";
import { multiplier, type Rules, type StarKind } from "./rules";
import { buildStars, type Star } from "./schedule";

export type SimEvent =
  | {
      type: "catch";
      t: number;
      tap: number;
      star: number;
      kind: StarKind;
      points: number;
      combo: number;
      mult: number;
      rush: boolean;
      d2: number;
      hits: number;
    }
  | { type: "near"; t: number; tap: number; star: number; d2: number }
  | { type: "empty"; t: number; tap: number; combo: number }
  | { type: "escape"; t: number; star: number; kind: StarKind; combo: number; mult: number };

export type PerKind = Record<StarKind, number>;

export interface Result {
  score: number;
  catchScore: number;
  steadyAim: number;
  sweep: number;
  rainbowLoss: number;
  caught: PerKind;
  escaped: PerKind;
  spawned: PerKind;
  turquoiseTaps: number;
  emptyTaps: number;
  nearMisses: number;
  bestCombo: number;
  taps: number;
}

export interface Round {
  rules: Rules;
  field: FieldId;
  stars: Star[];
  escapeOrder: number[];
  nextEscape: number;
  caught: boolean[];
  hits: number[];
  now: number;
  taps: number;
  lastTapMs: number;
  lockUntil: number;
  rushUntil: number;
  combo: number;
  bestCombo: number;
  catchScore: number;
  caughtBy: PerKind;
  escapedBy: PerKind;
  turquoiseTaps: number;
  emptyTaps: number;
  nearMisses: number;
  events: SimEvent[];
  ended: boolean;
}

function zero(): PerKind {
  return { star: 0, gold: 0, rainbow: 0, turquoise: 0 };
}

function isInt(v: number): boolean {
  return Math.floor(v) === v;
}

export function createRound(rules: Rules, seed: number, field: FieldId): Round {
  const stars = buildStars(rules, seed, field);
  const escapeOrder = stars
    .map((s) => s.index)
    .sort((p, q) => stars[p].endMs - stars[q].endMs || p - q);
  return {
    rules,
    field,
    stars,
    escapeOrder,
    nextEscape: 0,
    caught: stars.map(() => false),
    hits: stars.map(() => 0),
    now: 0,
    taps: 0,
    lastTapMs: -rules.minTapGapMs,
    lockUntil: 0,
    rushUntil: 0,
    combo: 0,
    bestCombo: 0,
    catchScore: 0,
    caughtBy: zero(),
    escapedBy: zero(),
    turquoiseTaps: 0,
    emptyTaps: 0,
    nearMisses: 0,
    events: [],
    ended: false,
  };
}

export function advance(round: Round, t: number): void {
  const to = Math.min(Math.floor(t), round.rules.durationMs);
  if (round.ended || !(to > round.now)) return;
  while (round.nextEscape < round.escapeOrder.length) {
    const s = round.stars[round.escapeOrder[round.nextEscape]];
    if (s.endMs > to) break;
    round.nextEscape += 1;
    if (round.caught[s.index]) continue;
    round.escapedBy[s.kind] += 1;
    round.events.push({
      type: "escape",
      t: s.endMs,
      star: s.index,
      kind: s.kind,
      combo: round.combo,
      mult: multiplier(round.rules, round.combo),
    });
  }
  round.now = to;
}

export function tapAllowed(round: Round, t: number, x: number, y: number): boolean {
  const r = round.rules;
  const { w, h } = FIELDS[round.field];
  return (
    isInt(t) &&
    isInt(x) &&
    isInt(y) &&
    !round.ended &&
    round.taps < r.maxTaps &&
    t >= 0 &&
    t < r.durationMs &&
    t >= round.now &&
    t - round.lastTapMs >= r.minTapGapMs &&
    t >= round.lockUntil &&
    x >= 0 &&
    x <= w &&
    y >= 0 &&
    y <= h
  );
}

export function touch(round: Round, star: Star, t: number, x: number, y: number): readonly [number, number] {
  const rules = round.rules;
  const far = rules.nearFactor * rules.nearFactor;
  let hit = -1;
  let near = -1;
  for (const lag of rules.hitLagsMs) {
    const e = t - lag - star.spawnMs;
    if (e < 0) continue;
    const sy = starY(star, e);
    const dx = starX(star, e) - x;
    const dy = sy - y;
    const d2 = dx * dx + dy * dy;
    const reach = reachAt(rules.sky, round.field, star, sy);
    const r2 = reach * reach;
    if (d2 <= r2 && (hit < 0 || d2 < hit)) hit = d2;
    if (d2 <= r2 * far && (near < 0 || d2 < near)) near = d2;
  }
  return [hit, near];
}

function firstStepAbove(rules: Rules, combo: number): number {
  for (const step of rules.combo.steps) if (step > combo) return step;
  return -1;
}

export function tap(round: Round, t: number, x: number, y: number): boolean {
  if (!tapAllowed(round, t, x, y)) return false;
  advance(round, t);
  const r = round.rules;
  const index = round.taps;
  round.taps += 1;
  round.lastTapMs = t;

  let best = -1;
  let bestRank = 0;
  let bestD2 = 0;
  let near = -1;
  let nearD2 = 0;
  for (const s of round.stars) {
    if (s.spawnMs > t) break;
    if (round.caught[s.index] || s.endMs <= t) continue;
    const [d2, nd2] = touch(round, s, t, x, y);
    if (d2 >= 0) {
      const rank = r.kinds[s.kind].rank;
      if (best < 0 || rank > bestRank || (rank === bestRank && d2 < bestD2)) {
        best = s.index;
        bestRank = rank;
        bestD2 = d2;
      }
      continue;
    }
    if (s.kind !== "rainbow") continue;
    if (nd2 >= 0 && (near < 0 || nd2 < nearD2)) {
      near = s.index;
      nearD2 = nd2;
    }
  }

  if (best < 0 && near >= 0) {
    round.nearMisses += 1;
    round.events.push({ type: "near", t, tap: index, star: near, d2: nearD2 });
    return true;
  }

  if (best < 0) {
    const m = multiplier(r, round.combo);
    round.combo = m <= 2 ? 0 : r.combo.steps[m - 3];
    round.emptyTaps += 1;
    round.lockUntil = t + r.combo.emptyLockMs;
    round.events.push({ type: "empty", t, tap: index, combo: round.combo });
    return true;
  }

  const s = round.stars[best];
  const k = r.kinds[s.kind];
  const before = round.combo;
  round.hits[best] += 1;
  const hits = round.hits[best];
  if (hits >= k.hits) {
    round.caught[best] = true;
    round.caughtBy[s.kind] += 1;
  }
  round.combo = before + 1;
  const mult = multiplier(r, round.combo);
  const rush = t < round.rushUntil;
  const points = k.value * mult * (rush ? r.rush.times : 1);
  if (s.kind === "gold") round.combo = Math.max(round.combo, firstStepAbove(r, before));
  if (s.kind === "rainbow") round.rushUntil = t + r.rush.ms;
  if (s.kind === "turquoise") round.turquoiseTaps += 1;
  if (round.combo > round.bestCombo) round.bestCombo = round.combo;
  round.catchScore += points;
  round.events.push({
    type: "catch",
    t,
    tap: index,
    star: best,
    kind: s.kind,
    points,
    combo: round.combo,
    mult,
    rush,
    d2: bestD2,
    hits,
  });
  return true;
}

function rainbowLoss(round: Round): number {
  const r = round.rules;
  let loss = 0;
  let escaped = 0;
  const ends: number[] = [];
  for (const ev of round.events) {
    if (ev.type !== "escape" || ev.kind !== "rainbow") continue;
    escaped += 1;
    loss += r.kinds.rainbow.value * ev.mult;
    ends.push(ev.t);
  }
  for (const c of round.events) {
    if (c.type !== "catch" || c.rush) continue;
    if (ends.some((t) => c.t >= t && c.t < t + r.rush.ms)) loss += c.points;
  }
  if (escaped === 1) loss += r.bonus.sweep;
  return loss;
}

export function end(round: Round): Result {
  const r = round.rules;
  advance(round, r.durationMs);
  round.ended = true;
  const spawned = zero();
  for (const s of round.stars) if (s.spawnMs < r.durationMs) spawned[s.kind] += 1;
  const catches = round.taps - round.emptyTaps - round.nearMisses;
  const b = r.bonus;
  const steadyAim =
    catches >= b.steadyMinCatches
      ? b.steadyPer * Math.max(0, Math.floor((100 * catches) / (catches + round.emptyTaps)) - b.steadyFloorPct)
      : 0;
  const sweep = round.caughtBy.rainbow === r.spawn.rainbow.windows.length ? b.sweep : 0;
  return {
    score: round.catchScore + steadyAim + sweep,
    catchScore: round.catchScore,
    steadyAim,
    sweep,
    rainbowLoss: rainbowLoss(round),
    caught: { ...round.caughtBy },
    escaped: { ...round.escapedBy },
    spawned,
    turquoiseTaps: round.turquoiseTaps,
    emptyTaps: round.emptyTaps,
    nearMisses: round.nearMisses,
    bestCombo: round.bestCombo,
    taps: round.taps,
  };
}

export function replay(
  rules: Rules,
  seed: number,
  field: FieldId,
  taps: readonly number[],
): { result: Result; events: SimEvent[]; round: Round } | null {
  const n = taps.length;
  if (Math.floor(n / 3) * 3 !== n) return null;
  const round = createRound(rules, seed, field);
  for (let i = 0; i < n; i += 3) if (!tap(round, taps[i], taps[i + 1], taps[i + 2])) return null;
  const result = end(round);
  return { result, events: round.events, round };
}
