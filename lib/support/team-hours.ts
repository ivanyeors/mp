import { minutesOf, WEEKDAY_LABELS, type BlockedRange, type WeeklyAvailability } from "@/lib/appointments/settings";

export type TeamNow = { open: boolean; closesAt: string | null; nextOpening: string | null };

const SGT_OFFSET_MS = 8 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const LOOKAHEAD_DAYS = 7;

function sgtMidnightMs(ms: number): number {
  const local = ms + SGT_OFFSET_MS;
  return local - (((local % DAY_MS) + DAY_MS) % DAY_MS) - SGT_OFFSET_MS;
}

function freeSpans(start: number, end: number, blocks: [number, number][]): [number, number][] {
  const spans: [number, number][] = [];
  let from = start;
  for (const [bs, be] of blocks) {
    if (be <= from || bs >= end) continue;
    if (bs > from) spans.push([from, bs]);
    from = Math.max(from, be);
  }
  if (from < end) spans.push([from, end]);
  return spans;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

export function teamHours(availability: WeeklyAvailability, now: Date, blockedRanges: BlockedRange[] = []): TeamNow {
  const nowMs = now.getTime();
  const blocks = blockedRanges
    .map((r): [number, number] => [Date.parse(r.start), Date.parse(r.end)])
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && s < e)
    .sort((a, b) => a[0] - b[0]);
  const today = sgtMidnightMs(nowMs);
  const spans: [number, number][] = [];
  for (let day = -1; day <= LOOKAHEAD_DAYS; day++) {
    const midnight = today + day * DAY_MS;
    const dow = new Date(midnight + SGT_OFFSET_MS).getUTCDay();
    for (const w of availability[dow] ?? []) {
      const a = minutesOf(w.start);
      const b = minutesOf(w.end);
      if (a == null || b == null || a >= b) continue;
      spans.push(...freeSpans(midnight + a * 60_000, midnight + b * 60_000, blocks));
    }
  }
  spans.sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const [s, e] of spans) {
    const last = merged.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  const current = merged.find(([s, e]) => s <= nowMs && nowMs < e);
  const next = merged.find(([s]) => s > nowMs && s <= nowMs + LOOKAHEAD_DAYS * DAY_MS);
  return { open: Boolean(current), closesAt: iso(current?.[1] ?? null), nextOpening: iso(next?.[0] ?? null) };
}

function clockLabel(localMs: number): string {
  const d = new Date(localMs);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const h12 = h % 12 || 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

export function nextOpeningLabel(iso: string, now: Date): string {
  const at = Date.parse(iso);
  const days = Math.round((sgtMidnightMs(at) - sgtMidnightMs(now.getTime())) / DAY_MS);
  const local = at + SGT_OFFSET_MS;
  const d = new Date(local);
  const weekday = WEEKDAY_LABELS[d.getUTCDay()];
  const day =
    days <= 0
      ? "today"
      : days === 1
        ? "tomorrow"
        : days < 7
          ? weekday
          : `${weekday} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return `${day} at ${clockLabel(local)}`;
}

function minutesLabel(minutes: number): string {
  return clockLabel(minutes * 60_000);
}

function windowsLabel(windows: WeeklyAvailability[number]): string {
  return windows
    .map((w) => [minutesOf(w.start), minutesOf(w.end)] as const)
    .filter((pair): pair is readonly [number, number] => pair[0] != null && pair[1] != null && pair[0] < pair[1])
    .map(([a, b]) => `${minutesLabel(a)} to ${minutesLabel(b)}`)
    .join(" and ");
}

export function weeklyHoursLines(availability: WeeklyAvailability): string[] {
  const days = WEEKDAY_LABELS.map((label, i) => ({ label, hours: windowsLabel(availability[i] ?? []) }));
  const runs: { from: string; to: string; hours: string }[] = [];
  days.forEach((d, i) => {
    const last = runs.at(-1);
    if (!d.hours) return;
    if (last && last.hours === d.hours && days[i - 1]?.label === last.to) last.to = d.label;
    else runs.push({ from: d.label, to: d.label, hours: d.hours });
  });
  return runs.map((r) => `${r.from === r.to ? r.from : `${r.from} to ${r.to}`}, ${r.hours}`);
}
