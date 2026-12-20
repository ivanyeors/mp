"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Coins,
  Gift,
  Moon,
  Package,
  ShieldCheck,
  Sparkles,
  Star,
  WashingMachine,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { calendarParts, shortDate } from "@/lib/account-home/dates";
import type { EarlierSummary, PillowYear, YearFilter, YearIcon, YearPoints, YearRow } from "@/lib/account-home/pillow-year";
import { narrowYear, type NothingOn } from "@/lib/account-home/showing";
import { cn } from "@/lib/utils";
import { MarkDone } from "./mark-done";
import { useShowing } from "./showing";
import { PointsBadge, Tile } from "./tile";

type Filter = "all" | YearFilter;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "care", label: "Care" },
  { id: "sleep", label: "Sleep" },
  { id: "shop", label: "Shop" },
  { id: "visits", label: "Visits" },
];

const ICONS: Record<YearIcon, LucideIcon> = {
  wash: WashingMachine,
  sleep: Moon,
  review: Star,
  visit: CalendarDays,
  order: Package,
  points: Coins,
  month: Sparkles,
  checkup: ShieldCheck,
  gift: Gift,
};

const count = (n: number) => n.toLocaleString("en-SG");

function Points({ points, phone = false }: { points: YearPoints; phone?: boolean }) {
  if (phone && (points.note === "once checked" || points.note === "when you attend")) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <PointsBadge points={points.points} />
        <span className="text-xs text-muted-foreground">{points.note}</span>
      </span>
    );
  }
  if (points.note === "earned") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium tabular-nums text-muted-foreground">
        <Check className="size-3.5" aria-hidden="true" />
        {`+${count(points.points)} earned`}
      </span>
    );
  }
  return <PointsBadge points={points.points} suffix={points.note === "to earn" ? undefined : points.note} />;
}

function Action({ row, primary }: { row: YearRow; primary: boolean }) {
  const action = row.action;
  if (!action) return null;
  if (action.kind === "wash") return <MarkDone task={action.task} dueOn={action.dueOn} what={row.title.toLowerCase()} primary={primary} compact />;
  return (
    <Button asChild size="sm" variant="outline" className="shrink-0">
      <Link href={action.href}>
        <span className="sm:hidden">{action.short}</span>
        <span className="max-sm:hidden">{action.label}</span>
      </Link>
    </Button>
  );
}

function RowCard({ row, primary = false, inToday = false }: { row: YearRow; primary?: boolean; inToday?: boolean }) {
  const Icon = ICONS[row.icon];
  return (
    <div
      data-row={row.key}
      data-filter={row.filter}
      className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-xl border bg-card px-3 py-2.5 sm:px-4", inToday && "bg-background")}
    >
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground", inToday && "max-sm:hidden")}>
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-snug">{row.title}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {row.points ? (
            <span className="sm:hidden">
              <Points points={row.points} phone />
            </span>
          ) : null}
          {row.meta ? <p className="text-xs leading-snug text-muted-foreground">{row.meta}</p> : null}
        </div>
      </div>
      {row.points ? (
        <span className="max-sm:hidden">
          <Points points={row.points} />
        </span>
      ) : null}
      <Action row={row} primary={primary} />
    </div>
  );
}

function DateMark({ on, until, today, thisMonth }: { on: string | null; until?: string | null; today?: boolean; thisMonth: string }) {
  if (!on) return <span className="w-12 shrink-0 sm:w-14" aria-hidden="true" />;
  const from = calendarParts(on);
  const to = until ? calendarParts(until) : null;
  const year = on.slice(0, 4);
  return (
    <span className={cn("w-12 shrink-0 whitespace-nowrap pt-2 text-right leading-none sm:w-14", today && "text-blue-600 dark:text-blue-300")}>
      <span className={cn("block font-semibold tabular-nums", to ? "text-sm sm:text-base" : "text-2xl")}>{to ? `${from.day}–${to.day}` : from.day}</span>
      <span className="mt-1 block text-[0.65rem] font-medium tracking-wide text-muted-foreground">
        {to ? (
          from.month
        ) : (
          <>
            <span className="sm:hidden">{on.slice(0, 7) === thisMonth ? from.weekday.toUpperCase() : from.month}</span>
            <span className="max-sm:hidden">{`${from.month} · ${from.weekday.toUpperCase()}`}</span>
          </>
        )}
      </span>
      {year === thisMonth.slice(0, 4) ? null : (
        <span data-year className="mt-0.5 block text-[0.65rem] font-medium tabular-nums tracking-wide text-muted-foreground">
          {year}
        </span>
      )}
    </span>
  );
}

