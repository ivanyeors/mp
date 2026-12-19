import type { CmLimit, EngineInputs, InputLimits, OutOfRangeInput, RangeBand, RuleGraphJson } from "./types";

export const NO_LIMIT: CmLimit = { minCm: null, maxCm: null };

export const HUMAN_HEIGHT: CmLimit = { minCm: 80, maxCm: 250 };

export const HUMAN_LIMITS: InputLimits = { height_cm: HUMAN_HEIGHT };

export function bandsNoShopperReaches(inputKey: string, bands: readonly RangeBand[]): RangeBand[] {
  const human = HUMAN_LIMITS[inputKey];
  if (!human) return [];
  return bands.filter(
    (b) =>
      (human.maxCm != null && b.minCm != null && b.minCm > human.maxCm) ||
      (human.minCm != null && b.maxCm != null && b.maxCm <= human.minCm),
  );
}

export function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

export function rangeSpan(bands: readonly RangeBand[]): CmLimit {
  if (bands.length === 0) return NO_LIMIT;
  const mins = bands.map((b) => b.minCm);
  const maxs = bands.map((b) => b.maxCm);
  return {
    minCm: mins.some((m) => m == null) ? null : Math.min(...(mins as number[])),
    maxCm: maxs.some((m) => m == null) ? null : Math.max(...(maxs as number[])),
  };
}

export function narrowLimit(a: CmLimit, b: CmLimit): CmLimit {
  return {
    minCm: a.minCm == null ? b.minCm : b.minCm == null ? a.minCm : Math.max(a.minCm, b.minCm),
    maxCm: a.maxCm == null ? b.maxCm : b.maxCm == null ? a.maxCm : Math.min(a.maxCm, b.maxCm),
  };
}

export function graphInputLimits(graph: RuleGraphJson): InputLimits {
  const out: InputLimits = {};
  for (const n of graph.nodes) {
    if (n.type !== "range") continue;
    const span = rangeSpan(n.bands);
    const prev = out[n.inputKey];
    out[n.inputKey] = prev ? narrowLimit(prev, span) : span;
  }
  return out;
}

export function withinLimit(limit: CmLimit | undefined, cm: number): boolean {
  if (!limit) return true;
  if (limit.minCm != null && cm < limit.minCm) return false;
  if (limit.maxCm != null && cm > limit.maxCm) return false;
  return true;
}

export function limitIsEmpty(limit: CmLimit): boolean {
  return limit.minCm != null && limit.maxCm != null && limit.minCm > limit.maxCm;
}

export function outOfRangeInputs(graph: RuleGraphJson, inputs: EngineInputs): OutOfRangeInput[] {
  const out: OutOfRangeInput[] = [];
  for (const [key, limit] of Object.entries(graphInputLimits(graph))) {
    const valueCm = asNumber(inputs[key]);
    if (valueCm == null || withinLimit(limit, valueCm)) continue;
    out.push({ key, valueCm, limit });
  }
  return out;
}

export function limitInUnit(
  limit: CmLimit,
  cmPerUnit: number,
  decimals: number,
): { min: number | null; max: number | null } {
  const f = 10 ** decimals;
  const noise = 1e-6;
  return {
    min: limit.minCm == null ? null : Math.ceil((limit.minCm / cmPerUnit) * f - noise) / f,
    max: limit.maxCm == null ? null : Math.floor((limit.maxCm / cmPerUnit) * f + noise) / f,
  };
}

export function limitText(limit: CmLimit, cmPerUnit: number, decimals: number, unit: string): string | null {
  const { min, max } = limitInUnit(limit, cmPerUnit, decimals);
  if (min != null && max != null) return `between ${min} and ${max} ${unit}`;
  if (min != null) return `at least ${min} ${unit}`;
  if (max != null) return `at most ${max} ${unit}`;
  return null;
}
