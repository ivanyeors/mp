import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarPlus, Check, ChevronRight, CornerDownRight, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  WEEKDAYS,
  careMonth,
  careNext,
  careStrip,
  careView,
  coversLine,
  washDayCloses,
  type CareHome,
  type CellLook,
  type StripCell,
} from "@/lib/account-home/care";
import { dayLabel } from "@/lib/account-home/dates";
import { bolstersOnly, possessiveOf, showingValues } from "@/lib/account-home/showing";
import type { HomePerson, HomePillows } from "@/lib/account-home/tiles";
import type { CareAmounts, SgDay, WashDay, WashTask } from "@/lib/care/schedule";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";
import { ShownFor } from "./showing";
import { Tile } from "./tile";
import { WashDaySetting } from "./wash-day";

export const CARE_ICS_PATH = "/api/account/care/ics";

const TASK_NAME: Record<WashTask, string> = { sheets: "Cover sheets", case: "Pillow cases", whole: "Whole pillow" };
const TASK_SHORT: Record<WashTask, string> = { sheets: "Sheets", case: "Case", whole: "Whole" };
const TASK_SR: Record<WashTask, string> = { sheets: "cover sheets", case: "pillow cases", whole: "whole pillow" };

const LOOK_SR: Record<CellLook, string> = {
  done: "done",
  due: "due",
  next: "next",
  up: "coming up",
  moved: "moved on to the next date",
};

const LEGEND: { look: CellLook; label: string }[] = [
  { look: "done", label: "Done" },
  { look: "due", label: "Due" },
  { look: "next", label: "Next" },
  { look: "up", label: "Coming up" },
  { look: "moved", label: "Moved on" },
];

const MARK: Record<CellLook, string> = {
  done: "bg-foreground text-background",
  due: "badge-brand ring-4 ring-[color-mix(in_srgb,var(--brand-ink)_22%,transparent)]",
  next: "shadow-[inset_0_0_0_2px_var(--brand-ink)] text-brand-ink",
  up: "shadow-[inset_0_0_0_2px_color-mix(in_srgb,currentColor_25%,transparent)]",
  moved: "border-2 border-dashed border-foreground/40 text-muted-foreground",
};

const NOW_COLUMN = "bg-[color-mix(in_srgb,var(--brand-ink)_7%,transparent)]";

const plural = (day: WashDay) => `${WEEKDAYS[day].long}s`;

function each(points: number, tail = ""): string | null {
  return points > 0 ? `+${points} each${tail}` : null;
}

const joined = (parts: (string | null)[]) => parts.filter(Boolean).join(" · ");

function rowNote(task: WashTask, day: WashDay, amounts: CareAmounts): string {
  if (task === "sheets") return joined([`Weekly, ${plural(day)}`, each(amounts.sheets, " pillow")]);
  if (task === "case") return joined([`Monthly, third ${WEEKDAYS[day].long}`, each(amounts.case)]);
  return joined(["Yearly, together", each(amounts.whole)]);
}

function phoneNote(task: WashTask, day: WashDay, amounts: CareAmounts): string {
  if (task === "sheets") return joined([plural(day), each(amounts.sheets)]);
  if (task === "case") return joined([`Third ${WEEKDAYS[day].long}`, each(amounts.case)]);
  return joined(["Yearly", each(amounts.whole)]);
}

const withYear = (d: SgDay) => `${dayLabel(d)} ${d.slice(0, 4)}`;

const monthName = (d: SgDay, month: "short" | "long") =>
  new Intl.DateTimeFormat("en-SG", { month, timeZone: "UTC", ...(month === "long" ? { year: "numeric" } : {}) }).format(
    new Date(`${d.slice(0, 7)}-01T00:00:00Z`),
  );

function Mark({ look, className, children }: { look: CellLook; className?: string; children?: ReactNode }) {
  return (
    <span aria-hidden="true" className={cn("relative inline-grid place-items-center rounded-full align-middle", MARK[look], className)}>
      {children ?? (
        <>
          {look === "done" ? <Check className="size-3.5" strokeWidth={3} /> : null}
          {look === "due" ? <span className="size-2 rounded-full bg-white" /> : null}
          {look === "moved" ? <CornerDownRight className="size-3" /> : null}
        </>
      )}
    </span>
  );
}

function stripCellSr(cell: StripCell, task: WashTask, today: SgDay): string {
  const when = dayLabel(cell.dueOn);
  if (cell.look === "done") {
    const pillows = cell.pillows === 1 ? "1 pillow" : `${cell.pillows} pillows`;
    return `${when}, ${TASK_SR[task]} done for ${pillows}${cell.points > 0 ? `, ${cell.points} points` : ""}`;
  }
  if (cell.look === "due" && cell.dueOn === today) return `${when}, ${TASK_SR[task]} due today`;
  return `${when}, ${TASK_SR[task]} ${LOOK_SR[cell.look]}`;
}

