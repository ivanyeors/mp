import { describe, expect, it } from "vitest";
import { careCalendarIcs, careRules } from "@/lib/account-home/care-ics";
import { foldIcsLine } from "@/lib/appointments/ics";
import { parseIcs, type IcsComponent } from "./ics-parse";
import { NO_CARE_POINTS, addDays, isoWeekday, washDates, type CareInput, type WashDay, type WashTask } from "@/lib/care/schedule";

const NOW = new Date("2026-12-18T04:00:00Z");
const OPTS = { customerId: "cust-1", accountUrl: "https://www.mpillow.com/en-sg/account", now: NOW };

const input = (washDay: WashDay, arrivals: string[]): CareInput => ({
  washDay,
  washDaySetOn: null,
  pillows: arrivals.map((arrivedOn) => ({ arrivedOn })),
  ticks: [{ task: "sheets", dueOn: "2026-12-04", pillows: 2, points: 2 }],
  amounts: NO_CARE_POINTS,
});

const CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const dashed = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

function occurrences(event: IcsComponent, until: string): string[] {
  const start = dashed(event.props.get("DTSTART;VALUE=DATE")!);
  const rule = Object.fromEntries(event.props.get("RRULE")!.split(";").map((p) => p.split("=") as [string, string]));
  const byday = /^(\d?)([A-Z]{2})$/.exec(rule.BYDAY!)!;
  const weekday = CODES.indexOf(byday[2]!) + 1;
  const excluded = event.props.get("EXDATE;VALUE=DATE")?.split(",").map(dashed) ?? [];
  const out: string[] = [];
  for (let d = start; d <= until; d = addDays(d, 1)) {
    if (isoWeekday(d) !== weekday || excluded.includes(d)) continue;
    const month = Number(d.slice(5, 7));
    const day = Number(d.slice(8));
    if (rule.FREQ === "WEEKLY") out.push(d);
    else if (rule.FREQ === "MONTHLY" && Math.ceil(day / 7) === Number(byday[1])) out.push(d);
    else if (rule.FREQ === "YEARLY" && Number(rule.BYMONTH) === month && rule.BYMONTHDAY!.split(",").map(Number).includes(day)) out.push(d);
  }
  return out;
}

const TASK_OF: Record<string, WashTask> = {
  "Mpillow: wash the cover sheets": "sheets",
  "Mpillow: wash the pillow cases": "case",
  "Mpillow: wash the whole pillow": "whole",
};

function fileDates(ics: string, until: string): Record<WashTask, string[]> {
  const out: Record<WashTask, string[]> = { sheets: [], case: [], whole: [] };
  for (const e of parseIcs(ics).children) out[TASK_OF[e.props.get("SUMMARY")!]!].push(...occurrences(e, until));
  for (const t of Object.values(out)) t.sort();
  return out;
}

function datesOf(care: CareInput, until: string): Record<WashTask, string[]> {
  const all = washDates({ ...care, ticks: [] }, "2026-01-01", "2020-01-01", until);
  const of = (task: WashTask) => all.filter((w) => w.task === task).map((w) => w.dueOn);
  return { sheets: of("sheets"), case: of("case"), whole: of("whole") };
}

