import { FIELDS, type FieldId } from "../lib/star-catch/field";
import { reachAt, starX, starY } from "../lib/star-catch/path";
import { rng } from "../lib/star-catch/prng";
import { multiplier, RULES, type StarKind } from "../lib/star-catch/rules";
import { createRound, end, tap, type Result, type Round } from "../lib/star-catch/round";
import type { Star } from "../lib/star-catch/schedule";
import { mashAim, mashTimes, type Masher } from "../lib/star-catch/__tests__/bots";

interface Profile {
  name: string;
  rate: Record<StarKind, number>;
  emptyPct: number;
  reactMs: [number, number];
  mash?: boolean;
  masher?: Masher;
}

const masher = (gapMs: [number, number], missPct: number, reactMs: [number, number]): Masher => ({
  reactMs,
  gapMs,
  pausePct: 8,
  pauseMs: [120, 320],
  aimPct: [8, 60],
  lagMs: [0, 60],
  missPct,
  most: 70,
});

const PROFILES: Profile[] = [
  { name: "Mashing the screen", rate: { star: 0, gold: 0, rainbow: 0, turquoise: 0 }, emptyPct: 0, reactMs: [0, 0], mash: true },
  {
    name: "First round",
    rate: { star: 55, gold: 40, rainbow: 12, turquoise: 70 },
    emptyPct: 25,
    reactMs: [350, 900],
    masher: masher([140, 260], 10, [500, 1500]),
  },
  {
    name: "Second or third round",
    rate: { star: 65, gold: 55, rainbow: 25, turquoise: 80 },
    emptyPct: 15,
    reactMs: [320, 800],
    masher: masher([120, 220], 7, [400, 1100]),
  },
  {
    name: "Good",
    rate: { star: 85, gold: 75, rainbow: 50, turquoise: 90 },
    emptyPct: 7,
    reactMs: [300, 700],
    masher: masher([110, 190], 4, [350, 800]),
  },
  {
    name: "Very good",
    rate: { star: 93, gold: 88, rainbow: 62, turquoise: 95 },
    emptyPct: 4,
    reactMs: [280, 600],
    masher: masher([100, 170], 3, [320, 700]),
  },
  {
    name: "Near perfect",
    rate: { star: 98, gold: 95, rainbow: 85, turquoise: 100 },
    emptyPct: 2,
    reactMs: [260, 500],
    masher: masher([90, 150], 1, [300, 600]),
  },
  {
    name: "Flawless",
    rate: { star: 100, gold: 100, rainbow: 100, turquoise: 100 },
    emptyPct: 0,
    reactMs: [250, 450],
    masher: masher([80, 120], 0, [250, 450]),
  },
];

const SEEDS = 2000;

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function inside(s: Star, e: number, field: FieldId) {
  const x = starX(s, e);
  const y = starY(s, e);
  return x >= 0 && x <= FIELDS[field].w && y >= 0 && y <= FIELDS[field].h;
}

function playOne(profile: Profile, seed: number, field: FieldId): { result: Result; round: Round } {
  const round = createRound(RULES, seed, field);
  const { w, h } = FIELDS[field];
  const g = rng(seed, 99);
  if (profile.mash) {
    for (let t = g.range(200, 400); t < RULES.durationMs; t += g.range(250, 400)) tap(round, t, g.range(0, w), g.range(0, h));
    return { result: end(round), round };
  }
  const plan: { t: number; star: number; empty: boolean; mash: boolean }[] = [];
  for (const s of round.stars) {
    if (g.below(100) >= profile.rate[s.kind]) continue;
    if (s.kind === "turquoise" && profile.masher) {
      for (const t of mashTimes(g, field, s, profile.masher)) plan.push({ t, star: s.index, empty: false, mash: true });
      continue;
    }
    const seen = s.spawnMs - RULES.kinds[s.kind].cueMs;
    let t = Math.max(s.spawnMs + 150, seen + g.range(profile.reactMs[0], profile.reactMs[1]));
    while (t < s.endMs && !inside(s, t - s.spawnMs, field)) t += 20;
    plan.push({ t, star: s.index, empty: false, mash: false });
    if (g.below(100) < profile.emptyPct) plan.push({ t: t + g.range(80, 400), star: -1, empty: true, mash: false });
  }
  plan.sort((a, b) => a.t - b.t || a.star - b.star);
  let last = -RULES.minTapGapMs;
  for (const p of plan) {
    const t = Math.max(p.t, last + RULES.minTapGapMs, round.lockUntil);
    if (t >= RULES.durationMs) break;
    if (p.empty) {
      if (tap(round, t, g.range(0, w), g.range(0, h))) last = t;
      continue;
    }
    const s = round.stars[p.star];
    if (t >= s.endMs || round.caught[s.index]) continue;
    if (p.mash && profile.masher) {
      const at = mashAim(g, field, s, t, profile.masher);
      if (tap(round, t, at.x, at.y)) last = t;
      continue;
    }
    const e = t - s.spawnMs;
    const jitter = Math.floor(reachAt(RULES.sky, field, s, starY(s, e)) / 3);
    const x = clamp(starX(s, e) + g.range(-jitter, jitter), 0, w);
    const y = clamp(starY(s, e) + g.range(-jitter, jitter), 0, h);
    if (tap(round, t, x, y)) last = t;
  }
  return { result: end(round), round };
}

