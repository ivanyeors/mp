import { addDays, sgtDate } from "@/lib/readjustment/eligibility";
import type { StaffWorkKind, StaffWorkResultsPage, StaffWorkSummary } from "@/lib/staff/work";

export type WorkRange = { from: string; to: string };

export type KindFilter = StaffWorkKind | "all";

export type WorkLogin = StaffWorkSummary["logins"][number];

export type WorkProfile = WorkLogin["profiles"][number];

export type WorkRow = StaffWorkResultsPage["rows"][number];

export type WorkWho = StaffWorkResultsPage["who"];

export const NOBODY_CHOSEN = "Nobody chosen";

export const PRESETS = [7, 30, 90] as const;

export const MAX_RANGE_DAYS = 366;

export const KIND_CHIPS: readonly { kind: KindFilter; label: string }[] = [
  { kind: "all", label: "All work" },
  { kind: "measured", label: "Measured" },
  { kind: "built", label: "Built" },
  { kind: "payment", label: "Payment" },
  { kind: "other", label: "Other" },
];

const KIND_VERBS: Record<StaffWorkKind, string> = {
  measured: "measure",
  built: "build",
  payment: "take payment for",
  other: "do anything else on",
};

export const todaySgt = () => sgtDate(new Date());

export const lastDays = (days: number, today: string): WorkRange => ({ from: addDays(today, 1 - days), to: today });

export function presetOf(range: WorkRange, today: string): number | null {
  return PRESETS.find((days) => range.to === today && range.from === addDays(today, 1 - days)) ?? null;
}

const dayNumber = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) / 86_400_000;

export function clampRange(next: WorkRange, previous: WorkRange): WorkRange {
  if (dayNumber(next.to) - dayNumber(next.from) + 1 <= MAX_RANGE_DAYS) return next;
  return next.from !== previous.from
    ? { from: next.from, to: addDays(next.from, MAX_RANGE_DAYS - 1) }
    : { from: addDays(next.to, 1 - MAX_RANGE_DAYS), to: next.to };
}

const DAY_MONTH = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", day: "numeric", month: "short" });
const DAY_MONTH_YEAR = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const AT = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const ymdDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

export const dayText = (ymd: string) => DAY_MONTH_YEAR.format(ymdDate(ymd));

export const timeText = (iso: string) => AT.format(new Date(iso));

export function noWorkInRangeText(range: WorkRange): string {
  if (range.from === range.to) return `No Staff worked on Results on ${dayText(range.to)}.`;
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  const from = (sameYear ? DAY_MONTH : DAY_MONTH_YEAR).format(ymdDate(range.from));
  return `No Staff worked on Results between ${from} and ${dayText(range.to)}.`;
}

export function historyNote(range: WorkRange, recordedSince: string | null): string | null {
  if (!recordedSince || range.from >= recordedSince) return null;
  return `Before ${dayText(recordedSince)}, only who did the customisation is known.`;
}

export function latestText(iso: string | null, nowMs: number): string {
  if (!iso) return "—";
  const at = Date.parse(iso);
  const minutes = Math.floor((nowMs - at) / 60_000);
  if (minutes < 1) return "just now";
  const day = sgtDate(new Date(at));
  const today = sgtDate(new Date(nowMs));
  if (day === today) return minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ago`;
  if (day === addDays(today, -1)) return "Yesterday";
  return day.slice(0, 4) === today.slice(0, 4) ? DAY_MONTH.format(ymdDate(day)) : dayText(day);
}

export function whatWasDone(actions: readonly { label: string }[]): string {
  const counts = new Map<string, number>();
  for (const action of [...actions].reverse()) counts.set(action.label, (counts.get(action.label) ?? 0) + 1);
  return [...counts].map(([label, n]) => (n > 1 ? `${label} ×${n}` : label)).join(" · ");
}

export function noWorkText(subject: string, kind: KindFilter): string {
  return kind === "all"
    ? `${subject} didn't work on any Results in these dates.`
    : `${subject} didn't ${KIND_VERBS[kind]} any Results in these dates.`;
}

export const liveProfiles = (login: WorkLogin) => login.profiles.filter((p) => p.profileId && !p.archived).length;

export function loginKind(login: Pick<WorkLogin, "shared"> & { live: number }): string {
  return login.shared ? `Shared login · ${login.live} profiles` : "Personal login";
}

export function customerText(row: Pick<WorkRow, "exists" | "customerName">): string {
  if (row.customerName) return row.customerName;
  return row.exists ? "No name yet" : "Result deleted";
}

export const whoKey = (who: { memberId: string; profileId: string | null }) => `${who.memberId}.${who.profileId ?? "none"}`;

export const rowButtonId = (who: { memberId: string; profileId: string | null }) => `staff-work-row-${whoKey(who)}`;

export const DRILL_HEADING_ID = "staff-work-drill-heading";

export function drillTitle(who: WorkWho): { heading: string; sub: string; subject: string; did: string } {
  if (who.profileId) {
    return {
      heading: who.name,
      sub: `${who.email} · ${who.roleName} · ${who.shared ? "Shared login" : "Personal login"}`,
      subject: who.name,
      did: `What ${who.name} did`,
    };
  }
  return {
    heading: `${who.name} on ${who.email}`,
    sub:
      who.name === NOBODY_CHOSEN
        ? "Work done while nobody had picked who they were. Ask the team to pick their name under Working as when they start."
        : `${who.roleName} · not credited to a Staff profile`,
    subject: "This login",
    did: "What was done",
  };
}
