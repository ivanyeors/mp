export const WASH_TASKS = ["sheets", "case", "whole"] as const;
export type WashTask = (typeof WASH_TASKS)[number];

export type SgDay = string;
export type SgMonth = string;

export type WashDay = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const DEFAULT_WASH_DAY: WashDay = 5;

export const WHOLE_WASH_OPEN_DAYS = 35;

export const WHOLE_WASH_MIN_GAP_DAYS = 300;

export type WashState = "ahead" | "open" | "done" | "moved_on";

export type CareTick = { task: WashTask; dueOn: SgDay; pillows: number; points: number };

export type CareAmounts = Record<WashTask, number>;

export const NO_CARE_POINTS: CareAmounts = { sheets: 0, case: 0, whole: 0 };

export type CareInput = {
  washDay: WashDay;
  washDaySetOn: SgDay | null;
  pillows: readonly { arrivedOn: SgDay }[];
  ticks: readonly CareTick[];
  amounts: CareAmounts;
};

export type Wash = {
  task: WashTask;
  dueOn: SgDay;
  pillows: number;
  state: WashState;
  points: number;
  lastOpenOn: SgDay;
};

export type MonthProgress = {
  month: SgMonth;
  washes: number;
  done: number;
  open: number;
  ahead: number;
  movedOn: number;
};

const DAY_MS = 86_400_000;
const TASK_ORDER: Record<WashTask, number> = { sheets: 0, case: 1, whole: 2 };

const dayMs = (d: SgDay) => Date.parse(`${d}T00:00:00Z`);
const fromMs = (ms: number): SgDay => new Date(ms).toISOString().slice(0, 10);

export function addDays(d: SgDay, n: number): SgDay {
  return fromMs(dayMs(d) + n * DAY_MS);
}

export function isoWeekday(d: SgDay): WashDay {
  return (((new Date(dayMs(d)).getUTCDay() + 6) % 7) + 1) as WashDay;
}

export function isWashDay(n: unknown): n is WashDay {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 7;
}

const onOrAfter = (d: SgDay, washDay: WashDay): SgDay => addDays(d, (washDay - isoWeekday(d) + 7) % 7);

const monthStart = (d: SgDay): SgDay => `${d.slice(0, 7)}-01`;

function nextMonthStart(d: SgDay): SgDay {
  const t = new Date(dayMs(monthStart(d)));
  return fromMs(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1));
}

const thirdWashDay = (anyDayOfMonth: SgDay, washDay: WashDay): SgDay => addDays(onOrAfter(monthStart(anyDayOfMonth), washDay), 14);

function anniversary(d: SgDay, years: number): SgDay {
  const t = new Date(dayMs(d));
  return fromMs(Date.UTC(t.getUTCFullYear() + years, t.getUTCMonth(), t.getUTCDate()));
}

export function firstDueOn(arrivedOn: SgDay, washDay: WashDay): SgDay {
  return onOrAfter(addDays(arrivedOn, 1), washDay);
}

function earliestArrival(input: Pick<CareInput, "pillows">): SgDay | null {
  return input.pillows.reduce<SgDay | null>((min, p) => (min === null || p.arrivedOn < min ? p.arrivedOn : min), null);
}

function slotOnOrAfter(input: CareInput, task: WashTask, d: SgDay): SgDay | null {
  if (task === "sheets") return onOrAfter(d, input.washDay);
  if (task === "case") {
    const here = thirdWashDay(d, input.washDay);
    return here >= d ? here : thirdWashDay(nextMonthStart(d), input.washDay);
  }
  const first = earliestArrival(input);
  if (first === null) return null;
  for (let years = 1; ; years++) {
    const slot = onOrAfter(anniversary(first, years), input.washDay);
    if (slot >= d) return slot;
  }
}

function slotsBetween(input: CareInput, task: WashTask, from: SgDay, to: SgDay): SgDay[] {
  const out: SgDay[] = [];
  for (let d = slotOnOrAfter(input, task, from); d !== null && d <= to; d = slotOnOrAfter(input, task, addDays(d, 1))) out.push(d);
  return out;
}

function lastOpenOn(input: CareInput, task: WashTask, dueOn: SgDay): SgDay {
  if (task === "whole") return addDays(dueOn, WHOLE_WASH_OPEN_DAYS - 1);
  return addDays(slotOnOrAfter(input, task, addDays(dueOn, 1))!, -1);
}

const tickedTooClose = (task: WashTask, ticked: SgDay, dueOn: SgDay) =>
  Math.abs(dayMs(ticked) - dayMs(dueOn)) < (task === "whole" ? WHOLE_WASH_MIN_GAP_DAYS : 7) * DAY_MS;