function Dot({ today, past }: { today?: boolean; past?: boolean }) {
  return (
    <span className="relative flex w-4 shrink-0 justify-center pt-4" aria-hidden="true">
      <span
        className={cn(
          "block size-2.5 rounded-full border-2 border-muted-foreground/50 bg-background",
          past && "border-muted-foreground/60 bg-muted-foreground/60",
          today && "size-4 border-blue-500 bg-white shadow-[0_0_0_4px_rgba(59,130,246,0.2)]",
        )}
      />
    </span>
  );
}

function Event({
  children,
  on,
  until,
  today,
  past,
  thisMonth,
}: {
  children: ReactNode;
  on: string | null;
  until?: string | null;
  today?: boolean;
  past?: boolean;
  thisMonth: string;
}) {
  return (
    <li className="relative flex items-start gap-2 sm:gap-3">
      <DateMark on={on} until={until} today={today} thisMonth={thisMonth} />
      <Dot today={today} past={past} />
      <div className="min-w-0 flex-1 pb-2.5">{children}</div>
    </li>
  );
}

function rowsWithDates(rows: readonly YearRow[]) {
  return rows.map((row, i) => ({ row, showDate: i === 0 || rows[i - 1]!.on !== row.on || Boolean(row.until) }));
}

function Earlier({ rows, summary, thisMonth }: { rows: readonly YearRow[]; summary: EarlierSummary; thisMonth: string }) {
  return (
    <li className="relative flex items-start gap-2 sm:gap-3">
      <span className="w-12 shrink-0 sm:w-14" aria-hidden="true" />
      <Dot past />
      <details className="group min-w-0 flex-1 pb-2.5">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-sm sm:px-4 [&::-webkit-details-marker]:hidden">
          <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="font-medium">{`${count(summary.count)} earlier ${summary.count === 1 ? "activity" : "activities"}`}</span>
            <span className="text-muted-foreground max-sm:block">
              <span className="max-sm:hidden"> · </span>
              {summary.points > 0 ? `+${count(summary.points)} points · ` : ""}
              {`since ${shortDate(summary.since)}`}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand-ink">
            <span className="group-open:hidden">Show</span>
            <span className="hidden group-open:inline">Hide</span>
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </span>
        </summary>
        <ol className="mt-2.5 space-y-2">
          {rowsWithDates(rows).map(({ row, showDate }) => (
            <li key={row.key} className="flex items-start gap-2 sm:gap-3">
              <DateMark on={showDate ? row.on : null} until={row.until} thisMonth={thisMonth} />
              <RowCard row={row} />
            </li>
          ))}
        </ol>
      </details>
    </li>
  );
}

function thingsLine(n: number, forWhom: string | null): string {
  return `${n} ${n === 1 ? "thing" : "things"} ${forWhom === null ? "you can do now" : `for ${forWhom}`}`;
}

function TodayCard({ rows, today, known, forWhom }: { rows: readonly YearRow[]; today: string; known: boolean; forWhom: string | null }) {
  const firstWash = rows.findIndex((r) => r.action?.kind === "wash");
  return (
    <Event on={today} today thisMonth={today.slice(0, 7)}>
      <div data-section="today-card" className="rounded-2xl border border-blue-300 bg-blue-50/60 p-2.5 sm:p-3 dark:border-blue-400/40 dark:bg-blue-500/[0.06]">
        <p className="flex items-center gap-2 px-1 pb-2 text-sm text-muted-foreground">
          <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">Today</span>
          {rows.length > 0
            ? thingsLine(rows.length, forWhom)
            : known
              ? "Nothing to do today."
              : null}
        </p>
        {rows.length ? (
          <div className="space-y-2">
            {rows.map((row, i) => (
              <RowCard key={row.key} row={row} primary={i === firstWash} inToday />
            ))}
          </div>
        ) : null}
      </div>
    </Event>
  );
}

