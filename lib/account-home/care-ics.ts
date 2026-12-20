import { escapeIcsText, icsFile, toIcsUtc } from "@/lib/appointments/ics";
import { addDays, firstDueOn, washDates, type CareInput, type SgDay, type WashDay, type WashTask } from "@/lib/care/schedule";

const BYDAY: Record<WashDay, string> = { 1: "MO", 2: "TU", 3: "WE", 4: "TH", 5: "FR", 6: "SA", 7: "SU" };

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const SUMMARY: Record<WashTask, string> = {
  sheets: "Mpillow: wash the cover sheets",
  case: "Mpillow: wash the pillow cases",
  whole: "Mpillow: wash the whole pillow",
};

const WHEN: Record<WashTask, string> = {
  sheets: "Every pillow on your account, each week on your wash day.",
  case: "Every pillow on your account, on the third wash day of each month.",
  whole: "Every pillow on your account, once a year, together.",
};

const WEEKDAY_CYCLE_YEARS = 28;

export type CareRule = { id: string; task: WashTask; start: SgDay; rrule: string; exdates: SgDay[] };

const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i).join(",");

function wholeRules(input: CareInput, starts: readonly SgDay[], hidden: readonly SgDay[], byday: string): CareRule[] {
  const earliest = input.pillows.map((p) => p.arrivedOn).sort()[0]!;
  const [, month, day] = earliest.split("-").map(Number) as [number, number, number];
  const monthDays = DAYS_IN_MONTH[month - 1]!;
  const lastDay = day + 6;
  // ponytail: a window from late February into March uses a 28-day February, so in a leap year
  // whose 29 February falls a week before the wash day the file holds one extra whole wash in
  // March. Exact would need BYYEARDAY, which calendar apps read unevenly.
  const parts =
    lastDay <= monthDays
      ? [{ month, monthDays: days(day, lastDay) }]
      : [
          { month, monthDays: days(day, month === 2 ? 29 : monthDays) },
          { month: (month % 12) + 1, monthDays: days(1, lastDay - monthDays) },
        ];
  return parts.flatMap((part, i) => {
    const start = starts.find((s) => Number(s.slice(5, 7)) === part.month);
    if (!start) return [];
    return [
      {
        id: parts.length > 1 ? `whole-${i + 1}` : "whole",
        task: "whole" as const,
        start,
        rrule: `FREQ=YEARLY;BYMONTH=${part.month};BYMONTHDAY=${part.monthDays};BYDAY=${byday}`,
        exdates: hidden.filter((d) => Number(d.slice(5, 7)) === part.month),
      },
    ];
  });
}

export function careRules(input: CareInput): CareRule[] {
  if (!input.pillows.length) return [];
  const byday = BYDAY[input.washDay];
  const firstSheets = input.pillows.map((p) => firstDueOn(p.arrivedOn, input.washDay)).sort()[0]!;
  const until = addDays(firstSheets, (WEEKDAY_CYCLE_YEARS + 1) * 366);
  const slots = washDates({ ...input, ticks: [] }, firstSheets, firstSheets, until);
  const firstCase = slots.find((w) => w.task === "case")?.dueOn;
  const wholeSlots = slots.filter((w) => w.task === "whole").map((w) => w.dueOn);
  const wholeShown = new Set(
    washDates(input, firstSheets, firstSheets, until)
      .filter((w) => w.task === "whole")
      .map((w) => w.dueOn),
  );
  return [
    { id: "sheets", task: "sheets", start: firstSheets, rrule: `FREQ=WEEKLY;BYDAY=${byday}`, exdates: [] },
    ...(firstCase ? [{ id: "case", task: "case" as const, start: firstCase, rrule: `FREQ=MONTHLY;BYDAY=3${byday}`, exdates: [] }] : []),
    ...wholeRules(
      input,
      wholeSlots,
      wholeSlots.filter((d) => !wholeShown.has(d)),
      byday,
    ),
  ];
}

const icsDate = (d: SgDay) => d.replaceAll("-", "");

export function careCalendarIcs(input: CareInput, opts: { customerId: string; accountUrl: string; now: Date }): string | null {
  const rules = careRules(input);
  if (!rules.length) return null;
  const stamp = toIcsUtc(opts.now.toISOString());
  const events = rules.flatMap((r) => [
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(`care-${r.id}-${opts.customerId}@mpillow.com`)}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${icsDate(r.start)}`,
    `DTEND;VALUE=DATE:${icsDate(addDays(r.start, 1))}`,
    `RRULE:${r.rrule}`,
    ...(r.exdates.length ? [`EXDATE;VALUE=DATE:${r.exdates.map(icsDate).join(",")}`] : []),
    `SUMMARY:${escapeIcsText(SUMMARY[r.task])}`,
    `DESCRIPTION:${escapeIcsText(`${WHEN[r.task]} Tick it on your account page when it's done: ${opts.accountUrl}`)}`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ]);
  return icsFile([
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mpillow//Care calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Mpillow wash days",
    ...events,
    "END:VCALENDAR",
  ]);
}
