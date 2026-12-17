import { minutesOf, WEEKDAY_LABELS, type BlockedRange, type WeeklyAvailability } from "@/lib/appointments/settings";

export type TeamNow = { open: boolean; nextOpening: string | null };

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

export function teamHours(availability: WeeklyAvailability, now: Date, blockedRanges: BlockedRange[] = []): TeamNow {
  const nowMs = now.getTime();
  const blocks = blockedRanges
    .map((r): [number, number] => [Date.parse(r.start), Date.parse(r.end)])
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && s < e)
    .sort((a, b) => a[0] - b[0]);
  const today = sgtMidnightMs(nowMs);
  const horizon = nowMs + LOOKAHEAD_DAYS * DAY_MS;
  let open = false;
  let nextOpening: number | null = null;

  for (let day = 0; day <= LOOKAHEAD_DAYS; day++) {
    const midnight = today + day * DAY_MS;
    const dow = new Date(midnight + SGT_OFFSET_MS).getUTCDay();
    for (const w of availability[dow] ?? []) {
      const a = minutesOf(w.start);
      const b = minutesOf(w.end);
      if (a == null || b == null || a >= b) continue;
      for (const [s, e] of freeSpans(midnight + a * 60_000, midnight + b * 60_000, blocks)) {
        if (s <= nowMs && nowMs < e) open = true;
        if (s > nowMs && s <= horizon && (nextOpening == null || s < nextOpening)) nextOpening = s;
      }
    }
  }
  return { open, nextOpening: nextOpening == null ? null : new Date(nextOpening).toISOString() };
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
  const day = days <= 0 ? "today" : days === 1 ? "tomorrow" : WEEKDAY_LABELS[new Date(local).getUTCDay()];
  return `${day} at ${clockLabel(local)}`;
}