function QuietRow({ nothing, today, dated }: { nothing: NothingOn; today: string; dated: boolean }) {
  return (
    <Event on={dated ? today : null} today={dated} thisMonth={today.slice(0, 7)}>
      <div data-section="nothing-on" className="flex items-center gap-3 rounded-xl border border-dashed px-3 py-2.5 sm:px-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <CalendarDays className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium leading-snug">{nothing.title}</p>
          {nothing.meta ? <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{nothing.meta}</p> : null}
        </div>
      </div>
    </Event>
  );
}

export function PillowYearTimeline({
  year: everyone,
  today,
  earns,
  footer,
  quiet = [],
}: {
  year: PillowYear;
  today: string;
  earns: boolean;
  footer: ReactNode;
  quiet?: readonly NothingOn[];
}) {
  const [picked, setFilter] = useState<Filter>("all");
  const { showing } = useShowing();
  const year = narrowYear(everyone, showing);
  const person = showing === null ? null : (quiet.find((q) => q.key === showing) ?? null);
  const filter: Filter = picked === "all" || year.counts[picked] > 0 ? picked : "all";
  const nothingAhead = person !== null && !year.upcoming.length && !year.later.length;
  const thisMonth = today.slice(0, 7);
  const shown = (r: YearRow) => filter === "all" || r.filter === filter;
  const earlierRows = year.earlier.filter(shown);
  const earlier = year.earlierBy[filter];
  const past = year.past.filter(shown);
  const todayRows = year.today.filter(shown);
  const upcoming = year.upcoming.filter(shown);
  const later = year.later.filter(shown);

  return (
    <div className="flex flex-col gap-4 lg:contents">
      <div className="flex flex-col gap-3 lg:col-span-2 lg:row-start-1 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-widest text-brand-ink">EARN</p>
          <h2 id="home-earn-title" className="mt-1 text-2xl font-semibold tracking-tight">
            Your pillow year
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {earns
              ? "Care, sleep, visits and orders, in date order, with the points each one earns."
              : "Care, sleep, visits and orders, in date order."}
          </p>
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label="Show activities">
          {FILTERS.filter((f) => f.id === "all" || year.counts[f.id] > 0).map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium md:min-h-9",
                filter === f.id ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-accent",
              )}
            >
              {f.label}
              <span className={cn("tabular-nums", filter === f.id ? "text-background/70" : "text-muted-foreground")}>{year.counts[f.id]}</span>
            </button>
          ))}
        </div>
      </div>

      <Tile name="pillow-year" aria-labelledby="home-earn-title" className="max-sm:border-0 max-sm:bg-transparent max-sm:p-0 sm:px-5 lg:col-start-1 lg:row-start-2">
        <ol className="relative before:absolute before:bottom-4 before:left-[4rem] before:top-4 before:w-px before:bg-border sm:before:left-[4.75rem]">
          {earlier && earlierRows.length ? <Earlier rows={earlierRows} summary={earlier} thisMonth={thisMonth} /> : null}
          {rowsWithDates(past).map(({ row, showDate }) => (
            <Event key={row.key} on={showDate ? row.on : null} until={row.until} past thisMonth={thisMonth}>
              <RowCard row={row} />
            </Event>
          ))}
          {(filter === "all" && !(nothingAhead && !year.today.length)) || todayRows.length ? (
            <TodayCard rows={todayRows} today={today} known={year.todayKnown} forWhom={person ? (person.name ?? "you") : null} />
          ) : null}
          {nothingAhead && person && filter === "all" ? <QuietRow nothing={person} today={today} dated={!year.today.length} /> : null}
          {rowsWithDates(upcoming).map(({ row, showDate }) => (
            <Event key={row.key} on={showDate ? row.on : null} thisMonth={thisMonth}>
              <RowCard row={row} />
            </Event>
          ))}
          {later.length ? (
            <li className="py-2 pl-[5rem] text-xs font-semibold uppercase tracking-widest text-muted-foreground sm:pl-[6rem]">
              {year.laterHeading}
            </li>
          ) : null}
          {rowsWithDates(later).map(({ row, showDate }) => (
            <Event key={row.key} on={showDate ? row.on : null} thisMonth={thisMonth}>
              <RowCard row={row} />
            </Event>
          ))}
        </ol>
        {footer}
      </Tile>
    </div>
  );
}
