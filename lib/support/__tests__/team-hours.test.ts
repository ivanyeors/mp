import { describe, expect, it } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS, type WeeklyAvailability } from "@/lib/appointments/settings";
import { nextOpeningLabel, teamHours } from "../team-hours";

const week = DEFAULT_APPOINTMENT_SETTINGS.availability;
const at = (iso: string) => new Date(iso);

describe("teamHours, default week (Sun, Tue to Sat, 10:00 to 19:00 Singapore time)", () => {
  it("is open inside a window, read in Singapore time not UTC", () => {
    expect(teamHours(week, at("2026-12-15T02:30:00Z")).open).toBe(true);
  });

  it("is closed in the evening, read in Singapore time not UTC", () => {
    const t = teamHours(week, at("2026-12-15T12:00:00Z"));
    expect(t.open).toBe(false);
    expect(t.nextOpening).toBe("2026-12-16T02:00:00.000Z");
  });

  it("is open at 18:59 and closed at 19:00 the same day", () => {
    expect(teamHours(week, at("2026-12-15T10:59:00Z")).open).toBe(true);
    expect(teamHours(week, at("2026-12-15T11:00:00Z")).open).toBe(false);
  });

  it("is closed all Monday and next opens Tuesday at 10:00", () => {
    const t = teamHours(week, at("2026-12-14T03:00:00Z"));
    expect(t).toEqual({ open: false, nextOpening: "2026-12-15T02:00:00.000Z" });
  });

  it("gives no next opening for a week with no windows", () => {
    const empty: WeeklyAvailability = Array.from({ length: 7 }, () => []);
    expect(teamHours(empty, at("2026-12-15T02:30:00Z"))).toEqual({ open: false, nextOpening: null });
  });
});

describe("teamHours, a split day", () => {
  const split: WeeklyAvailability = Array.from({ length: 7 }, () => []);
  split[2] = [
    { start: "10:00", end: "13:00" },
    { start: "14:00", end: "19:00" },
  ];

  it("is closed between two windows and next opens at the second one", () => {
    expect(teamHours(split, at("2026-12-15T05:30:00Z"))).toEqual({
      open: false,
      nextOpening: "2026-12-15T06:00:00.000Z",
    });
  });
});

describe("teamHours with blocked ranges", () => {
  const blocked = [{ start: "2026-12-14T16:00:00.000Z", end: "2026-12-15T16:00:00.000Z" }];

  it("is closed in a Tuesday window on a blocked Tuesday and next opens Wednesday", () => {
    expect(teamHours(week, at("2026-12-15T02:30:00Z"), blocked)).toEqual({
      open: false,
      nextOpening: "2026-12-16T02:00:00.000Z",
    });
  });
});

describe("nextOpeningLabel", () => {
  it("says today, tomorrow or the weekday, in Singapore time", () => {
    expect(nextOpeningLabel("2026-12-15T02:00:00.000Z", at("2026-12-14T17:00:00Z"))).toBe("today at 10am");
    expect(nextOpeningLabel("2026-12-16T02:00:00.000Z", at("2026-12-15T12:00:00Z"))).toBe("tomorrow at 10am");
    expect(nextOpeningLabel("2026-12-15T02:00:00.000Z", at("2026-12-13T12:00:00Z"))).toBe("Tue at 10am");
    expect(nextOpeningLabel("2026-12-15T06:30:00.000Z", at("2026-12-15T05:00:00Z"))).toBe("today at 2:30pm");
  });
});
