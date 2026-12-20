import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, ChevronUp, Lock, Moon, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { calendarParts, dayLabel } from "@/lib/account-home/dates";
import {
  FEEL_LABELS,
  WEEK_NIGHTS,
  firmnessNudge,
  hoursSlept,
  nudgeLine,
  sleepChoices,
  sleepReadjustment,
  sleepWeek,
  type FirmnessNudge,
  type SleepBar,
  type SleepHome,
} from "@/lib/account-home/sleep";
import type { AccountHomeData } from "@/lib/account-home/tiles";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { DeleteSleepLog, SleepLogForm } from "./sleep-log-form";
import { PointsBadge, Tile, TileHeading } from "./tile";

export type SleepLogLinks = { care: string; bookings: string; book: string };

const MARKS = {
  too_high: { icon: ChevronUp, key: "Pillow felt too high that night" },
  too_low: { icon: ChevronDown, key: "Pillow felt too low that night" },
} as const;

const FLOOR_MINUTES = 10 * 60;

function SleepChart({ week }: { week: SleepBar[] }) {
  const logged = week.filter((b) => b.minutes !== null).length;
  const top = Math.max(FLOOR_MINUTES, ...week.map((b) => b.minutes ?? 0));
  const marked = (["too_high", "too_low"] as const).filter((feel) => week.some((b) => b.minutes !== null && b.feel === feel));
  return (
    <div className="flex min-w-0 flex-col" data-section="sleep-chart">
      <p className="flex justify-between gap-3 text-xs font-medium text-muted-foreground">
        <span>{`Last ${WEEK_NIGHTS} nights · hours`}</span>
        <span className="tabular-nums">{`${logged} of ${WEEK_NIGHTS} logged`}</span>
      </p>
      <div aria-hidden="true" className="mt-2 grid h-28 grid-cols-7 items-end gap-2 border-b">
        {week.map((b) => {
          const Mark = b.minutes !== null && b.feel && b.feel !== "just_right" ? MARKS[b.feel].icon : null;
          return (
            <div key={b.night} className="flex h-full flex-col items-center justify-end" data-night={b.night} data-feel={b.feel ?? undefined}>
              {Mark ? <Mark className="mb-0.5 size-3.5 text-muted-foreground" data-mark={b.feel} /> : null}
              {b.minutes === null ? (
                <span className="h-1/3 w-full max-w-6 rounded-t border-[1.5px] border-b-0 border-dashed border-muted-foreground/40" />
              ) : (
                <span className="w-full max-w-6 rounded-t bg-blue-500" style={{ height: `${Math.round((b.minutes / top) * 1000) / 10}%` }} />
              )}
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="mt-1.5 grid grid-cols-7 gap-2 text-center text-[0.7rem] leading-tight text-muted-foreground">
        {week.map((b) => {
          const day = calendarParts(b.night);
          return (
            <span key={b.night} className="whitespace-nowrap">
              {`${day.weekday.slice(0, 1)} ${day.day}`}
              <b className="block text-xs font-semibold text-foreground tabular-nums">{b.minutes === null ? "–" : hoursSlept(b.minutes)}</b>
            </span>
          );
        })}
      </div>
      <table className="sr-only" data-section="sleep-table">
        <caption>{`Hours slept, last ${WEEK_NIGHTS} nights`}</caption>
        <thead>
          <tr>
            <th scope="col">Night</th>
            <th scope="col">Hours</th>
            <th scope="col">Pillow felt</th>
          </tr>
        </thead>
        <tbody>
          {week.map((b) => (
            <tr key={b.night}>
              <th scope="row">{dayLabel(b.night)}</th>
              <td>{b.minutes === null ? "Not logged" : `${hoursSlept(b.minutes)} hours`}</td>
              <td>{b.minutes === null ? "" : b.feel ? FEEL_LABELS[b.feel] : "No answer"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {marked.length ? (
        <ul aria-hidden="true" className="mt-2 space-y-1 text-xs text-muted-foreground">
          {marked.map((feel) => {
            const Mark = MARKS[feel].icon;
            return (
              <li key={feel} className="flex items-center gap-1.5">
                <Mark className="size-3.5" />
                {MARKS[feel].key}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function Nudge({ nudge, readjustmentOn, links }: { nudge: FirmnessNudge; readjustmentOn: string | null | undefined; links: SleepLogLinks }) {
  const visit =
    readjustmentOn === undefined
      ? "You can change the firmness at home."
      : readjustmentOn
        ? "You can change the firmness at home, or we can re-adjust it at your visit."
        : "You can change the firmness at home, or book a re-adjustment and we'll do it for you.";
  return (
    <div className="mt-5 flex gap-3 rounded-xl border bg-muted/30 p-4 text-sm" data-section="firmness-nudge">
      <SlidersHorizontal className="mt-0.5 size-4 shrink-0 text-muted-foreground max-sm:hidden" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-3">
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">{nudgeLine(nudge)}</span> {visit}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="max-sm:w-full">
            <Link href={links.care}>
              <SlidersHorizontal aria-hidden="true" />
              Change the firmness at home
            </Link>
          </Button>
          {readjustmentOn !== undefined ? (
            <Button asChild variant="outline" size="sm" className="max-sm:w-full">
              <Link href={readjustmentOn ? links.bookings : links.book} data-readjustment={readjustmentOn ? "booked" : "book"}>
                <CalendarDays aria-hidden="true" />
                {readjustmentOn ? `Your re-adjustment · ${dayLabel(readjustmentOn)}` : "Book a re-adjustment"}
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function SleepLog({
  home,
  readjustmentOn,
  links,
}: {
  home: SleepHome;
  readjustmentOn: string | null | undefined;
  links: SleepLogLinks;
}) {
  const week = sleepWeek(home.nights, home.today);
  const anyThisWeek = week.some((b) => b.minutes !== null);
  const nudge = firmnessNudge(week);
  const newest = home.nights[0];
  return (
    <Tile name="sleep" id="sleep-log" aria-labelledby="home-sleep-title" className="scroll-mt-32 lg:scroll-mt-24">
      <TileHeading id="home-sleep-title" icon={Moon} aside={home.perNight > 0 ? <PointsBadge points={home.perNight} suffix="a night" /> : null}>
        Sleep log
      </TileHeading>
      <div className="mt-4 grid gap-6 sm:grid-cols-[16rem_minmax(0,1fr)]">
        <SleepLogForm
          choices={sleepChoices(home)}
          perNight={home.perNight}
          usual={newest ? { bedtime: newest.bedtime, wokeAt: newest.wokeAt } : null}
        />
        {anyThisWeek ? (
          <SleepChart week={week} />
        ) : (
          <p className="text-sm text-muted-foreground sm:pt-1" data-section="sleep-why">
            Log a few nights to see your week here. If your pillow keeps feeling too high or too low, we&apos;ll show you what to change.
          </p>
        )}
      </div>
      {nudge.length ? <Nudge nudge={nudge} readjustmentOn={readjustmentOn} links={links} /> : null}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          Only you can see your sleep log. Our team can&apos;t.
        </p>
        <DeleteSleepLog hasNights={home.nights.length > 0} />
      </div>
    </Tile>
  );
}

export function sleepLogSlot(home: SleepHome | null, data: Pick<AccountHomeData, "visits" | "pillows">, locale: Locale): ReactNode {
  if (!home) return null;
  return (
    <SleepLog
      home={home}
      readjustmentOn={sleepReadjustment(data.visits, data.pillows)}
      links={{
        care: withLocale("/mp-care", locale),
        bookings: withLocale("/account/bookings", locale),
        book: withLocale("/appointments?type=readjustment", locale),
      }}
    />
  );
}
