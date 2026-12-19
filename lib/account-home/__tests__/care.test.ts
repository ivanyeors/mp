import { describe, expect, it } from "vitest";
import { careMonth, careNext, careStrip, careView, coversLine, type CareHome } from "@/lib/account-home/care";
import type { HomePerson } from "@/lib/account-home/tiles";
import { isoWeekday, type CareTick } from "@/lib/care/schedule";

const FRI_18_DEC = "2026-12-18";

const ticks: CareTick[] = [
  { task: "sheets", dueOn: "2026-11-20", pillows: 1, points: 1 },
  { task: "case", dueOn: "2026-11-20", pillows: 1, points: 2 },
  { task: "sheets", dueOn: "2026-11-27", pillows: 2, points: 2 },
  { task: "sheets", dueOn: "2026-12-04", pillows: 2, points: 2 },
];

const sampleCare = (over: Partial<CareHome> = {}): CareHome => ({
  today: FRI_18_DEC,
  washDay: 5,
  pillows: [{ arrivedOn: "2026-08-18" }, { arrivedOn: "2026-11-20" }],
  ticks,
  amounts: { sheets: 1, case: 2, whole: 5 },
  ...over,
});

const person = (name: string | null, pillowArrived: string | null | "none", bolsters = 0): HomePerson => ({
  key: name ?? "holder",
  name,
  pillow:
    pillowArrived === "none"
      ? null
      : {
          view: {} as never,
          product: "Premium Mpillow",
          tier: "premium",
          arrivedOn: pillowArrived,
          orderNumber: "MP-10482",
        },
  bolsters: Array.from({ length: bolsters }, (_, i) => ({ key: `${name}-b${i}`, arrivedOn: "2026-11-20", orderNumber: "MP-10482" })),
});

function cell(care: CareHome, task: "sheets" | "case" | "whole", dueOn: string) {
  const strip = careStrip(care, care.today);
  return strip.rows.find((r) => r.task === task)!.cells.find((c) => c?.dueOn === dueOn) ?? null;
}

describe("careStrip on the sample account, Fri 18 Dec 2026", () => {
  const care = sampleCare();
  const strip = careStrip(care, FRI_18_DEC);

  it("covers 6 weeks back, this week and 5 ahead, Monday to Monday", () => {
    expect(strip.weeks).toHaveLength(12);
    expect(strip.weeks[0]).toEqual({ monday: "2026-11-02", now: false });
    expect(strip.weeks.filter((w) => w.now)).toEqual([{ monday: "2026-12-14", now: true }]);
    expect(strip.weeks[11]!.monday).toBe("2027-01-18");
  });

  it("shows 11 Dec sheets moved on, 18 Dec sheets and case due, 4 Dec done with its points, 25 Dec ahead", () => {
    expect(cell(care, "sheets", "2026-12-11")).toMatchObject({ look: "moved", points: 0 });
    expect(cell(care, "sheets", "2026-12-18")).toMatchObject({ look: "due", points: 0 });
    expect(cell(care, "case", "2026-12-18")).toMatchObject({ look: "due", points: 0 });
    expect(cell(care, "sheets", "2026-12-04")).toEqual({ dueOn: "2026-12-04", look: "done", points: 2, pillows: 2 });
    expect(cell(care, "sheets", "2026-12-25")).toMatchObject({ look: "next" });
    expect(cell(care, "sheets", "2027-01-01")).toMatchObject({ look: "up" });
    expect(cell(care, "case", "2027-01-15")).toMatchObject({ look: "up" });
  });

  it("shows what each tick earned, not today's amount", () => {
    expect(cell(care, "sheets", "2026-11-20")).toMatchObject({ look: "done", points: 1, pillows: 1 });
    expect(cell(care, "case", "2026-11-20")).toMatchObject({ look: "done", points: 2 });
    const off = sampleCare({ amounts: { sheets: 0, case: 0, whole: 0 } });
    expect(cell(off, "sheets", "2026-12-04")).toMatchObject({ look: "done", points: 2 });
  });

  it("marks the Fridays before Mum's later weeks as moved on, never anything else", () => {
    const looks = strip.rows.flatMap((r) => r.cells.flatMap((c) => (c && c.dueOn < "2026-12-14" && c.look !== "done" ? [c.look] : [])));
    expect(new Set(looks)).toEqual(new Set(["moved"]));
  });

  it("puts every wash on the wash day", () => {
    const sunday = sampleCare({ washDay: 7, ticks: [] });
    const dates = careStrip(sunday, FRI_18_DEC).rows.flatMap((r) => r.cells.flatMap((c) => (c ? [c.dueOn] : [])));
    expect(dates.length).toBeGreaterThan(10);
    expect(new Set(dates.map(isoWeekday))).toEqual(new Set([7]));
  });
});

