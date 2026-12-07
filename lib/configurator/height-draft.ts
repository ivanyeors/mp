import { limitText, narrowLimit, withinLimit } from "@/lib/rules-engine/input-limits";
import type { CmLimit } from "@/lib/rules-engine/types";
import { CM_PER_INCH, cmToInches, inchesToCm, roundCm } from "@/lib/rules-engine/units";

export type HeightUnit = "cm" | "m" | "in";

const HUMAN_HEIGHT: CmLimit = { minCm: 80, maxCm: 250 };

export function heightLimit(engineLimit?: CmLimit): CmLimit {
  return engineLimit ? narrowLimit(HUMAN_HEIGHT, engineLimit) : HUMAN_HEIGHT;
}

export function normalizeHeightDraft(
  unit: HeightUnit,
  draft: string,
  engineLimit?: CmLimit,
): string | null {
  const trimmed = draft.trim();
  if (!trimmed || trimmed.endsWith(".") || trimmed.endsWith(",")) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) return null;
  const cm = roundCm(unit === "cm" ? value : unit === "m" ? value * 100 : inchesToCm(value));
  if (!withinLimit(heightLimit(engineLimit), cm)) return null;
  return String(cm);
}

const HEIGHT_UNIT_CM: Record<HeightUnit, { cmPerUnit: number; decimals: number }> = {
  cm: { cmPerUnit: 1, decimals: 1 },
  m: { cmPerUnit: 100, decimals: 2 },
  in: { cmPerUnit: CM_PER_INCH, decimals: 2 },
};

export function heightLimitMessage(unit: HeightUnit, engineLimit?: CmLimit): string {
  const { cmPerUnit, decimals } = HEIGHT_UNIT_CM[unit];
  return `Enter a height ${limitText(heightLimit(engineLimit), cmPerUnit, decimals, unit)}`;
}

export function displayHeight(unit: HeightUnit, heightCm: string): string {
  const cm = Number(heightCm);
  if (!Number.isFinite(cm) || heightCm.trim() === "") return "";
  if (unit === "cm") return String(Math.round(cm * 10) / 10);
  if (unit === "m") return String(Math.round(cm) / 100);
  return String(Math.round(cmToInches(cm) * 100) / 100);
}

export function heightInchesRoundTrip(inches: number): number {
  return roundCm(inchesToCm(inches));
}
