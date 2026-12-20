import type { FieldId } from "./field";

export type StarKind = "star" | "gold" | "rainbow";

export const KINDS: readonly StarKind[] = ["star", "gold", "rainbow"];

export type Span = readonly [number, number];

export interface KindRules {
  value: number;
  radius: Record<FieldId, number>;
  rank: number;
  cueMs: number;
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
  spawn: {
    star: {
      firstMs: number;
      gapBase: number;
      gapDiv: number;
      jitter: Span;
      lifeBase: number;
      lifeDiv: number;
      bandPct: Span;
      driftPct: number;
    };
    gold: { windows: readonly Span[]; lifeMs: number; bowPct: number };
    rainbow: {
      windows: readonly Span[];
      lifeMs: number;
      shapes: readonly Span[];
      chordPct: Span;
      liftPct: Span;
      padPct: number;
    };
  };
}

export const RULES: Rules = {
  durationMs: 60000,
  maxTaps: 600,
  minTapGapMs: 20,
  hitLagsMs: [0, 16, 32, 48],
  kinds: {
    star: { value: 10, radius: { wide: 64, tall: 102 }, rank: 1, cueMs: 0 },
    gold: { value: 50, radius: { wide: 50, tall: 83 }, rank: 2, cueMs: 0 },
    rainbow: { value: 150, radius: { wide: 44, tall: 69 }, rank: 3, cueMs: 400 },
  },
  combo: { steps: [5, 12, 21, 32], emptyLockMs: 250 },
  nearFactor: 2,
  rush: { ms: 6000, times: 2 },
  bonus: { steadyMinCatches: 20, steadyPer: 20, steadyFloorPct: 60, sweep: 1000 },
  spawn: {
    star: {
      firstMs: 800,
      gapBase: 1000,
      gapDiv: 125,
      jitter: [-100, 99],
      lifeBase: 2800,
      lifeDiv: 100,
      bandPct: [8, 92],
      driftPct: 12,
    },
    gold: {
      windows: [
        [6000, 16000],
        [16000, 26000],
        [26000, 36000],
        [36000, 46000],
        [46000, 56000],
      ],
      lifeMs: 1700,
      bowPct: 25,
    },
    rainbow: {
      windows: [
        [12000, 20000],
        [25000, 33000],
        [38000, 46000],
        [51000, 53500],
      ],
      lifeMs: 1100,
      shapes: [
        [920, 603],
        [880, 660],
        [840, 710],
        [800, 755],
        [760, 795],
      ],
      chordPct: [100, 120],
      liftPct: [5, 15],
      padPct: 4,
    },
  },
};

export function multiplier(rules: Rules, combo: number): number {
  let m = 1;
  for (const step of rules.combo.steps) if (combo >= step) m += 1;
  return m;
}
