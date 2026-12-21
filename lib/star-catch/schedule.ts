import { FIELDS, type FieldId } from "./field";
import { rng, type Rng } from "./prng";
import type { Rules, Sky, Span, StarKind } from "./rules";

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

type Path = Pick<Star, "x0" | "y0" | "x1" | "y1" | "x2" | "y2">;

function pct(size: number, p: number): number {
  return Math.floor((size * p) / 100);
}

function spanOf(r: Rng, span: Span): number {
  return r.range(span[0], span[1]);
}

function dome(r: Rng, sky: Sky, field: FieldId, radius: number): Path {
  const { w } = FIELDS[field];
  const hz = sky.horizon[field];
  const xLo = pct(w, sky.bandPct[0]);
  const xHi = pct(w, sky.bandPct[1]);
  const st = sky.starts;
  const pick = r.below(st.side + st.top + st.high);
  const side = pick < st.side;
  const left = side && r.below(2) === 0;
  const y0 = side
    ? r.range(pct(hz, sky.sidePct[0]), pct(hz, sky.sidePct[1]))
    : pick < st.side + st.top
      ? -radius
      : r.range(pct(hz, sky.highPct[0]), pct(hz, sky.highPct[1]));
  const far = side ? r.range(pct(w, sky.reachPct), xHi) : 0;
  const x0 = side ? (left ? -radius : w + radius) : r.range(xLo, xHi);
  const x2 = side ? (left ? far : w - far) : r.range(xLo, xHi);
  const turn = spanOf(r, sky.turnPct);
  const drop = spanOf(r, sky.dropPct);
  return {
    x0,
    y0,
    x1: x0 + Math.floor(((x2 - x0) * turn) / 100),
    y1: y0 + Math.floor(((hz - y0) * drop) / 100),
    x2,
    y2: hz,
  };
}

function star(kind: StarKind, spawnMs: number, lifeMs: number, radius: number, path: Path): Draft {
  return { kind, spawnMs, lifeMs, endMs: spawnMs + lifeMs, radius, curve: true, ...path };
}

export function buildStars(rules: Rules, seed: number, field: FieldId): Star[] {
  const out: Draft[] = [];
  const sky = rules.sky;

  const s = rules.spawn.star;
  const starRadius = rules.kinds.star.radius[field];
  const spread = s.lifeMs[1] - s.lifeMs[0];
  const half = Math.floor(spread / 2);
  const a = rng(seed, 1);
  for (let t = s.firstMs; t < rules.durationMs; ) {
    const drawn = s.lifeMs[0] + a.below(half + 1) + a.below(spread - half + 1);
    const life = Math.floor((drawn * (s.paceBase - Math.floor(t / s.paceDiv))) / s.paceBase);
    const path = dome(a, sky, field, starRadius);
    if (t + life <= rules.durationMs) out.push(star("star", t, life, starRadius, path));
    t += s.gapBase - Math.floor(t / s.gapDiv) + a.range(s.jitter[0], s.jitter[1]);
  }

  const g = rules.spawn.gold;
  const goldRadius = rules.kinds.gold.radius[field];
  const b = rng(seed, 2);
  for (const win of g.windows) {
    const spawnMs = win[0] + b.below(win[1] - win[0]);
    const life = spanOf(b, g.lifeMs);
    out.push(star("gold", spawnMs, life, goldRadius, dome(b, sky, field, goldRadius)));
  }

  const rb = rules.spawn.rainbow;
  const rainbowRadius = rules.kinds.rainbow.radius[field];
  const c = rng(seed, 3);
  for (const win of rb.windows) {
    const spawnMs = win[0] + c.below(win[1] - win[0]);
    const life = spanOf(c, rb.lifeMs);
    out.push(star("rainbow", spawnMs, life, rainbowRadius, dome(c, sky, field, rainbowRadius)));
  }

  const tq = rules.spawn.turquoise;
  const turquoiseRadius = rules.kinds.turquoise.radius[field];
  const d = rng(seed, 4);
  for (const win of tq.windows) {
    const spawnMs = win[0] + d.below(win[1] - win[0]);
    const life = spanOf(d, tq.lifeMs);
    out.push(star("turquoise", spawnMs, life, turquoiseRadius, dome(d, sky, field, turquoiseRadius)));
  }

  const order = out.map((_, i) => i).sort((p, q) => out[p].spawnMs - out[q].spawnMs || p - q);
  return order.map((src, index) => ({ index, ...out[src] }));
}
