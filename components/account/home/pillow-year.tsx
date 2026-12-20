import type { ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import {
  buildPillowYear,
  howPointsWork,
  isEmptyYear,
  pillowYearInput,
  stamps,
  thisMonth,
  waysToEarn,
  type PillowYear,
  type PillowYearInput,
  type PillowYearRead,
  type YearLinks,
} from "@/lib/account-home/pillow-year";
import { nothingOn } from "@/lib/account-home/showing";
import type { AccountHomeData } from "@/lib/account-home/tiles";
import type { WashDay } from "@/lib/care/schedule";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { PillowYearTimeline } from "./pillow-year-timeline";
import { StampsTile } from "./stamps";
import { ThisMonthTile } from "./this-month";
import { TileLink } from "./tile";
import { WaysToEarnTile } from "./ways-to-earn";

export type EarnData = Pick<AccountHomeData, "points" | "visits" | "pillows" | "complimentary">;

const WEEKDAYS: Record<WashDay, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

export function earnLinks(locale: Locale): YearLinks {
  const to = (path: string) => withLocale(path, locale);
  return {
    sleepLog: "#sleep-log",
    bookings: to("/account/bookings"),
    book: to("/appointments?type=readjustment"),
    shop: to("/shop"),
    review: (path) => `${to(path)}#write-review`,
  };
}

export function pillowYearOf(read: PillowYearRead, data: EarnData, locale: Locale): { input: PillowYearInput; year: PillowYear } {
  const input = pillowYearInput(read, data, earnLinks(locale));
  return { input, year: buildPillowYear(input) };
}

function CareGuideFooter({ washDay, href }: { washDay: WashDay; href: string }) {
  return (
    <div className="mt-2 flex flex-col gap-1 border-t pt-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <p className="flex items-start gap-2">
        <CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {`Washes fall on your wash day, ${WEEKDAYS[washDay]}. Other dates come from the day each pillow arrived and from your bookings. Tick a wash any day before the next one is due.`}
      </p>
      <TileLink href={href} className="shrink-0">
        Our care guide
      </TileLink>
    </div>
  );
}

export function PillowYearSection({ read, data, locale }: { read: PillowYearRead; data: EarnData; locale: Locale }) {
  const { input, year } = pillowYearOf(read, data, locale);
  const ways = waysToEarn(input.amounts);
  const earns = ways.length > 0;
  const month = thisMonth(read, input.amounts);
  const people = data.pillows?.people ?? [];
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
      <aside aria-label="Your points from activities" className="flex flex-col gap-4 lg:col-start-2 lg:row-start-2">
        {input.live || month.washes ? <ThisMonthTile month={month} live={input.live} /> : null}
        {earns ? <WaysToEarnTile ways={ways} how={howPointsWork(input.amounts, { milestones: data.points?.view === "live" && Boolean(data.points.milestones) })} /> : null}
        <StampsTile stamps={stamps(read, data.pillows)} />
      </aside>
      <PillowYearTimeline
        year={year}
        today={read.today}
        earns={earns}
        footer={read.pillows.length ? <CareGuideFooter washDay={read.washDay} href={withLocale("/mp-care", locale)} /> : null}
        quiet={people.length > 1 ? people.map(nothingOn) : []}
      />
    </div>
  );
}

export function pillowYearSlot(read: PillowYearRead | null, data: EarnData, locale: Locale): ReactNode {
  if (!read) return null;
  const { year } = pillowYearOf(read, data, locale);
  if (isEmptyYear(year) && !read.pillows.length) return null;
  return <PillowYearSection read={read} data={data} locale={locale} />;
}
