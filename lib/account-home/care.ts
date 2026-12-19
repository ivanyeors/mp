import {
  WASH_TASKS,
  addDays,
  isoWeekday,
  openWashes,
  upcomingWash,
  washDates,
  washesClosedBy,
  type CareInput,
  type ClosingWash,
  type SgDay,
  type SgMonth,
  type Wash,
  type WashDay,
  type WashTask,
} from "@/lib/care/schedule";
import type { HomePerson } from "./tiles";

export type CarePillow = { arrivedOn: SgDay; person: { sleeperId: string | null } | null };

export type CareHome = Omit<CareInput, "pillows"> & { pillows: readonly CarePillow[]; today: SgDay };

export const WEEKDAYS: Record<WashDay, { short: string; long: string }> = {
  1: { short: "Mon", long: "Monday" },
  2: { short: "Tue", long: "Tuesday" },
  3: { short: "Wed", long: "Wednesday" },
  4: { short: "Thu", long: "Thursday" },
  5: { short: "Fri", long: "Friday" },
  6: { short: "Sat", long: "Saturday" },
  7: { short: "Sun", long: "Sunday" },
};

export const WASH_DAYS = Object.keys(WEEKDAYS).map(Number) as WashDay[];

export type CellLook = "done" | "due" | "next" | "up" | "moved";

export type StripCell = { dueOn: SgDay; look: CellLook; points: number; pillows: number };

export type StripWeek = { monday: SgDay; now: boolean };

export type CareStrip = { weeks: StripWeek[]; rows: { task: WashTask; cells: (StripCell | null)[] }[] };

export const STRIP_WEEKS_BACK = 6;
export const STRIP_WEEKS_AHEAD = 5;

const mondayOf = (d: SgDay): SgDay => addDays(d, 1 - isoWeekday(d));

function firstOfNextMonth(d: SgDay): SgDay {
  const [y, m] = d.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 10);
}

const firstAhead = (washes: readonly Wash[]): SgDay | null => washes.find((w) => w.state === "ahead")?.dueOn ?? null;

function lookOf(state: Wash["state"], dueOn: SgDay, next: SgDay | null): CellLook {
  if (state === "done") return "done";
  if (state === "open") return "due";
  if (state === "moved_on") return "moved";
  return dueOn === next ? "next" : "up";
}

export function careStrip(input: CareInput, today: SgDay): CareStrip {
  const thisWeek = mondayOf(today);
  const weeks = Array.from({ length: STRIP_WEEKS_BACK + 1 + STRIP_WEEKS_AHEAD }, (_, i) => ({
    monday: addDays(thisWeek, (i - STRIP_WEEKS_BACK) * 7),
    now: i === STRIP_WEEKS_BACK,
  }));
  const washes = washDates(input, today, weeks[0]!.monday, addDays(weeks[weeks.length - 1]!.monday, 6));
  const next = firstAhead(washes);
  return {
    weeks,
    rows: WASH_TASKS.map((task) => ({
      task,
      cells: weeks.map(({ monday }) => {
        const w = washes.find((x) => x.task === task && x.dueOn >= monday && x.dueOn <= addDays(monday, 6));
        return w ? { dueOn: w.dueOn, look: lookOf(w.state, w.dueOn, next), points: w.state === "done" ? w.points : 0, pillows: w.pillows } : null;
      }),
    })),
  };
}

export type MonthCell = {
  day: SgDay;
  inMonth: boolean;
  wash: { look: CellLook; points: number; tasks: WashTask[] } | null;
};

export type CareMonth = { month: SgMonth; weeks: MonthCell[][] };

function dayLook(washes: readonly Wash[], day: SgDay, next: SgDay | null): CellLook {
  if (washes.some((w) => w.state === "open")) return "due";
  if (washes.some((w) => w.state === "done")) return "done";
  if (washes.some((w) => w.state === "ahead")) return day === next ? "next" : "up";
  return "moved";
}

export function careMonth(input: CareInput, today: SgDay): CareMonth {
  const month = today.slice(0, 7);
  const start = mondayOf(`${month}-01`);
  const last = addDays(firstOfNextMonth(today), -1);
  const end = addDays(mondayOf(last), 6);
  const washes = washDates(input, today, start, end);
  const next = firstAhead(washes);
  const cells: MonthCell[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const on = washes.filter((w) => w.dueOn === day);
    const look = on.length ? dayLook(on, day, next) : null;
    cells.push({
      day,
      inMonth: day.startsWith(month),
      wash: look
        ? {
            look,
            points: on.reduce((n, w) => n + (w.state === "done" ? w.points : 0), 0),
            tasks: on.filter((w) => (look === "done" ? w.state === "done" : w.state !== "done" && w.state !== "moved_on")).map((w) => w.task),
          }
        : null,
    });
  }
  return { month, weeks: Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7)) };
}

