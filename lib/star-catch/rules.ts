import type { FieldId } from "./field";

export type StarKind = "star" | "gold" | "rainbow" | "turquoise";

export const KINDS: readonly StarKind[] = ["star", "gold", "rainbow", "turquoise"];

export type Span = readonly [number, number];

export interface KindRules {
  value: number;
  radius: Record<FieldId, number>;
  rank: number;
  cueMs: number;
  hits: number;
}

export interface Sky {
  horizon: Record<FieldId, number>;
  farPct: number;
  starts: { side: number; top: number; high: number };
  bandPct: Span;
  sidePct: Span;
  highPct: Span;
  reachPct: number;
  turnPct: Span;
  dropPct: Span;
}

export interface Rules {
  durationMs: number;
  maxTaps: number;
  minTapGapMs: number;
  hitLagsMs: readonly number[];
  kinds: Record<StarKind, KindRules>;
  combo: { steps: readonly number[]; emptyLockMs: number };
  nearFactor: number;
  rush: { ms: number; times: number };
  bonus: { steadyMinCatches: number; steadyPer: number; steadyFloorPct: number; sweep: number };
  sky: Sky;
  spawn: {
    star: {
      firstMs: number;
      gapBase: number;
      gapDiv: number;
      jitter: Span;
      lifeMs: Span;
      paceBase: number;
      paceDiv: number;
    };
    gold: { windows: readonly Span[]; lifeMs: Span };
    rainbow: { windows: readonly Span[]; lifeMs: Span };
    turquoise: { windows: readonly Span[]; lifeMs: Span };
  };
}

export const RULES: Rules = {
  durationMs: 60000,
  maxTaps: 600,
  minTapGapMs: 20,
  hitLagsMs: [0, 16, 32, 48],
  kinds: {
    star: { value: 10, radius: { wide: 64, tall: 102 }, rank: 1, cueMs: 0, hits: 1 },
    gold: { value: 50, radius: { wide: 50, tall: 83 }, rank: 2, cueMs: 250, hits: 1 },
    rainbow: { value: 150, radius: { wide: 44, tall: 69 }, rank: 3, cueMs: 400, hits: 1 },
    turquoise: { value: 5, radius: { wide: 72, tall: 115 }, rank: 0, cueMs: 0, hits: 50 },
  },
  combo: { steps: [5, 12, 21, 32], emptyLockMs: 250 },
  nearFactor: 2,
  rush: { ms: 6000, times: 2 },
  bonus: { steadyMinCatches: 20, steadyPer: 20, steadyFloorPct: 60, sweep: 1000 },
  sky: {
    horizon: { wide: 784, tall: 1124 },
    farPct: 60,
    starts: { side: 6, top: 2, high: 2 },
    bandPct: [6, 94],
    sidePct: [0, 40],
    highPct: [4, 30],
    reachPct: 30,
    turnPct: [55, 100],
    dropPct: [0, 35],
  },
  spawn: {
    star: {
      firstMs: 800,
      gapBase: 1000,
      gapDiv: 125,
      jitter: [-100, 99],
      lifeMs: [900, 4500],
      paceBase: 1000,
      paceDiv: 400,
    },
    gold: {
      windows: [
        [6000, 16000],
        [16000, 26000],
        [26000, 36000],
        [36000, 46000],
        [46000, 56000],
      ],
      lifeMs: [550, 900],
    },
    rainbow: {
      windows: [
        [12000, 20000],
        [25000, 33000],
        [38000, 46000],
        [51000, 53500],
      ],
      lifeMs: [400, 700],
    },
    turquoise: {
      windows: [
        [7000, 22000],
        [30000, 44000],
      ],
      lifeMs: [6000, 8000],
    },
  },
};

export function multiplier(rules: Rules, combo: number): number {
  let m = 1;
  for (const step of rules.combo.steps) if (combo >= step) m += 1;
  return m;
}
