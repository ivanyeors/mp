import { describe, expect, it } from "vitest";
import { formatMinutes } from "@/lib/appointments/duration";

describe("formatMinutes", () => {
  it.each([
    [30, "30 min"],
    [60, "1 h"],
    [90, "1 h 30 min"],
    [0, "0 min"],
    [119.7, "2 h"],
    [59.6, "1 h"],
  ])("writes %d minutes as %s", (minutes, text) => {
    expect(formatMinutes(minutes)).toBe(text);
  });
});