export type NextWash = { task: WashTask; dueOn: SgDay; open: boolean };

export function careNext(input: CareInput, today: SgDay): NextWash[] {
  const open = openWashes(input, today);
  return WASH_TASKS.flatMap((task): NextWash[] => {
    const due = open.find((w) => w.task === task);
    if (due) return [{ task, dueOn: due.dueOn, open: true }];
    const ahead = upcomingWash(input, today, task);
    return ahead ? [{ task, dueOn: ahead.dueOn, open: false }] : [];
  });
}

function listed(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });

const CLOSING_NAME: Record<WashTask, (dueOn: SgDay) => string> = {
  sheets: () => "this week's cover sheets",
  case: (dueOn) => `${MONTH.format(new Date(`${dueOn}T00:00:00Z`))}'s pillow cases`,
  whole: () => "this year's whole pillow wash",
};

export type WashDayCloses = Partial<Record<WashDay, ClosingWash[]>>;

export function washDayCloses(care: CareHome): WashDayCloses {
  return Object.fromEntries(
    WASH_DAYS.flatMap((d) => {
      const closes = washesClosedBy(care, care.today, d);
      return closes.length ? [[d, closes]] : [];
    }),
  );
}

export function closingNote(day: WashDay, closes: readonly ClosingWash[]): string {
  const named = [...closes]
    .sort((a, b) => WASH_TASKS.indexOf(a.task) - WASH_TASKS.indexOf(b.task))
    .map((w) => `${CLOSING_NAME[w.task](w.dueOn)}${w.points > 0 ? ` (+${w.points.toLocaleString("en-SG")})` : ""}`);
  return `Changing to ${WEEKDAYS[day].long} closes ${listed(named)}.`;
}

type Owner = { name: string | null; at: number; pillows: number };

export function coversLine(people: readonly HomePerson[], pillows: readonly CarePillow[]): string | null {
  const ownerOf = (person: CarePillow["person"]): Omit<Owner, "pillows"> | null => {
    if (!person) return null;
    if (person.sleeperId === null) return { name: null, at: -1 };
    const at = people.findIndex((h) => h.key === person.sleeperId);
    return at < 0 ? null : { name: people[at]!.name, at };
  };
  const owners = new Map<number, Owner>();
  let more = 0;
  for (const p of pillows) {
    const owner = ownerOf(p.person);
    if (!owner) more += 1;
    else owners.set(owner.at, { ...owner, pillows: (owners.get(owner.at)?.pillows ?? 0) + 1 });
  }
  const named = [...owners.values()].sort((a, b) => a.at - b.at);
  const words = named.map((o, i) => {
    const whose = o.name === null ? "your" : `${o.name}'s`;
    return i === 0 ? `${whose} ${o.pillows === 1 ? "pillow" : "pillows"}` : whose;
  });
  const covered = words.length
    ? `Covers ${listed(more > 0 ? [...words, `${more} more`] : words)}.`
    : more > 0
      ? "Covers every pillow on the account."
      : null;

  const holderFirst = [...people].sort((a, b) => Number(a.name !== null) - Number(b.name !== null));
  const withBolsters = holderFirst.filter((p) => p.bolsters.length > 0);
  const bolsterCount = withBolsters.reduce((n, p) => n + p.bolsters.length, 0);
  const bolsterOwners = withBolsters.map((p) => (p.name === null ? "Your" : `${p.name}'s`));
  const bolsters = bolsterCount
    ? `${listed(bolsterOwners)} ${bolsterCount === 1 ? "Mbolster has" : "Mbolsters have"} no wash dates.`
    : null;

  return [covered, bolsters].filter(Boolean).join(" ") || null;
}

export type CareView = "calendar" | "coming" | "bolsters";

export function careView(
  care: Pick<CareHome, "pillows" | "today">,
  pillows: { people: readonly HomePerson[]; unnamed: { pillows: number; bolsters: number } | null } | null,
): CareView | null {
  if (care.pillows.length) return "calendar";
  const people = pillows?.people ?? [];
  const onItsWay = (p: HomePerson) =>
    p.pillow?.view.source === "order" && p.pillow.orderNumber !== null && (!p.pillow.arrivedOn || p.pillow.arrivedOn > care.today);
  const coming = people.some(onItsWay) || (pillows?.unnamed?.pillows ?? 0) > 0;
  if (coming) return "coming";
  return people.some((p) => p.bolsters.length) || (pillows?.unnamed?.bolsters ?? 0) > 0 ? "bolsters" : null;
}