function pillowsDue(input: CareInput, d: SgDay): number {
  return input.pillows.filter((p) => firstDueOn(p.arrivedOn, input.washDay) <= d).length;
}

export function washDates(input: CareInput, today: SgDay, from: SgDay, to: SgDay): Wash[] {
  const out: Wash[] = [];
  for (const task of WASH_TASKS) {
    const ticks = input.ticks.filter((t) => t.task === task);
    for (const dueOn of slotsBetween(input, task, from, to)) {
      if (ticks.some((t) => tickedTooClose(task, t.dueOn, dueOn))) continue;
      const pillows = pillowsDue(input, dueOn);
      if (pillows === 0) continue;
      const last = lastOpenOn(input, task, dueOn);
      const beforeDayChanged = input.washDaySetOn !== null && dueOn < input.washDaySetOn;
      const state: WashState = dueOn > today ? "ahead" : today <= last && !beforeDayChanged ? "open" : "moved_on";
      out.push({ task, dueOn, pillows, state, points: state === "moved_on" ? 0 : input.amounts[task] * pillows, lastOpenOn: last });
    }
    for (const t of ticks) {
      if (t.dueOn < from || t.dueOn > to) continue;
      out.push({ task, dueOn: t.dueOn, pillows: t.pillows, state: "done", points: t.points, lastOpenOn: lastOpenOn(input, task, t.dueOn) });
    }
  }
  return out.sort((a, b) => (a.dueOn === b.dueOn ? TASK_ORDER[a.task] - TASK_ORDER[b.task] : a.dueOn < b.dueOn ? -1 : 1));
}

export function findWash(input: CareInput, today: SgDay, task: WashTask, dueOn: SgDay): Wash | null {
  return washDates(input, today, dueOn, dueOn).find((w) => w.task === task) ?? null;
}

export function openWashes(input: CareInput, today: SgDay): Wash[] {
  return washDates(input, today, addDays(today, -(WHOLE_WASH_OPEN_DAYS + 7)), today).filter((w) => w.state === "open");
}

export type ClosingWash = Pick<Wash, "task" | "dueOn" | "points"> & { state: "open" | "ahead" };

export const washKey = (w: Pick<Wash, "task" | "dueOn">): string => `${w.task}:${w.dueOn}`;

function roundOf(task: WashTask, dueOn: SgDay): [SgDay, SgDay] {
  if (task === "sheets") {
    const monday = addDays(dueOn, 1 - isoWeekday(dueOn));
    return [monday, addDays(monday, 6)];
  }
  if (task === "case") return [monthStart(dueOn), addDays(nextMonthStart(dueOn), -1)];
  return [addDays(dueOn, -6), addDays(dueOn, 6)];
}

export function washesClosedBy(input: CareInput, today: SgDay, day: WashDay): ClosingWash[] {
  if (day === input.washDay) return [];
  const changed: CareInput = { ...input, washDay: day, washDaySetOn: today };
  return washDates(input, today, addDays(today, -(WHOLE_WASH_OPEN_DAYS + 7)), addDays(today, 31)).flatMap((w): ClosingWash[] => {
    if (w.state !== "open" && w.state !== "ahead") return [];
    const [from, to] = roundOf(w.task, w.dueOn);
    const kept = washDates(changed, today, from, to).some((n) => n.task === w.task && (n.state === "open" || n.state === "ahead"));
    return kept ? [] : [{ task: w.task, dueOn: w.dueOn, points: w.points, state: w.state }];
  });
}

export function upcomingWash(input: CareInput, today: SgDay, task: WashTask): Wash | null {
  return washDates(input, today, addDays(today, 1), addDays(today, 2 * 366)).find((w) => w.task === task) ?? null;
}

export function monthOf(d: SgDay): SgMonth {
  return d.slice(0, 7);
}

export function monthProgress(input: CareInput, today: SgDay, month: SgMonth): MonthProgress {
  const first = `${month}-01`;
  const washes = washDates(input, today, first, addDays(nextMonthStart(first), -1));
  const count = (s: WashState) => washes.filter((w) => w.state === s).length;
  return {
    month,
    washes: washes.length - count("moved_on"),
    done: count("done"),
    open: count("open"),
    ahead: count("ahead"),
    movedOn: count("moved_on"),
  };
}

export function monthComplete(input: CareInput, today: SgDay, month: SgMonth): boolean {
  const p = monthProgress(input, today, month);
  return p.done > 0 && p.open === 0 && p.ahead === 0;
}
