export type FieldId = "wide" | "tall";

export interface FieldSize {
  w: number;
  h: number;
}

export const FIELD_IDS: readonly FieldId[] = ["wide", "tall"];

export const FIELDS: Record<FieldId, FieldSize> = {
  wide: { w: 1600, h: 800 },
  tall: { w: 900, h: 1200 },
};

export function isFieldId(value: unknown): value is FieldId {
  return value === "wide" || value === "tall";
}
