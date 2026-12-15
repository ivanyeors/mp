import { z } from "zod";

import {
  AGE_GROUP_OPTIONS,
  BED_FIRMNESS_OPTIONS,
  BLOOD_PRESSURE_OPTIONS,
  GENDER_OPTIONS,
  SLEEP_POSITION_OPTIONS,
  type SingleSelectOption,
} from "@/lib/configurator/answer-options";
import { PAIN_AREA_OPTIONS } from "@/lib/configurator/pain-areas";
import { CM_PER_INCH } from "@/lib/rules-engine/units";
import type { FittingAnswersView } from "./view";

export const STAFF_FITTING_PHOTO_VIEWS = ["front", "side"] as const;
export type StaffFittingPhotoView = (typeof STAFF_FITTING_PHOTO_VIEWS)[number];
export const STAFF_FITTING_PHOTO_LABELS: Record<StaffFittingPhotoView, string> = {
  front: "Front view",
  side: "Side view",
};

const SLEEP_PAIN_OPTIONS: readonly SingleSelectOption[] = PAIN_AREA_OPTIONS;

const values = (options: readonly SingleSelectOption[]) => options.map((o) => o.value);
const oneOf = (options: readonly SingleSelectOption[]) =>
  z.string().refine((v) => v === "" || values(options).includes(v), "Not one of the answers");
const someOf = (options: readonly SingleSelectOption[]) =>
  z.array(z.string().refine((v) => values(options).includes(v), "Not one of the answers")).max(options.length);
const YesNo = z.enum(["yes", "no", ""]);
const Measurement = z.string().trim().max(12);

export const StaffFittingSchema = z.object({
  fittedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  unit: z.enum(["in", "cm"]),
  shoulderLength: Measurement,
  neckToBack: Measurement,
  headToBack: Measurement,
  neckLength: Measurement,
  gender: oneOf(GENDER_OPTIONS),
  ageGroup: oneOf(AGE_GROUP_OPTIONS),
  bloodPressureLevel: oneOf(BLOOD_PRESSURE_OPTIONS),
  bedFirmness: oneOf(BED_FIRMNESS_OPTIONS),
  earDiscomfortSideSleep: YesNo,
  acidReflux: YesNo,
  usesBolster: YesNo,
  sleepPainAreas: someOf(SLEEP_PAIN_OPTIONS),
  sleepPositionType: someOf(SLEEP_POSITION_OPTIONS),
  notes: z.string().trim().max(5000),
});

export type StaffFittingInput = z.infer<typeof StaffFittingSchema>;

export const MEASUREMENT_FIELDS = [
  { key: "shoulderLength", column: "shoulder_length_in", view: "shoulderLengthIn", letter: "A", label: "Shoulder length", minIn: 0 },
  { key: "neckToBack", column: "neck_to_back_in", view: "neckToBackIn", letter: "B", label: "Neck to back", minIn: 0 },
  { key: "headToBack", column: "head_to_back_in", view: "headToBackIn", letter: "C", label: "Head to back", minIn: -9 },
  { key: "neckLength", column: "neck_length_in", view: "neckLengthIn", letter: "D", label: "Neck length", minIn: 0 },
] as const;

const MAX_IN = 99;
const SGT_OFFSET_MS = 8 * 60 * 60_000;
const EARLIEST = "2000-01-01";

const sgDay = (at: Date) => new Date(at.getTime() + SGT_OFFSET_MS).toISOString().slice(0, 10);

export function todayInSingapore(now: Date = new Date()): string {
  return sgDay(now);
}

const labelOf = (options: readonly SingleSelectOption[], value: string) =>
  options.find((o) => o.value === value)?.label ?? null;
const valueOf = (options: readonly SingleSelectOption[], label: string | null) =>
  options.find((o) => o.label === label)?.value ?? "";
const bool = (v: "yes" | "no" | "") => (v === "" ? null : v === "yes");
const yesNo = (b: boolean | null): "yes" | "no" | "" => (b === null ? "" : b ? "yes" : "no");

export type StaffFittingColumns = {
  fitted_at: string;
  shoulder_length_in: number | null;
  neck_to_back_in: number | null;
  head_to_back_in: number | null;
  neck_length_in: number | null;
  gender: string | null;
  age_group: string | null;
  blood_pressure: string | null;
  bed_firmness: string | null;
  ear_discomfort_side_sleep: boolean | null;
  acid_reflux: boolean | null;
  uses_bolster: boolean | null;
  sleep_symptoms: string[];
  sleeper_type: string | null;
  notes: string | null;
};

