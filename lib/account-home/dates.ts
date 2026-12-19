const SGT = "Asia/Singapore";

function parts(at: string | Date, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const date = typeof at === "string" ? new Date(at.length === 10 ? `${at}T12:00:00+08:00` : at) : at;
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: SGT, ...options }).formatToParts(date).map((p) => [p.type, p.value]),
  );
}

export function dayLabel(at: string | Date): string {
  const p = parts(at, { weekday: "short", day: "numeric", month: "short" });
  return `${p.weekday} ${p.day} ${p.month}`;
}

export function dateLabel(at: string | Date): string {
  const p = parts(at, { day: "numeric", month: "short", year: "numeric" });
  return `${p.day} ${p.month} ${p.year}`;
}

export function shortDate(at: string | Date): string {
  const p = parts(at, { day: "numeric", month: "short" });
  return `${p.day} ${p.month}`;
}

export function monthYear(at: string | Date): string {
  const p = parts(at, { month: "short", year: "numeric" });
  return `${p.month} ${p.year}`;
}

export function longDay(at: string | Date): string {
  const p = parts(at, { weekday: "long", day: "numeric", month: "long" });
  return `${p.weekday}, ${p.day} ${p.month}`;
}

export function calendarParts(at: string | Date): { month: string; day: string; weekday: string } {
  const p = parts(at, { weekday: "short", day: "numeric", month: "short" });
  return { month: p.month.toUpperCase(), day: p.day, weekday: p.weekday };
}

export function timeLabel(at: string | Date): string {
  const p = parts(at, { hour: "numeric", minute: "2-digit", hour12: true });
  return `${p.hour}:${p.minute} ${p.dayPeriod.toLowerCase()}`;
}

export function sgtHour(at: Date): number {
  return Number(parts(at, { hour: "numeric", hourCycle: "h23" }).hour);
}

export function sgtDay(at: string | Date): string {
  const p = parts(at, { year: "numeric", month: "2-digit", day: "2-digit" });
  return `${p.year}-${p.month}-${p.day}`;
}

export function daysFrom(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86_400_000);
}

export function addYears(day: string, years: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y! + years, m! - 1, d!));
  return t.toISOString().slice(0, 10);
}