describe("the care calendar file", () => {
  it("has the three recurring rules on the wash day, each from the first date a pillow is due", () => {
    const cal = parseIcs(careCalendarIcs(input(5, ["2026-08-18", "2026-11-20"]), OPTS)!);
    expect(cal.children.map((e) => [e.props.get("SUMMARY"), e.props.get("DTSTART;VALUE=DATE"), e.props.get("RRULE")])).toEqual([
      ["Mpillow: wash the cover sheets", "20260821", "FREQ=WEEKLY;BYDAY=FR"],
      ["Mpillow: wash the pillow cases", "20260821", "FREQ=MONTHLY;BYDAY=3FR"],
      ["Mpillow: wash the whole pillow", "20270820", "FREQ=YEARLY;BYMONTH=8;BYMONTHDAY=18,19,20,21,22,23,24;BYDAY=FR"],
    ]);
  });

  it("follows the wash day chosen", () => {
    const cal = parseIcs(careCalendarIcs(input(7, ["2026-08-18", "2026-11-20"]), OPTS)!);
    expect(cal.children.map((e) => [e.props.get("DTSTART;VALUE=DATE"), e.props.get("RRULE")])).toEqual([
      ["20260823", "FREQ=WEEKLY;BYDAY=SU"],
      ["20260920", "FREQ=MONTHLY;BYDAY=3SU"],
      ["20270822", "FREQ=YEARLY;BYMONTH=8;BYMONTHDAY=18,19,20,21,22,23,24;BYDAY=SU"],
    ]);
    for (const e of cal.children) expect(isoWeekday(dashed(e.props.get("DTSTART;VALUE=DATE")!))).toBe(7);
  });

  it("gives every event a stable id, a stamp, one whole day and a folded description", () => {
    const text = careCalendarIcs(input(5, ["2026-11-20"]), OPTS)!;
    const sheets = parseIcs(text).children[0]!;
    expect(sheets.props.get("UID")).toBe("care-sheets-cust-1@mpillow.com");
    expect(sheets.props.get("DTSTAMP")).toBe("20261218T040000Z");
    expect(sheets.props.get("DTEND;VALUE=DATE")).toBe("20261128");
    expect(sheets.props.get("DESCRIPTION")).toBe(
      "Every pillow on your account\\, each week on your wash day. Tick it on your account page when it's done: https://www.mpillow.com/en-sg/account",
    );
    expect(text).toContain("\r\n ");
  });

  it("is no file at all with no pillow: a calendar needs an event", () => {
    expect(careCalendarIcs(input(5, []), OPTS)).toBeNull();
    expect(careRules(input(5, []))).toEqual([]);
  });

  it("starts each rule on the first date a pillow is due whenever the wash day changed", () => {
    const changed = { ...input(6, ["2026-08-18"]), washDaySetOn: "2026-12-18" };
    expect(careRules(changed).map((r) => [r.task, r.start])).toEqual(careRules(input(6, ["2026-08-18"])).map((r) => [r.task, r.start]));
  });

  const ARRIVALS = ["2026-08-18", "2026-08-28", "2026-04-27", "2026-12-29", "2026-01-31", "2026-03-26"];
  for (const arrived of ARRIVALS) {
    it(`lands on the schedule's dates for 12 years, every wash day, for a pillow that arrived ${arrived}`, () => {
      for (const day of [1, 2, 3, 4, 5, 6, 7] as WashDay[]) {
        const care = input(day, [arrived, "2026-11-20"]);
        const until = addDays(arrived, 12 * 366);
        expect(fileDates(careCalendarIcs(care, OPTS)!, until), `wash day ${day}`).toEqual(datesOf(care, until));
      }
    });
  }

  for (const arrived of ["2027-02-25", "2028-02-29", "2026-02-23"]) {
    it(`misses no whole wash for a late-February arrival (${arrived}); an extra falls only in a leap-year March`, () => {
      for (const day of [1, 2, 3, 4, 5, 6, 7] as WashDay[]) {
        const care = input(day, [arrived]);
        const until = addDays(arrived, 30 * 366);
        const file = fileDates(careCalendarIcs(care, OPTS)!, until).whole;
        const schedule = datesOf(care, until).whole;
        expect(schedule.filter((d) => !file.includes(d)), `wash day ${day}`).toEqual([]);
        for (const extra of file.filter((d) => !schedule.includes(d))) {
          const year = Number(extra.slice(0, 4));
          expect(extra.slice(5, 7)).toBe("03");
          expect(year % 4).toBe(0);
          expect(schedule.some((d) => d.startsWith(`${year}-02`))).toBe(true);
        }
      }
    });
  }
});

describe("a whole wash the page hides after a whole wash was ticked", () => {
  const whole = (dueOn: string) => ({ task: "whole" as const, dueOn, pillows: 1, points: 5 });
  const wholeEvents = (care: CareInput) =>
    parseIcs(careCalendarIcs(care, OPTS)!)
      .children.filter((e) => e.props.get("SUMMARY") === "Mpillow: wash the whole pillow")
      .map((e) => [e.props.get("DTSTART;VALUE=DATE"), e.props.get("RRULE"), e.props.get("EXDATE;VALUE=DATE") ?? null]);
  const pageWhole = (care: CareInput, until: string) =>
    washDates(care, "2027-09-06", "2027-09-06", until)
      .filter((w) => w.task === "whole" && w.state !== "done")
      .map((w) => w.dueOn);

  it("leaves out Fri 17 Dec 2027 once Mum, ticked on Fri 3 Sep 2027, is unlinked and her pillow starts from its 16 Dec 2026 delivery", () => {
    const care = { ...input(5, ["2026-12-16"]), ticks: [whole("2027-09-03")] };
    expect(wholeEvents(care)).toEqual([["20271217", "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=16,17,18,19,20,21,22;BYDAY=FR", "20271217"]]);
    expect(fileDates(careCalendarIcs(care, OPTS)!, "2031-01-31").whole).toEqual(["2028-12-22", "2029-12-21", "2030-12-20"]);
    expect(pageWhole(care, "2031-01-31")).toEqual(["2028-12-22", "2029-12-21", "2030-12-20"]);
  });

  it("puts the date on the whole rule of its month when the window runs into the next month", () => {
    const care = { ...input(5, ["2025-11-28"]), ticks: [whole("2026-10-23")] };
    expect(wholeEvents(care)).toEqual([
      ["20291130", "FREQ=YEARLY;BYMONTH=11;BYMONTHDAY=28,29,30;BYDAY=FR", null],
      ["20261204", "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=1,2,3,4;BYDAY=FR", "20261204"],
    ]);
  });

  it("has no EXDATE when no anniversary moved, a ticked whole wash staying in the file", () => {
    const care = { ...input(5, ["2025-12-02"]), ticks: [whole("2026-12-04")] };
    const text = careCalendarIcs(care, OPTS)!;
    expect(text).not.toContain("EXDATE");
    expect(fileDates(text, "2028-01-31").whole).toEqual(["2026-12-04", "2027-12-03"]);
    expect(careRules(care).every((r) => r.exdates.length === 0)).toBe(true);
  });
});

describe("foldIcsLine", () => {
  it("folds at 75 octets, counting multi-byte characters whole", () => {
    const line = `DESCRIPTION:${"é".repeat(60)}${"a".repeat(50)}`;
    const folded = foldIcsLine(line);
    const lines = folded.split("\r\n");
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(Buffer.byteLength(l, "utf8")).toBeLessThanOrEqual(75);
    expect(lines.slice(1).every((l) => l.startsWith(" "))).toBe(true);
    expect(lines.map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(line);
    expect(foldIcsLine("SUMMARY:short")).toBe("SUMMARY:short");
  });
});
