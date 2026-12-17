import { describe, expect, it } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS, type WeeklyAvailability } from "@/lib/appointments/settings";
import { nextOpeningLabel, teamHours, weeklyHoursLines } from "../team-hours";

const week = DEFAULT_APPOINTMENT_SETTINGS.availability;
const at = (iso: string) => new Date(iso);

describe("teamHours, default week (Sun, Tue to Sat, 10:00 to 19:00 Singapore time)", () => {
  it("is open inside a window, read in Singapore time not UTC, until the window closes", () => {
    expect(teamHours(week, at("2026-12-15T02:30:00Z"))).toMatchObject({ open: true, closesAt: "2026-12-15T11:00:00.000Z" });
  });

  it("reads the Singapore day when it differs from the UTC day", () => {
    expect(teamHours(week, at("2026-12-14T16:30:00Z"))).toEqual({
      open: false,
      closesAt: null,
      nextOpening: "2026-12-15T02:00:00.000Z",
    });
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
    expect(t).toEqual({ open: false, closesAt: null, nextOpening: "2026-12-15T02:00:00.000Z" });
  });

  it("gives no next opening for a week with no windows", () => {
    const empty: WeeklyAvailability = Array.from({ length: 7 }, () => []);
    expect(teamHours(empty, at("2026-12-15T02:30:00Z"))).toEqual({ open: false, closesAt: null, nextOpening: null });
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
      closesAt: null,
      nextOpening: "2026-12-15T06:00:00.000Z",
    });
  });
});

describe("teamHours, an early-morning Singapore window", () => {
  const early: WeeklyAvailability = Array.from({ length: 7 }, () => []);
  early[2] = [{ start: "06:00", end: "08:00" }];

  it("is open on Tuesday morning in Singapore while it is still Monday in UTC", () => {
    expect(teamHours(early, at("2026-12-14T22:30:00Z"))).toEqual({
      open: true,
      closesAt: "2026-12-15T00:00:00.000Z",
      nextOpening: "2026-12-21T22:00:00.000Z",
    });
  });

  it("is closed before the window, late Monday UTC", () => {
    expect(teamHours(early, at("2026-12-14T16:00:00Z"))).toMatchObject({ open: false, nextOpening: "2026-12-14T22:00:00.000Z" });
    expect(teamHours(early, at("2026-12-14T21:59:00Z")).open).toBe(false);
  });

  it("is closed after the window, on the Tuesday in both zones", () => {
    expect(teamHours(early, at("2026-12-15T00:00:00Z")).open).toBe(false);
  });
});

describe("teamHours with blocks covering part of a window", () => {
  const sgt = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+08:00`).toISOString();
  const tue = "2026-12-15";

  it("is closed in a morning block and opens when it lifts", () => {
    const blocked = [{ start: sgt(tue, "09:00"), end: sgt(tue, "12:00") }];
    expect(teamHours(week, new Date(sgt(tue, "10:30")), blocked)).toEqual({
      open: false,
      closesAt: null,
      nextOpening: sgt(tue, "12:00"),
    });
  });

  it("closes for a midday block and opens again after it", () => {
    const blocked = [{ start: sgt(tue, "12:00"), end: sgt(tue, "14:00") }];
    expect(teamHours(week, new Date(sgt(tue, "11:00")), blocked)).toMatchObject({
      open: true,
      closesAt: sgt(tue, "12:00"),
      nextOpening: sgt(tue, "14:00"),
    });
    expect(teamHours(week, new Date(sgt(tue, "13:00")), blocked)).toEqual({
      open: false,
      closesAt: null,
      nextOpening: sgt(tue, "14:00"),
    });
  });

  it("treats two overlapping blocks as one", () => {
    const blocked = [
      { start: sgt(tue, "12:00"), end: sgt(tue, "14:00") },
      { start: sgt(tue, "13:00"), end: sgt(tue, "15:30") },
    ];
    expect(teamHours(week, new Date(sgt(tue, "14:30")), blocked)).toEqual({
      open: false,
      closesAt: null,
      nextOpening: sgt(tue, "15:30"),
    });
    expect(teamHours(week, new Date(sgt(tue, "11:00")), blocked).closesAt).toBe(sgt(tue, "12:00"));
  });
});

describe("teamHours with blocked ranges", () => {
  const blocked = [{ start: "2026-12-14T16:00:00.000Z", end: "2026-12-15T16:00:00.000Z" }];

  it("is closed in a Tuesday window on a blocked Tuesday and next opens Wednesday", () => {
    expect(teamHours(week, at("2026-12-15T02:30:00Z"), blocked)).toEqual({
      open: false,
      closesAt: null,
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

  it("names the date, not the bare weekday, a week or more ahead", () => {
    expect(nextOpeningLabel("2026-12-22T02:00:00.000Z", at("2026-12-15T12:00:00Z"))).toBe("Tue 22 Dec at 10am");
  });

  it("labels a one-day week after closing with next week's date", () => {
    const tuesdays: WeeklyAvailability = Array.from({ length: 7 }, () => []);
    tuesdays[2] = [{ start: "10:00", end: "19:00" }];
    const now = at("2026-12-15T11:30:00Z");
    const t = teamHours(tuesdays, now);
    expect(t.nextOpening).toBe("2026-12-22T02:00:00.000Z");
    expect(nextOpeningLabel(t.nextOpening!, now)).toBe("Tue 22 Dec at 10am");
  });

  it("labels the opening after a week-long block with its date", () => {
    const now = at("2026-12-15T02:30:00Z");
    const blocked = [{ start: "2026-12-14T16:00:00.000Z", end: "2026-12-21T16:00:00.000Z" }];
    const t = teamHours(week, now, blocked);
    expect(t).toEqual({ open: false, closesAt: null, nextOpening: "2026-12-22T02:00:00.000Z" });
    expect(nextOpeningLabel(t.nextOpening!, now)).toBe("Tue 22 Dec at 10am");
  });
});

describe("weeklyHoursLines", () => {
  it("joins consecutive days with the same hours and leaves closed days out", () => {
    expect(weeklyHoursLines(week)).toEqual(["Sun, 10am to 7pm", "Tue to Sat, 10am to 7pm"]);
  });

  it("starts a new line where the hours change or a closed day breaks the run", () => {
    const w: WeeklyAvailability = [
      [],
      [{ start: "09:30", end: "13:00" }, { start: "14:00", end: "18:00" }],
      [{ start: "09:30", end: "13:00" }, { start: "14:00", end: "18:00" }],
      [],
      [{ start: "09:30", end: "13:00" }, { start: "14:00", end: "18:00" }],
      [{ start: "12:00", end: "20:00" }],
      [],
    ];
    expect(weeklyHoursLines(w)).toEqual([
      "Mon to Tue, 9:30am to 1pm and 2pm to 6pm",
      "Thu, 9:30am to 1pm and 2pm to 6pm",
      "Fri, 12pm to 8pm",
    ]);
  });

  it("is empty for a week with no windows", () => {
    expect(weeklyHoursLines([[], [], [], [], [], [], []])).toEqual([]);
  });
});