export function staffFittingColumns(
  input: StaffFittingInput,
  now: Date = new Date(),
): { ok: true; columns: StaffFittingColumns } | { ok: false; error: string } {
  const today = sgDay(now);
  const day = new Date(`${input.fittedOn}T12:00:00+08:00`);
  if (Number.isNaN(day.getTime()) || sgDay(day) !== input.fittedOn) return { ok: false, error: "Enter the date of the fitting." };
  if (input.fittedOn > today) return { ok: false, error: "The fitting date cannot be in the future." };
  if (input.fittedOn < EARLIEST) return { ok: false, error: "The fitting date is too far back." };

  const inches: Record<string, number | null> = {};
  for (const field of MEASUREMENT_FIELDS) {
    const typed = input[field.key];
    if (typed === "") {
      inches[field.column] = null;
      continue;
    }
    const n = Number(typed);
    if (!Number.isFinite(n)) return { ok: false, error: `${field.label} must be a number.` };
    const value = Math.round((input.unit === "cm" ? n / CM_PER_INCH : n) * 100) / 100;
    const belowMin = field.minIn === 0 ? value <= 0 : value < field.minIn;
    if (belowMin || value > MAX_IN) {
      return { ok: false, error: `${field.label} is outside what a fitting can record.` };
    }
    inches[field.column] = value;
  }

  const positions = SLEEP_POSITION_OPTIONS.filter((o) => input.sleepPositionType.includes(o.value)).map((o) => o.label);
  const columns: StaffFittingColumns = {
    fitted_at: input.fittedOn === today ? now.toISOString() : day.toISOString(),
    shoulder_length_in: inches.shoulder_length_in,
    neck_to_back_in: inches.neck_to_back_in,
    head_to_back_in: inches.head_to_back_in,
    neck_length_in: inches.neck_length_in,
    gender: labelOf(GENDER_OPTIONS, input.gender),
    age_group: labelOf(AGE_GROUP_OPTIONS, input.ageGroup),
    blood_pressure: labelOf(BLOOD_PRESSURE_OPTIONS, input.bloodPressureLevel),
    bed_firmness: labelOf(BED_FIRMNESS_OPTIONS, input.bedFirmness),
    ear_discomfort_side_sleep: bool(input.earDiscomfortSideSleep),
    acid_reflux: bool(input.acidReflux),
    uses_bolster: bool(input.usesBolster),
    sleep_symptoms: SLEEP_PAIN_OPTIONS.filter((o) => input.sleepPainAreas.includes(o.value)).map((o) => o.label),
    sleeper_type: positions.length ? positions.join(", ") : null,
    notes: input.notes === "" ? null : input.notes,
  };

  const answered = Object.entries(columns).some(
    ([column, v]) => column !== "fitted_at" && v !== null && !(Array.isArray(v) && v.length === 0),
  );
  if (!answered) return { ok: false, error: "Enter at least one measurement or answer." };
  return { ok: true, columns };
}

export function emptyStaffFittingInput(now: Date = new Date()): StaffFittingInput {
  return {
    fittedOn: sgDay(now),
    unit: "in",
    shoulderLength: "",
    neckToBack: "",
    headToBack: "",
    neckLength: "",
    gender: "",
    ageGroup: "",
    bloodPressureLevel: "",
    bedFirmness: "",
    earDiscomfortSideSleep: "",
    acidReflux: "",
    usesBolster: "",
    sleepPainAreas: [],
    sleepPositionType: [],
    notes: "",
  };
}

export function staffFittingInputFrom(fitting: FittingAnswersView): StaffFittingInput {
  const positions = (fitting.sleeperType ?? "").split(", ");
  const measure = (n: number | null) => (n === null ? "" : String(n));
  return {
    fittedOn: sgDay(new Date(fitting.fittedAt)),
    unit: "in",
    shoulderLength: measure(fitting.shoulderLengthIn),
    neckToBack: measure(fitting.neckToBackIn),
    headToBack: measure(fitting.headToBackIn),
    neckLength: measure(fitting.neckLengthIn),
    gender: valueOf(GENDER_OPTIONS, fitting.gender),
    ageGroup: valueOf(AGE_GROUP_OPTIONS, fitting.ageGroup),
    bloodPressureLevel: valueOf(BLOOD_PRESSURE_OPTIONS, fitting.bloodPressure),
    bedFirmness: valueOf(BED_FIRMNESS_OPTIONS, fitting.bedFirmness),
    earDiscomfortSideSleep: yesNo(fitting.earDiscomfortSideSleep),
    acidReflux: yesNo(fitting.acidReflux),
    usesBolster: yesNo(fitting.usesBolster),
    sleepPainAreas: SLEEP_PAIN_OPTIONS.filter((o) => fitting.sleepSymptoms.includes(o.label)).map((o) => o.value),
    sleepPositionType: SLEEP_POSITION_OPTIONS.filter((o) => positions.includes(o.label)).map((o) => o.value),
    notes: fitting.notes ?? "",
  };
}