describe("careMonth on the sample account", () => {
  const month = careMonth(sampleCare(), FRI_18_DEC);
  const day = (d: string) => month.weeks.flat().find((c) => c.day === d)!;

  it("lays December out Monday first, from 30 Nov to 3 Jan", () => {
    expect(month.month).toBe("2026-12");
    expect(month.weeks).toHaveLength(5);
    expect(month.weeks[0]![0]!.day).toBe("2026-11-30");
    expect(month.weeks[4]![6]!.day).toBe("2027-01-03");
    expect(day("2026-11-30").inMonth).toBe(false);
  });

  it("marks done +2, moved on, due today, next and coming up on the Fridays only", () => {
    expect(day("2026-12-04").wash).toEqual({ look: "done", points: 2, tasks: ["sheets"] });
    expect(day("2026-12-11").wash).toMatchObject({ look: "moved", points: 0 });
    expect(day("2026-12-18").wash).toEqual({ look: "due", points: 0, tasks: ["sheets", "case"] });
    expect(day("2026-12-25").wash).toEqual({ look: "next", points: 0, tasks: ["sheets"] });
    expect(day("2027-01-01").wash).toMatchObject({ look: "up" });
    const washDays = month.weeks.flat().filter((c) => c.wash).map((c) => isoWeekday(c.day));
    expect(new Set(washDays)).toEqual(new Set([5]));
  });
});

describe("careNext", () => {
  it("gives the open wash first, then the next date, and the whole wash a year on", () => {
    expect(careNext(sampleCare(), FRI_18_DEC)).toEqual([
      { task: "sheets", dueOn: "2026-12-18", open: true },
      { task: "case", dueOn: "2026-12-18", open: true },
      { task: "whole", dueOn: "2027-08-20", open: false },
    ]);
  });

  it("moves to the next date once a wash is ticked", () => {
    const ticked = sampleCare({ ticks: [...ticks, { task: "sheets", dueOn: FRI_18_DEC, pillows: 2, points: 2 }] });
    expect(careNext(ticked, FRI_18_DEC)[0]).toEqual({ task: "sheets", dueOn: "2026-12-25", open: false });
  });
});

describe("coversLine", () => {
  it("reads as the mockup for your pillow, Mum's and a bolster", () => {
    const people = [person(null, "2026-11-20"), person("Mum", "2026-08-18"), person("Jamie", "none", 1)];
    expect(coversLine(people, 2, FRI_18_DEC)).toBe("Covers your pillow and Mum's. Jamie's Mbolster has no wash dates.");
  });

  it("lists everyone, puts you first, and counts pillows without a name", () => {
    expect(coversLine([person("Mum", "2026-08-18"), person(null, "2026-11-20"), person("Dad", "2026-11-20")], 3, FRI_18_DEC)).toBe(
      "Covers your pillow, Mum's and Dad's.",
    );
    expect(coversLine([person(null, "2026-11-20")], 2, FRI_18_DEC)).toBe("Covers your pillow and 1 more.");
    expect(coversLine([person("Mum", "2026-08-18")], 1, FRI_18_DEC)).toBe("Covers Mum's pillow.");
    expect(coversLine([], 2, FRI_18_DEC)).toBe("Covers every pillow on the account.");
  });

  it("leaves out a pillow that has not arrived and names every bolster", () => {
    const people = [person(null, "2026-12-24", 1), person("Mum", "2026-08-18"), person("Dad", "none", 2)];
    expect(coversLine(people, 1, FRI_18_DEC)).toBe("Covers Mum's pillow. Your and Dad's Mbolsters have no wash dates.");
  });
});

describe("careView", () => {
  const today = { today: FRI_18_DEC };
  it("is the calendar while a pillow is held", () => {
    expect(careView({ ...today, pillows: [{ arrivedOn: "2026-11-20" }] }, null)).toBe("calendar");
  });
  it("is the empty state for bolsters only or a pillow on its way, and nothing with nothing bought", () => {
    expect(careView({ ...today, pillows: [] }, { people: [person("Dad", "none", 1)], unnamed: null })).toBe("bolsters");
    expect(careView({ ...today, pillows: [] }, { people: [person(null, null)], unnamed: null })).toBe("coming");
    expect(careView({ ...today, pillows: [] }, { people: [], unnamed: { pillows: 1, bolsters: 0 } })).toBe("coming");
    expect(careView({ ...today, pillows: [] }, { people: [], unnamed: null })).toBeNull();
    expect(careView({ ...today, pillows: [] }, null)).toBeNull();
  });
});