function pct(sorted: number[], p: number) {
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))];
}

function rainbowWorth(round: Round): number[] {
  const out: number[] = [];
  const catches = round.events.flatMap((e) => (e.type === "catch" ? [e] : []));
  for (const c of catches) {
    if (c.kind !== "rainbow") continue;
    const next = catches.find((o) => o.kind === "rainbow" && o.t > c.t);
    const until = Math.min(c.t + RULES.rush.ms, next?.t ?? Infinity);
    const doubled = catches.filter((o) => o.rush && o.t > c.t && o.t < until).reduce((sum, o) => sum + o.points / RULES.rush.times, 0);
    out.push(c.points + doubled);
  }
  return out;
}

function turquoiseWorth(round: Round): { full: number[]; taps: number[] } {
  const full: number[] = [];
  const taps: number[] = [];
  for (const s of round.stars) {
    if (s.kind !== "turquoise") continue;
    const mine = round.events.flatMap((e) => (e.type === "catch" && e.star === s.index ? [e] : []));
    if (mine.length === 0) continue;
    taps.push(mine.length);
    if (round.caught[s.index]) full.push(mine.reduce((sum, e) => sum + e.points, 0));
  }
  return { full, taps };
}

function fullAt(combo: number, rush: boolean): number {
  let sum = 0;
  for (let i = 1; i <= RULES.kinds.turquoise.hits; i += 1) sum += RULES.kinds.turquoise.value * multiplier(RULES, combo + i) * (rush ? RULES.rush.times : 1);
  return sum;
}

const fmt = (n: number) => n.toLocaleString("en-US");
const rows: string[][] = [
  ["Player", "Catches (median)", "Of", "Rainbows (median)", "Turquoise taps (median)", "Turquoise caught (median)", "Empty taps (median)", "Total p10 to p90", "Median", "Min to max"],
];
const medians: Record<string, number> = {};
const worth: Record<string, { rainbow: number[]; full: number[] }> = {};
for (const profile of PROFILES) {
  const totals: number[] = [];
  const catches: number[] = [];
  const rainbows: number[] = [];
  const empties: number[] = [];
  const spawned: number[] = [];
  const tTaps: number[] = [];
  const tCaught: number[] = [];
  worth[profile.name] = { rainbow: [], full: [] };
  for (let i = 0; i < SEEDS; i += 1) {
    const seed = (Math.imul(i + 1, 2654435761) ^ 0x5eed) >>> 0;
    const { result: r, round } = playOne(profile, seed, i % 2 === 0 ? "tall" : "wide");
    totals.push(r.score);
    catches.push(r.caught.star + r.caught.gold + r.caught.rainbow);
    rainbows.push(r.caught.rainbow);
    empties.push(r.emptyTaps);
    spawned.push(r.spawned.star + r.spawned.gold + r.spawned.rainbow);
    tTaps.push(r.turquoiseTaps);
    tCaught.push(r.caught.turquoise);
    worth[profile.name].rainbow.push(...rainbowWorth(round));
    worth[profile.name].full.push(...turquoiseWorth(round).full);
  }
  for (const a of [totals, catches, rainbows, empties, spawned, tTaps, tCaught, worth[profile.name].rainbow, worth[profile.name].full]) a.sort((x, y) => x - y);
  medians[profile.name] = pct(totals, 50);
  rows.push([
    profile.name,
    String(pct(catches, 50)),
    String(pct(spawned, 50)),
    String(pct(rainbows, 50)),
    String(pct(tTaps, 50)),
    String(pct(tCaught, 50)),
    String(pct(empties, 50)),
    `${fmt(pct(totals, 10))} to ${fmt(pct(totals, 90))}`,
    fmt(pct(totals, 50)),
    `${fmt(totals[0])} to ${fmt(totals[totals.length - 1])}`,
  ]);
}

const widths = rows[0].map((_, c) => Math.max(...rows.map((r) => r[c].length)));
for (const r of rows) console.log(`| ${r.map((v, c) => v.padEnd(widths[c])).join(" | ")} |`);
console.log(`\n${SEEDS} seeds per player, fields alternating tall and wide.`);
const first = medians["First round"];
const flawless = medians.Flawless;
console.log(`First round median ${fmt(first)}: ${first >= 400 && first <= 1000 ? "inside" : "OUTSIDE"} 400 to 1,000.`);
console.log(`Flawless median ${fmt(flawless)}: ${flawless >= 9000 && flawless <= 14000 ? "inside" : "OUTSIDE"} 9,000 to 14,000.`);
console.log(`\nA turquoise star of ${RULES.kinds.turquoise.hits} taps at ${RULES.kinds.turquoise.value} stardust a tap:`);
for (const combo of [0, 5, 12, 21]) console.log(`  from combo ${combo} (x${multiplier(RULES, combo)}): ${fmt(fullAt(combo, false))}, in a rainbow rush ${fmt(fullAt(combo, true))}`);
console.log("Worth in play (median): a caught rainbow with the doubled half of its rush, and a fully caught turquoise star:");
for (const name of ["First round", "Good", "Flawless"]) {
  const wv = worth[name];
  console.log(`  ${name}: rainbow ${fmt(pct(wv.rainbow, 50))} (${wv.rainbow.length} caught), turquoise ${wv.full.length ? fmt(pct(wv.full, 50)) : "none"} (${wv.full.length} fully caught)`);
}
