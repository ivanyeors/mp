import { describe, expect, it } from "vitest";

import { toFittingView, type FittingRow } from "../records";
import {
  StaffFittingSchema,
  emptyStaffFittingInput,
  staffFittingColumns,
  staffFittingInputFrom,
  type StaffFittingInput,
} from "../staff-fitting";

const NOW = new Date("2026-12-15T03:00:00.000Z");

const full: StaffFittingInput = {
  fittedOn: "2026-12-01",
  unit: "in",
  shoulderLength: "18",
  neckToBack: "2.5",
  headToBack: "-1",
  neckLength: "3.25",
  gender: "female",
  ageGroup: "35-44",
  bloodPressureLevel: "high-blood",
  bedFirmness: "medium-soft",
  earDiscomfortSideSleep: "yes",
  acidReflux: "no",
  usesBolster: "",
  sleepPainAreas: ["neck", "lower-back"],
  sleepPositionType: ["side", "back"],
  notes: "Prefers the neck lower.",
};

const columnsOf = (input: StaffFittingInput) => {
  const read = staffFittingColumns(input, NOW);
  if (!read.ok) throw new Error(read.error);
  return read.columns;
};

describe("staffFittingColumns", () => {
  it("stores the questionnaire's answers by their labels and the measurements in inches", () => {
    expect(columnsOf(full)).toEqual({
      fitted_at: "2026-12-01T04:00:00.000Z",
      shoulder_length_in: 18,
      neck_to_back_in: 2.5,
      head_to_back_in: -1,
      neck_length_in: 3.25,
      gender: "Female",
      age_group: "35–44",
      blood_pressure: "High Blood",
      bed_firmness: "Medium Soft",
      ear_discomfort_side_sleep: true,
      acid_reflux: false,
      uses_bolster: null,
      sleep_symptoms: ["Neck pain", "Lower Back pain"],
      sleeper_type: "Side Sleeper, Back Sleeper",
      notes: "Prefers the neck lower.",
    });
  });

  it("converts centimetres to inches", () => {
    const columns = columnsOf({ ...emptyStaffFittingInput(NOW), unit: "cm", shoulderLength: "45.72", neckLength: "10" });
    expect(columns.shoulder_length_in).toBe(18);
    expect(columns.neck_length_in).toBe(3.94);
  });

  it("dates a fitting entered for today at the moment it is saved, in Singapore's day", () => {
    const lateEvening = new Date("2026-12-15T17:30:00.000Z");
    const input = { ...emptyStaffFittingInput(lateEvening), notes: "Walk-in" };
    expect(input.fittedOn).toBe("2026-12-16");
    const read = staffFittingColumns(input, lateEvening);
    expect(read.ok && read.columns.fitted_at).toBe("2026-12-15T17:30:00.000Z");
  });

  it.each([
    ["nothing answered", emptyStaffFittingInput(NOW), "at least one"],
    ["a date after today", { ...full, fittedOn: "2026-12-16" }, "future"],
    ["a date that does not exist", { ...full, fittedOn: "2026-02-31" }, "date of the fitting"],
    ["a measurement that is not a number", { ...full, neckToBack: "abc" }, "Neck to back must be a number"],
    ["a shoulder of zero", { ...full, shoulderLength: "0" }, "Shoulder length is outside"],
    ["a measurement past what the column holds", { ...full, unit: "cm" as const, shoulderLength: "300" }, "Shoulder length is outside"],
  ])("refuses %s", (_name, input, message) => {
    const read = staffFittingColumns(input, NOW);
    expect(read.ok ? null : read.error).toContain(message);
  });

  it("the schema refuses an answer that is not one of the questionnaire's", () => {
    expect(StaffFittingSchema.safeParse({ ...full, gender: "robot" }).success).toBe(false);
    expect(StaffFittingSchema.safeParse({ ...full, sleepPainAreas: ["elbow"] }).success).toBe(false);
    expect(StaffFittingSchema.safeParse(full).success).toBe(true);
  });
});

describe("staffFittingInputFrom", () => {
  it("reopens a saved fitting with the answers Staff gave", () => {
    const row = {
      id: "f-1",
      customer_id: "c-1",
      source: "staff",
      imported_at: NOW.toISOString(),
      created_customer: false,
      matched_by: null,
      name_on_form: null,
      email_on_form: null,
      mobile_on_form: null,
      recommended_size: null,
      configuration_type: null,
      profile_side: null,
      discovery_source: null,
      referred_by: null,
      serviced_by: "Mei",
      serviced_by_staff_id: null,
      drive_files: [],
      other_answers: {},
      ...columnsOf(full),
    } satisfies FittingRow;
    const view = toFittingView(row, new Map(), ["side"]);
    expect(view).toMatchObject({ source: "staff", matchedBy: null, photos: ["side"], files: [] });
    expect(staffFittingInputFrom(view)).toEqual(full);
  });
});
