import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, Moon, WashingMachine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dayLabel } from "@/lib/account-home/dates";
import type { PillowYearRead, YearRow } from "@/lib/account-home/pillow-year";
import type { Locale } from "@/lib/i18n/locales";
import { MarkDone } from "./mark-done";
import { pillowYearOf, type EarnData } from "./pillow-year";
import { PointsBadge } from "./tile";

function when(row: YearRow, today: string): string | null {
  if (row.action?.kind === "wash") return row.on === today ? "due today" : `from ${dayLabel(row.on)}`;
  if (row.filter === "visits") return dayLabel(row.on);
  return null;
}

export function UpNext({ row, today }: { row: YearRow; today: string }) {
  const Icon = row.filter === "care" ? WashingMachine : row.filter === "sleep" ? Moon : CalendarDays;
  const action = row.action;
  const meta = row.filter === "visits" ? [when(row, today), row.meta] : [row.meta, when(row, today)];
  return (
    <section data-tile="up-next" aria-labelledby="home-up-next-title" className="rounded-2xl border bg-card p-4 text-card-foreground shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3 lg:items-center">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-widest text-brand-ink">UP NEXT</p>
            <h2 id="home-up-next-title" className="font-semibold leading-snug">
              {row.title}
            </h2>
            <p className="text-sm text-muted-foreground">{meta.filter(Boolean).join(" · ")}</p>
          </div>
          {row.points ? <PointsBadge points={row.points.points} suffix={row.points.note === "when you attend" ? "when you attend" : undefined} /> : null}
        </div>
        {action?.kind === "wash" ? (
          <MarkDone
            key={`${action.task}:${action.dueOn}`}
            task={action.task}
            dueOn={action.dueOn}
            what={row.title.toLowerCase()}
            primary
            className="max-lg:w-full"
          />
        ) : action ? (
          <Button asChild size="sm" variant="outline" className="shrink-0 max-lg:w-full">
            <Link href={action.href}>{action.label}</Link>
          </Button>
        ) : null}
      </div>
    </section>
  );
}

export function upNextSlot(read: PillowYearRead | null, data: EarnData, locale: Locale): ReactNode {
  if (!read) return null;
  const { year } = pillowYearOf(read, data, locale);
  return year.upNext ? <UpNext row={year.upNext} today={read.today} /> : null;
}
