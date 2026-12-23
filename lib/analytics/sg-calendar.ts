import { addDays } from "@/lib/seo-metrics/dates";

const DAY_MS = 86_400_000;
const SG_OFFSET_MS = 8 * 3_600_000;

export type SgDay = string;

export function sgDate(at: string | Date): SgDay {
  const ms = typeof at === "string" ? Date.parse(at) : at.getTime();
  return new Date(ms + SG_OFFSET_MS).toISOString().slice(0, 10);
}

export function sgDayStart(day: SgDay): Date {
  const start = new Date(Date.parse(`${day}T00:00:00Z`) - SG_OFFSET_MS);
  if (Number.isNaN(start.getTime()) || sgDate(start) !== day) throw new Error(`Invalid date "${day}"`);
  return start;
}

export type SgDayRange = {
  fromDay: SgDay;
  toDay: SgDay;
  from: Date;
  toExclusive: Date;
};

function rangeOf(fromDay: SgDay, toDay: SgDay): SgDayRange {
  const from = sgDayStart(fromDay);
  const toExclusive = new Date(sgDayStart(toDay).getTime() + DAY_MS);
  if (toExclusive <= from) throw new Error("Invalid date range");
  return { fromDay, toDay, from, toExclusive };
}

export function sgDayRange(from: string, to: string): SgDayRange {
  const fromMs = Date.parse(from);
  const toMs = Date.parse(to);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs) || toMs <= fromMs) throw new Error("Invalid date range");
  return rangeOf(sgDate(new Date(fromMs)), sgDate(new Date(toMs - 1)));
}

export function sgDayRangeIso(fromDay: SgDay, toDay: SgDay): { from: string; to: string } {
  const range = rangeOf(fromDay, toDay);
  return { from: range.from.toISOString(), to: range.toExclusive.toISOString() };
}

export type SgBucket = { unit: "day" | "month"; from: SgDay; to: SgDay };

export const DAILY_BUCKETS_MAX_DAYS = 62;

function monthEnd(day: SgDay): SgDay {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export function sgBuckets(fromDay: SgDay, toDay: SgDay): SgBucket[] {
  const days = Math.round((Date.parse(toDay) - Date.parse(fromDay)) / DAY_MS) + 1;
  const unit = days <= DAILY_BUCKETS_MAX_DAYS ? "day" : "month";
  const out: SgBucket[] = [];
  for (let from = fromDay; from <= toDay; ) {
    const end = unit === "day" ? from : monthEnd(from);
    const to = end < toDay ? end : toDay;
    out.push({ unit, from, to });
    from = addDays(to, 1);
  }
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function sgBucketLabel({ unit, from, to }: SgBucket, year: "none" | "short" | "full" = "none"): string {
  const [y, month] = from.split("-");
  const first = Number(from.slice(8));
  const last = Number(to.slice(8));
  const name = MONTHS[Number(month) - 1];
  const wholeMonth = unit === "month" && first === 1 && to === monthEnd(from);
  const days = first === last ? `${first} ` : `${first}–${last} `;
  const suffix = year === "none" ? "" : ` ${year === "short" ? y.slice(2) : y}`;
  return `${wholeMonth ? "" : days}${name}${suffix}`;
}