function StripMark({ cell, task, today }: { cell: StripCell; task: WashTask; today: SgDay }) {
  const day = Number(cell.dueOn.slice(8));
  return (
    <>
      <Mark look={cell.look} className="size-7" />
      <span aria-hidden="true" className={cn("mt-1 block text-xs tabular-nums text-muted-foreground", cell.look === "due" && "font-bold text-brand-ink")}>
        {task === "sheets" ? day : dayLabel(cell.dueOn).split(" ").slice(0, 2).join(" ")}
      </span>
      {cell.look === "done" && cell.points > 0 ? (
        <span aria-hidden="true" className="block text-[0.7rem] font-semibold tabular-nums text-brand-ink">{`+${cell.points}`}</span>
      ) : null}
      <span className="sr-only">{stripCellSr(cell, task, today)}</span>
    </>
  );
}

function CareStripTable({ care }: { care: CareHome }) {
  const strip = careStrip(care, care.today);
  const nowAt = strip.weeks.findIndex((w) => w.now);
  const months = strip.weeks.reduce<{ label: string; span: number }[]>((groups, w) => {
    const label = monthName(w.monday, "short");
    const last = groups[groups.length - 1];
    if (last?.label === label) last.span += 1;
    else groups.push({ label, span: 1 });
    return groups;
  }, []);
  const wholeNext = careNext(care, care.today).find((n) => n.task === "whole" && !n.open)?.dueOn ?? null;

  return (
    <table data-care="strip" className="mt-5 w-full table-fixed border-separate border-spacing-0">
      <caption className="sr-only">{`Care calendar, every pillow washed on ${plural(care.washDay)}, 12 weeks from ${dayLabel(strip.weeks[0]!.monday)}.`}</caption>
      <colgroup>
        <col className="w-52" />
        {strip.weeks.map((w) => (
          <col key={w.monday} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <td />
          {months.map((m, i) => (
            <th
              key={`${m.label}-${i}`}
              scope="colgroup"
              colSpan={m.span}
              className="border-l px-2 pb-1 text-left text-[0.7rem] font-semibold uppercase tracking-widest text-muted-foreground"
            >
              {m.label}
            </th>
          ))}
        </tr>
        <tr>
          <th scope="col">
            <span className="sr-only">Wash</span>
          </th>
          {strip.weeks.map((w) => (
            <th
              key={w.monday}
              scope="col"
              className={cn(
                "pb-2.5 pt-1 text-xs font-medium tabular-nums text-muted-foreground",
                w.now && cn(NOW_COLUMN, "rounded-t-lg font-bold text-brand-ink"),
              )}
            >
              {w.now ? "This week" : <span>{Number(w.monday.slice(8))}</span>}
              {w.now ? null : <span className="sr-only">{` ${monthName(w.monday, "short")}, week`}</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {strip.rows.map((row, r) => {
          const last = r === strip.rows.length - 1;
          const future = row.cells.slice(nowAt + 1);
          const merge = row.task === "whole" && wholeNext !== null && future.every((c) => c === null);
          const cells = merge ? row.cells.slice(0, nowAt + 1) : row.cells;
          return (
            <tr key={row.task} data-task={row.task}>
              <th scope="row" className="border-t py-3 pr-2 text-left text-sm font-semibold">
                {TASK_NAME[row.task]}
                <small className="block text-xs font-medium text-muted-foreground">{rowNote(row.task, care.washDay, care.amounts)}</small>
              </th>
              {cells.map((cell, i) => (
                <td
                  key={strip.weeks[i]!.monday}
                  data-week={strip.weeks[i]!.monday}
                  data-look={cell?.look}
                  className={cn("h-[4.5rem] border-t text-center align-middle", i === nowAt && NOW_COLUMN, i === nowAt && last && "rounded-b-lg")}
                >
                  {cell ? <StripMark cell={cell} task={row.task} today={care.today} /> : null}
                </td>
              ))}
              {merge ? (
                <td colSpan={future.length} className="border-t pl-3 align-middle">
                  <div className="flex items-center gap-3 text-sm">
                    <span aria-hidden="true" className="h-0 flex-1 border-t-2 border-dashed border-border" />
                    <span className="whitespace-nowrap text-muted-foreground">
                      Next: <b className="font-semibold text-foreground">{withYear(wholeNext)}</b>
                    </span>
                  </div>
                </td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function monthCaption(look: CellLook, points: number, tasks: WashTask[], today: boolean): { text: string; className?: string } {
  if (look === "done") return points > 0 ? { text: `+${points}`, className: "font-semibold text-brand-ink" } : { text: "Done" };
  if (look === "due") return { text: today ? "Today" : "Due", className: "font-bold text-brand-ink" };
  if (look === "moved") return { text: "Moved" };
  const task = tasks.includes("whole") ? "whole" : tasks.includes("case") ? "case" : "sheets";
  return { text: TASK_SHORT[task] };
}

function monthCellSr(day: SgDay, look: CellLook, tasks: WashTask[], today: boolean): string {
  const what = tasks.length ? tasks.map((t) => TASK_SR[t]).join(" and ") : "wash";
  return `${dayLabel(day)}, ${what} ${look === "due" && today ? "due today" : LOOK_SR[look]}`;
}

function CareMonthGrid({ care }: { care: CareHome }) {
  const grid = careMonth(care, care.today);
  const label = monthName(`${grid.month}-01`, "long");
  return (
    <div data-care="month" className="mt-4">
      <p className="text-base font-semibold">{label}</p>
      <table className="mt-1 w-full table-fixed border-collapse">
        <caption className="sr-only">{`Care calendar for ${label}`}</caption>
        <thead>
          <tr>
            {([1, 2, 3, 4, 5, 6, 7] as WashDay[]).map((d) => (
              <th key={d} scope="col" abbr={WEEKDAYS[d].long} className="py-1.5 text-xs font-semibold text-muted-foreground">
                {WEEKDAYS[d].short.slice(0, 1)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.weeks.map((week) => {
            const thisWeek = week.some((c) => c.day === care.today);
            return (
              <tr key={week[0]!.day} className={cn(thisWeek && "[&>td:first-child]:rounded-l-lg [&>td:last-child]:rounded-r-lg")}>
                {week.map((c) => {
                  const isToday = c.day === care.today;
                  const caption = c.wash ? monthCaption(c.wash.look, c.wash.points, c.wash.tasks, isToday) : null;
                  return (
                    <td
                      key={c.day}
                      data-day={c.day}
                      data-look={c.wash?.look}
                      aria-current={isToday ? "date" : undefined}
                      className={cn("h-16 px-0 py-1 text-center align-top", thisWeek && NOW_COLUMN)}
                    >
                      {c.wash ? (
                        <Mark look={c.wash.look} className="size-9 text-sm font-semibold tabular-nums">
                          {Number(c.day.slice(8))}
                        </Mark>
                      ) : (
                        <span className={cn("inline-grid size-9 place-items-center text-sm tabular-nums", !c.inMonth && "text-muted-foreground")}>
                          {Number(c.day.slice(8))}
                        </span>
                      )}
                      {caption ? (
                        <span aria-hidden="true" className={cn("mt-0.5 block text-[0.7rem] leading-tight text-muted-foreground", caption.className)}>
                          {caption.text}
                        </span>
                      ) : null}
                      {c.wash ? <span className="sr-only">{monthCellSr(c.day, c.wash.look, c.wash.tasks, isToday)}</span> : null}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Legend({ pointsShown }: { pointsShown: boolean }) {
  return (
    <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
      {LEGEND.map((l) => (
        <li key={l.look} className="inline-flex items-center gap-2">
          <Mark look={l.look} className="size-[1.125rem] [&_svg]:size-2.5" />
          {l.label}
        </li>
      ))}
      {pointsShown ? <li className="text-xs">Blue figures are points a tick earned.</li> : null}
    </ul>
  );
}

function intro(care: CareHome): string {
  const earns = care.amounts.sheets > 0 || care.amounts.case > 0 || care.amounts.whole > 0;
  return [
    `One wash day for every pillow: ${plural(care.washDay)}.`,
    earns ? "Tick a wash when it's done and its points land at once, for each pillow." : "Tick a wash when it's done.",
    "One that isn't ticked moves on to the next date, nothing to catch up on.",
  ].join(" ");
}

function Heading({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-ink">Care</p>
        <h2 id="care-calendar-title" className="mt-1 text-xl font-semibold tracking-tight lg:text-2xl">
          Care calendar
        </h2>
        {children}
      </div>
      {actions}
    </div>
  );
}

function CareCalendar({ care, covers, guide }: { care: CareHome; covers: string | null; guide: string }) {
  const washDayLabel = `Wash day: ${WEEKDAYS[care.washDay].long}`;
  const next = careNext(care, care.today);
  const pointsShown = care.ticks.some((t) => t.points > 0);
  return (
    <Tile name="care-calendar" aria-labelledby="care-calendar-title">
      <Heading
        actions={
          <div className="flex shrink-0 items-center gap-2 max-lg:hidden">
            <Button asChild variant="outline" size="sm">
              <a href="#wash-day">{washDayLabel}</a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={CARE_ICS_PATH} download="mpillow-wash-days.ics">
                <CalendarPlus aria-hidden="true" />
                Add to calendar
              </a>
            </Button>
          </div>
        }
      >
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">{intro(care)}</p>
      </Heading>
      {covers ? (
        <p data-care="covers" className="mt-3 flex items-start gap-2 text-sm">
          <Users className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {covers}
        </p>
      ) : null}
      <div className="max-lg:hidden">
        <CareStripTable care={care} />
      </div>
      <div className="lg:hidden">
        <CareMonthGrid care={care} />
      </div>
      <div className="mt-4 flex flex-col gap-3 border-t pt-4 lg:flex-row lg:items-center lg:justify-between">
        <Legend pointsShown={pointsShown} />
        <Link href={guide} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-ink max-lg:hidden md:min-h-8">
          Our care guide
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <ul className="mt-3 border-t lg:hidden">
        {next.map((n) => (
          <li key={n.task} data-task={n.task} className="flex flex-wrap items-center gap-x-2 border-b py-2.5 text-sm">
            <b className="font-semibold">{TASK_NAME[n.task]}</b>
            <small className="text-[0.8rem] text-muted-foreground">{phoneNote(n.task, care.washDay, care.amounts)}</small>
            <span className={cn("ml-auto text-right text-muted-foreground", n.open && "font-semibold text-brand-ink")}>
              {n.open ? (n.dueOn === care.today ? "Today" : "Due now") : n.task === "whole" ? withYear(n.dueOn) : dayLabel(n.dueOn)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-col gap-3 lg:hidden">
        <Button asChild variant="outline" className="w-full">
          <a href="#wash-day">{washDayLabel}</a>
        </Button>
        <Button asChild variant="outline" className="w-full">
          <a href={CARE_ICS_PATH} download="mpillow-wash-days.ics">
            <CalendarPlus aria-hidden="true" />
            Add care dates to my calendar
          </a>
        </Button>
      </div>
    </Tile>
  );
}

function CareCalendarEmpty({ view, washDay, bolsters }: { view: "coming" | "bolsters"; washDay: WashDay; bolsters: string | null }) {
  return (
    <Tile name="care-calendar" data-care="empty" aria-labelledby="care-calendar-title">
      <Heading>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          {view === "coming"
            ? `Wash dates start on the first ${WEEKDAYS[washDay].long} after a pillow arrives, and show here.`
            : "Nothing to wash on a schedule yet. When a pillow arrives, its wash dates show here."}
          {bolsters ? ` ${bolsters}` : null}
        </p>
      </Heading>
    </Tile>
  );
}

function NothingOnCalendar({ person }: { person: HomePerson }) {
  const titleId = `care-calendar-title-${person.key}`;
  return (
    <Tile name="care-calendar" data-care="nothing-on" aria-labelledby={titleId}>
      <p className="text-xs font-semibold uppercase tracking-wider text-brand-ink">Care</p>
      <h2 id={titleId} className="mt-1 text-xl font-semibold tracking-tight lg:text-2xl">
        {`Nothing on ${possessiveOf(person)} calendar`}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">An Mbolster has no wash dates. Choose Everyone to see the wash days.</p>
    </Tile>
  );
}

function calendarTile(care: CareHome, pillows: HomePillows | null, locale: Locale): ReactNode {
  const view = careView(care, pillows);
  if (!view) return null;
  if (view !== "calendar") {
    const bolsters = pillows ? coversLine(pillows.people, []) : null;
    return <CareCalendarEmpty view={view} washDay={care.washDay} bolsters={bolsters} />;
  }
  const covers = coversLine(pillows?.people ?? [], care.pillows);
  return <CareCalendar care={care} covers={covers} guide={withLocale("/mp-care", locale)} />;
}

export function careCalendarSlot(care: CareHome | null, pillows: HomePillows | null, locale: Locale): ReactNode {
  if (!care) return null;
  const tile = calendarTile(care, pillows, locale);
  const people = pillows?.people ?? [];
  const quiet = people.length > 1 ? people.filter(bolstersOnly) : [];
  if (!tile || !quiet.length) return tile;
  const keys = new Set(quiet.map((p) => p.key));
  return (
    <>
      <ShownFor showing={showingValues(people).filter((s) => s === null || !keys.has(s))}>{tile}</ShownFor>
      {quiet.map((p) => (
        <ShownFor key={p.key} showing={[p.key]}>
          <NothingOnCalendar person={p} />
        </ShownFor>
      ))}
    </>
  );
}

export function washDaySlot(care: CareHome | null, pillows: HomePillows | null): ReactNode {
  if (!care) return null;
  const view = careView(care, pillows);
  return view === "calendar" || view === "coming" ? <WashDaySetting day={care.washDay} closes={washDayCloses(care)} /> : null;
}
