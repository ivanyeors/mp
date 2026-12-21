import { FIELDS, type FieldId } from "./field";
import { rng } from "./prng";
import type { Rules, StarKind } from "./rules";

export interface Star {
  index: number;
  kind: StarKind;
  spawnMs: number;
  lifeMs: number;
  endMs: number;
  radius: number;
  curve: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

type Draft = Omit<Star, "index">;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function pct(size: number, p: number): number {
  return Math.floor((size * p) / 100);
}

export function buildStars(rules: Rules, seed: number, field: FieldId): Star[] {
  const { w, h } = FIELDS[field];
  const short = Math.min(w, h);
  const out: Draft[] = [];

  const s = rules.spawn.star;
  const xLo = pct(w, s.bandPct[0]);
  const xHi = pct(w, s.bandPct[1]);
  const drift = pct(w, s.driftPct);

  const starRadius = rules.kinds.star.radius[field];
  const a = rng(seed, 1);
  let t = s.firstMs;
  for (;;) {
    const life = s.lifeBase - Math.floor(t / s.lifeDiv);
    if (t + life > rules.durationMs) break;
    const x0 = a.range(xLo, xHi);
    const x2 = clamp(x0 + a.range(-drift, drift), xLo, xHi);
    out.push({
      kind: "star",
      spawnMs: t,
      lifeMs: life,
      endMs: t + life,
      radius: starRadius,
      curve: false,
      x0,
      y0: -starRadius,
      x1: 0,
      y1: 0,
      x2,
      y2: h + starRadius,
    });
    t += s.gapBase - Math.floor(t / s.gapDiv) + a.range(s.jitter[0], s.jitter[1]);
  }

  const g = rules.spawn.gold;
  const goldRadius = rules.kinds.gold.radius[field];
  const bow = pct(w, g.bowPct);
  const b = rng(seed, 2);
  for (const win of g.windows) {
    const spawnMs = win[0] + b.below(win[1] - win[0]);
    const x0 = b.range(xLo, xHi);
    const x2 = clamp(x0 + b.range(-drift, drift), xLo, xHi);
    const x1 = clamp(Math.floor((x0 + x2) / 2) + b.range(-bow, bow), 0, w);
    out.push({
      kind: "gold",
      spawnMs,
      lifeMs: g.lifeMs,
      endMs: spawnMs + g.lifeMs,
      radius: goldRadius,
      curve: true,
      x0,
      y0: -goldRadius,
      x1,
      y1: Math.floor(h / 2),
      x2,
      y2: h + goldRadius,
    });
  }

  const rb = rules.spawn.rainbow;
  const pad = pct(short, rb.padPct);
  const c = rng(seed, 3);
  for (const win of rb.windows) {
    const spawnMs = win[0] + c.below(win[1] - win[0]);
    const shape = rb.shapes[c.below(rb.shapes.length)];
    const dx = Math.floor((short * shape[0]) / 1000);
    const dy = Math.floor((short * shape[1]) / 1000);
    const fromLeft = c.below(2) === 0;
    const xa = c.range(pad, w - pad - dx);
    const y0 = c.range(pad, h - pad - dy);
    const lift = c.range(pct(short, rb.liftPct[0]), pct(short, rb.liftPct[1]));
    const x0 = fromLeft ? xa : w - xa;
    const x2 = fromLeft ? xa + dx : w - xa - dx;
    const y2 = y0 + dy;
    out.push({
      kind: "rainbow",
      spawnMs,
      lifeMs: rb.lifeMs,
      endMs: spawnMs + rb.lifeMs,
      radius: rules.kinds.rainbow.radius[field],
      curve: true,
      x0,
      y0,
      x1: Math.floor((x0 + x2) / 2),
      y1: Math.floor((y0 + y2) / 2) - lift,
      x2,
      y2,
    });
  }

  const order = out.map((_, i) => i).sort((p, q) => out[p].spawnMs - out[q].spawnMs || p - q);
  return order.map((src, index) => ({ index, ...out[src] }));
}
