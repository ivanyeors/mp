import { describe, expect, it } from "vitest";

import { cmToInches, displayMeasurement, inchesToCm, storedMeasurement } from "../measurement-units";

describe("cm / inch conversion", () => {
  it("converts 41 cm to 16.14 in and back to 41 cm", () => {
    expect(cmToInches("41")).toBe("16.14");
    expect(inchesToCm("16.14")).toBe("41");
  });

  it("stores an inch entry of 16 as 40.64 cm", () => {
    expect(inchesToCm("16")).toBe("40.64");
    expect(storedMeasurement("16", "in", "41")).toBe("40.64");
  });

  it("rounds to at most 2 decimals with no trailing zeros", () => {
    expect(cmToInches("25.4")).toBe("10");
    expect(cmToInches("12.7")).toBe("5");
    expect(cmToInches("30")).toBe("11.81");
    expect(inchesToCm("10")).toBe("25.4");
  });

  it("passes empty and non-numeric values through untouched", () => {
    for (const value of ["", "abc", "12cm", "1.2.3", "  "]) {
      expect(cmToInches(value)).toBe(value);
      expect(inchesToCm(value)).toBe(value);
      expect(storedMeasurement(value, "in", "41")).toBe(value);
    }
  });

  it("keeps an untouched value's original cm string, even where the round trip would drift", () => {
    for (const original of ["41", "41.334", "40.0", "39.999", "  41 ", "abc", ""]) {
      const shown = displayMeasurement(original, "in");
      expect(storedMeasurement(shown, "in", original)).toBe(original);
    }
    expect(inchesToCm(cmToInches("41.334"))).not.toBe("41.334");
  });

  it("restores the original cm string when an edit is typed back to the shown value", () => {
    expect(storedMeasurement("16.2", "in", "41.334")).toBe("41.15");
    expect(storedMeasurement("16.27", "in", "41.334")).toBe("41.334");
  });

  it("shows and stores cm unchanged in cm mode", () => {
    expect(displayMeasurement("41.334", "cm")).toBe("41.334");
    expect(storedMeasurement("41.", "cm", "41")).toBe("41.");
  });
});
