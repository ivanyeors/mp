export type MeasurementUnit = "cm" | "in";

export const MEASUREMENT_UNITS: readonly MeasurementUnit[] = ["cm", "in"];

export const CM_PER_INCH = 2.54;

const NUMBER = /^\s*-?(\d+\.?\d*|\.\d+)\s*$/;

function toTwoDecimals(value: number): string {
  return String(Number(value.toFixed(2)));
}

function convert(value: string, factor: number): string {
  if (!NUMBER.test(value)) return value;
  return toTwoDecimals(Number(value) * factor);
}

export function cmToInches(cm: string): string {
  return convert(cm, 1 / CM_PER_INCH);
}

export function inchesToCm(inches: string): string {
  return convert(inches, CM_PER_INCH);
}

export function displayMeasurement(cm: string, unit: MeasurementUnit): string {
  return unit === "in" ? cmToInches(cm) : cm;
}

export function formatHeight(cm: number, unit: MeasurementUnit): string {
  if (unit === "cm") return `${toTwoDecimals(cm)} cm`;
  const totalInches = Math.round(cm / CM_PER_INCH);
  return `${Math.floor(totalInches / 12)} ft ${totalInches % 12} in`;
}

export function storedMeasurement(typed: string, unit: MeasurementUnit, originalCm: string): string {
  if (unit === "cm") return typed;
  if (typed === cmToInches(originalCm)) return originalCm;
  return inchesToCm(typed);
}
