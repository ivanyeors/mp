import type { Kind, StarFx, StarIn } from "@/components/explore/star-catch-fx";

export type FxDemoOptions = { t: number | null; kind: Kind; quality: 0 | 1 | 2; burst: boolean };

export const FX_DEMO_LOOP = 16;
export const FX_DEMO_ROUND_OFF = 14.2;
export const MASH_AT = Array.from({ length: 14 }, (_, i) => 3.3 + i * 0.12);
export const FX_DEMO_BURST = Array.from({ length: 8 }, (_, i) => ({ at: 4 + 0.7 * i, kind: (i === 3 ? 1 : 0) as Kind }));

type Path = { id: number; kind: Kind; t0: number; life: number; x: number; y: number; vx: number; vy: number; ax: number; ay: number };

export function parseFxDemo(fx: string | undefined, t: string | undefined, kind: string | undefined, q: string | undefined): FxDemoOptions | null {
  if (fx !== "demo") return null;
  const at = t != null && t !== "" ? Number(t) : NaN;
  const burst = kind === "burst";
  const k = burst ? 0 : ["star", "gold", "rainbow", "turquoise"].indexOf(kind ?? "rainbow");
  const level = q === "0" ? 0 : q === "1" ? 1 : 2;
  return { t: Number.isFinite(at) && at >= 0 ? Math.min(at, FX_DEMO_LOOP) : null, kind: (k < 0 ? 2 : k) as Kind, quality: level, burst };
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createFxDemo(deps: {
  fx: StarFx;
  setRound(on: boolean): void;
  view(): { width: number; height: number };
  floor(): number;
  kind: Kind;
  burst?: boolean;
}) {
  const { fx, kind } = deps;
  const burst = deps.burst === true;
  let burstPaths: Path[] = [];
  let T = 0;
  let started = false;
  let over = false;
  let list: Path[] = [];
  let featured: Path | null = null;
  const caught = new Set<number>();
  let fired = new Set<number>();

  const build = () => {
    const { width: W, height: H } = deps.view();
    const unit = Math.min(1.25, Math.max(1, Math.min(W, H * 0.6) / 390));
    const r = seeded(11);
    const out: Path[] = [];
    let id = 1;
    const line = (k: Kind, t0: number, x0: number, y0: number, x1: number, y1: number, speed: number) => {
      const d = Math.hypot(x1 - x0, y1 - y0);
      const p = { id: id++, kind: k, t0, life: d / speed, x: x0, y: y0, vx: ((x1 - x0) / d) * speed, vy: ((y1 - y0) / d) * speed, ax: 0, ay: 0 };
      out.push(p);
      return p;
    };
    const curve = (t0: number, life: number, p0: readonly [number, number], p1: readonly [number, number], p2: readonly [number, number], k: Kind = 2) => {
      const p = {
        id: id++,
        kind: k,
        t0,
        life,
        x: p0[0],
        y: p0[1],
        vx: (2 * (p1[0] - p0[0])) / life,
        vy: (2 * (p1[1] - p0[1])) / life,
        ax: (2 * (p2[0] - 2 * p1[0] + p0[0])) / (life * life),
        ay: (2 * (p2[1] - 2 * p1[1] + p0[1])) / (life * life),
      };
      out.push(p);
      return p;
    };
    const floor = Math.min(deps.floor(), H - 20);
    for (let t = 1.7; t < FX_DEMO_LOOP; t += 0.62) {
      const x0 = W * (0.06 + 0.88 * r());
      line(0, t + r() * 0.3, x0, -24, x0 + (r() - 0.5) * W * 0.3, floor, (150 + 60 * r()) * unit);
    }
    for (const t of [1.9, 5.6, 9.6, 12.2]) {
      const left = r() > 0.5;
      line(1, t, left ? -24 : W + 24, H * (0.05 + 0.2 * r()), left ? W * (0.55 + 0.4 * r()) : W * (0.05 + 0.4 * r()), floor, 330 * unit);
    }
    const at = 5.0;
    if (kind === 3) featured = curve(1.7, 6.5, [-30, H * 0.14], [W * 0.5, H * 0.02], [W + 30, H * 0.36], 3);
    else if (kind === 2) featured = curve(at - 0.5, 1.1, [-30, H * 0.3], [W * 0.5, H * 0.02], [W + 30, H * 0.42]);
    else if (kind === 1) featured = line(1, at - 1.0, -24, H * 0.06, W * 0.75, floor, 330 * unit);
    else featured = line(0, at - 1.6, W * 0.24, -24, W * 0.3, floor, 170 * unit);
    if (kind !== 2) curve(3.9, 1.1, [W + 30, H * 0.1], [W * 0.45, H * 0.0], [-30, H * 0.4]);
    else line(1, 3.6, W + 24, H * 0.08, W * 0.3, floor, 330 * unit);
    curve(7.9, 1.1, [-30, H * 0.08], [W * 0.62, H * 0.1], [W + 30, H * 0.5]);
    burstPaths = burst
      ? FX_DEMO_BURST.map((b, i) => {
          const x0 = W * (0.15 + 0.7 * ((i * 0.37 + 0.1) % 1));
          return line(b.kind, b.at - 0.8, x0, -24, x0 + W * (i % 2 ? 0.08 : -0.08), floor, (b.kind === 1 ? 330 : 170) * unit);
        })
      : [];
    list = out;
  };

  const starAt = (s: Path, t: number): StarIn => {
    const e = t - s.t0;
    return {
      id: s.id,
      kind: s.kind,
      x: s.x + s.vx * e + 0.5 * s.ax * e * e,
      y: s.y + s.vy * e + 0.5 * s.ay * e * e,
      vx: s.vx + s.ax * e,
      vy: s.vy + s.ay * e,
      ax: s.ax,
      ay: s.ay,
      age: e,
      alpha: s.kind === 2 ? 1 : Math.min(1, (s.life - e) / 0.3),
    };
  };
  const nearest = (k: Kind, x: number, y: number, t: number) => {
    let best: StarIn | null = null;
    let bd = Infinity;
    for (const s of list) {
      if (s.kind !== k || caught.has(s.id) || s === featured || burstPaths.includes(s) || t < s.t0 + 0.4 || t > s.t0 + s.life - 0.5) continue;
      const p = starAt(s, t);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  };
  const grab = (p: StarIn | null) => {
    if (!p) return;
    caught.add(p.id);
    fx.catchAt(p.x + 3, p.y + 2, p.kind);
    fx.absorb(p.id);
  };
  const mash = (p: StarIn) => fx.nudge(p.id, p.x - 9 + (p.id % 3) * 6, p.y + 7);
  const size = () => deps.view();
  const events: [number, (t: number) => void][] = [
    [0.1, () => fx.beat(1)],
    [0.6, () => fx.beat(1)],
    [1.1, () => fx.beat(1)],
    [1.6, () => fx.go()],
    [2.9, (t) => grab(nearest(0, size().width * 0.72, size().height * 0.3, t))],
    [3.7, () => fx.miss(size().width * 0.62, size().height * 0.22)],
    ...((burst
      ? FX_DEMO_BURST.map((b, i) => [b.at, (t: number) => burstPaths[i] && grab(starAt(burstPaths[i], t))])
      : [
          ...(kind === 3 ? MASH_AT.map((at) => [at, (t: number) => featured && mash(starAt(featured, t))]) : []),
          [5.0, (t: number) => featured && grab(starAt(featured, t))],
          [9.3, (t: number) => grab(nearest(0, size().width * 0.25, size().height * 0.35, t))],
          [9.52, (t: number) => grab(nearest(0, size().width * 0.7, size().height * 0.25, t))],
          [9.74, (t: number) => grab(nearest(1, size().width * 0.5, size().height * 0.3, t) ?? nearest(0, size().width * 0.5, size().height * 0.2, t))],
          [9.96, (t: number) => grab(nearest(0, size().width * 0.5, size().height * 0.4, t))],
        ]) as [number, (t: number) => void][]),
    [11.5, () => fx.beat(1)],
    [12.5, () => fx.beat(1)],
    [13.5, () => fx.beat(1.4)],
    [
      14.0,
      () => {
        fx.finish({ star: 5, gold: 1, rainbow: 1, turquoise: kind === 3 ? 1 : 0 });
        over = true;
      },
    ],
    [FX_DEMO_ROUND_OFF, () => deps.setRound(false)],
  ];

  const begin = () => {
    T = 0;
    over = false;
    fired = new Set();
    caught.clear();
    build();
    deps.setRound(true);
    started = true;
  };

  return {
    time: () => T,
    step(dt: number) {
      if (!started) begin();
      const prev = T;
      T += dt;
      if (T > FX_DEMO_LOOP) {
        begin();
        return;
      }
      const live: StarIn[] = [];
      if (!over) {
        for (const s of list) {
          if (caught.has(s.id) || T < s.t0 || T > s.t0 + s.life) continue;
          live.push(starAt(s, T));
        }
      }
      for (const c of list) if (c.kind === 2 && c.t0 - 0.4 > prev && c.t0 - 0.4 <= T) fx.cue(c.x, c.y);
      fx.setStars(live);
      events.forEach(([at, fn], i) => {
        if (at > prev && at <= T && !fired.has(i)) {
          fired.add(i);
          fn(at);
        }
      });
    },
  };
}
