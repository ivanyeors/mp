import { limitText, withinLimit } from "@/lib/rules-engine/input-limits";
import type { CmLimit } from "@/lib/rules-engine/types";
import { CM_PER_INCH, cmToInches, inchesToCm, roundCm } from "@/lib/rules-engine/units";

export type MeasurementUnit = "cm" | "in";

function draftCm(unit: MeasurementUnit, value: number): number {
  return roundCm(unit === "cm" ? value : inchesToCm(value));
}

export function normalizeMeasurementDraft(
  unit: MeasurementUnit,
  draft: string,
  minCm?: number,
  limit?: CmLimit,
): string | null {
  const trimmed = draft.trim();
  if (!trimmed || trimmed.endsWith(".") || trimmed.endsWith(",")) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  const cm = draftCm(unit, value);
  if (minCm === undefined ? cm <= 0 : cm < minCm) return null;
  if (!withinLimit(limit, cm)) return null;
  return String(cm);
}

export function measurementLimitMessage(
  unit: MeasurementUnit,
  draft: string,
  limit: CmLimit | undefined,
): string | null {
  const value = Number(draft.trim());
  if (!limit || draft.trim() === "" || !Number.isFinite(value)) return null;
  if (withinLimit(limit, draftCm(unit, value))) return null;
  const text = limitText(limit, unit === "cm" ? 1 : CM_PER_INCH, 2, unit);
  return text ? `Enter a measurement ${text}` : null;
}

export function displayMeasurement(unit: MeasurementUnit, cmValue: string): string {
  if (!cmValue.trim()) return "";
  const cm = Number(cmValue);
  if (!Number.isFinite(cm)) return cmValue;
  if (unit === "cm") return String(roundCm(cm));
  return String(Math.round(cmToInches(cm) * 100) / 100);
}
