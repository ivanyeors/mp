import { pillowsByPerson, type Sleeper, type UnitAnswer } from "@/lib/customer-pillow/people";
import { addYears, dateLabel } from "./dates";
import type { EarlierSummary, PillowYear, YearCounts, YearFilter, YearRow } from "./pillow-year";
import type { ProfilePersonCard } from "@/lib/sleepers/profile";
import { WARRANTY_YEARS, asTier, homePeople, type HeldUnit, type HomePerson, type HomeUnit, type PurchaseFacts } from "./tiles";

export type Showing = string | null;

export const YEAR_FILTERS: readonly YearFilter[] = ["care", "sleep", "shop", "visits"];

export const SHOWING_NAMES = 4;
export const SHOWING_MORE_FROM = 6;

export type ShowingChip = { key: string; label: string; initial: string };

export type ShowingChips = { chips: ShowingChip[]; more: ShowingChip[] };

export function personLabel(person: Pick<HomePerson, "name">): string {
  return person.name ?? "You";
}

export function possessiveOf(person: Pick<HomePerson, "name">): string {
  return person.name === null ? "your" : `${person.name}'s`;
}

export function showingChips(people: readonly Pick<HomePerson, "key" | "name">[]): ShowingChips | null {
  if (people.length < 2) return null;
  const all = people.map((p) => ({ key: p.key, label: personLabel(p), initial: personLabel(p).slice(0, 1).toUpperCase() }));
  return all.length >= SHOWING_MORE_FROM ? { chips: all.slice(0, SHOWING_NAMES), more: all.slice(SHOWING_NAMES) } : { chips: all, more: [] };
}

export function showingValues(people: readonly Pick<HomePerson, "key">[]): Showing[] {
  return [null, ...people.map((p) => p.key)];
}

export const forRow = (people: readonly string[]): Showing[] => [null, ...people];

export function isShown(values: readonly Showing[], showing: Showing): boolean {
  return values.includes(showing);
}

export function byShowing<T>(
  people: readonly Pick<HomePerson, "key">[],
  pick: (showing: Showing) => T,
  same: (value: T, showing: Showing) => string,
): { value: T; showing: Showing[] }[] {
  const groups = new Map<string, { value: T; showing: Showing[] }>();
  for (const showing of showingValues(people)) {
    const value = pick(showing);
    const key = same(value, showing);
    const group = groups.get(key);
    if (group) group.showing.push(showing);
    else groups.set(key, { value, showing: [showing] });
  }
  return [...groups.values()];
}

export function bookFor(book: string, orderItemId: string | null): string {
  return orderItemId ? `${book}${book.includes("?") ? "&" : "?"}item=${encodeURIComponent(orderItemId)}` : book;
}

export function holderKey(people: readonly Pick<HomePerson, "key" | "name">[]): string | null {
  return people.find((p) => p.name === null)?.key ?? null;
}

export function personKeyOf(people: readonly Pick<HomePerson, "key" | "name">[], sleeperId: string | null): string | null {
  if (sleeperId === null) return holderKey(people);
  return people.some((p) => p.key === sleeperId) ? sleeperId : null;
}

export type PillowOwners = ReadonlyMap<string, string | null>;

export function pillowOwners(input: {
  sleepers: readonly Sleeper[];
  bought: readonly { orderItemId: string; unit: number; resultId?: string | null }[];
  answers: readonly UnitAnswer[];
  forOthers: ReadonlySet<string>;
}): PillowOwners {
  const people = pillowsByPerson({ audience: "customer", ...input, links: [], fittings: [], fittingSleepers: new Map() });
  return new Map(people.flatMap((p) => p.bought.map((b) => [`${b.orderItemId}#${b.unit}`, p.sleeper?.id ?? null] as const)));
}

export function homeUnits(
  people: readonly Pick<HomePerson, "key" | "name">[],
  held: readonly HeldUnit[],
  lines: readonly { orderItemId: string; tier: string | null }[],
  owners: PillowOwners,
): HomeUnit[] {
  const tierOf = new Map(lines.map((l) => [l.orderItemId, asTier(l.tier)]));
  const pillowPerson = (key: string) => (owners.has(key) ? personKeyOf(people, owners.get(key) ?? null) : null);
  return held.flatMap((u): HomeUnit[] =>
    u.productType === "pillow" || u.productType === "bolster"
      ? [
          {
            orderItemId: u.orderItemId,
            unit: u.unit,
            productType: u.productType,
            tier: u.productType === "pillow" ? (tierOf.get(u.orderItemId) ?? null) : null,
            person: u.productType === "pillow" ? pillowPerson(`${u.orderItemId}#${u.unit}`) : personKeyOf(people, u.heldBy),
          },
        ]
      : [],
  );
}

export function whoHolds(
  cards: readonly ProfilePersonCard[],
  facts: PurchaseFacts,
  held: readonly HeldUnit[],
  owners: PillowOwners,
): { people: HomePerson[]; units: HomeUnit[] } {
  const units = homeUnits(cards, held, facts.lines, owners);
  return { people: homePeople(cards, facts, units), units };
}

export function earlierSummary(rows: readonly YearRow[]): EarlierSummary | null {
  if (!rows.length) return null;
  return {
    count: rows.reduce((n, r) => n + r.count, 0),
    points: rows.reduce((n, r) => n + (r.points?.note === "earned" ? r.points.points : 0), 0),
    since: rows.reduce((min, r) => (r.on < min ? r.on : min), rows[0]!.on),
  };
}

export function earlierByFilter(earlier: readonly YearRow[]): Record<"all" | YearFilter, EarlierSummary | null> {
  return {
    all: earlierSummary(earlier),
    ...(Object.fromEntries(YEAR_FILTERS.map((f) => [f, earlierSummary(earlier.filter((r) => r.filter === f))])) as Record<
      YearFilter,
      EarlierSummary | null
    >),
  };
}

export function laterHeading(rows: readonly YearRow[]): string {
  const years = new Set(rows.map((r) => r.on.slice(0, 4)));
  return years.size === 1 ? `Later in ${[...years][0]}` : "Later";
}

export function countRows(rows: readonly YearRow[]): YearCounts {
  const counts: YearCounts = { all: rows.length, care: 0, sleep: 0, shop: 0, visits: 0 };
  for (const r of rows) counts[r.filter]++;
  return counts;
}

export function narrowYear(year: PillowYear, showing: Showing): PillowYear {
  if (showing === null) return year;
  const keep = (rows: readonly YearRow[]) => rows.filter((r) => r.people.includes(showing));
  const earlier = keep(year.earlier);
  const past = keep(year.past);
  const today = keep(year.today);
  const upcoming = keep(year.upcoming);
  const later = keep(year.later);
  return {
    ...year,
    upNext: year.upNextRows.find((r) => r.people.includes(showing)) ?? null,
    upNextRows: keep(year.upNextRows),
    earlier,
    earlierBy: earlierByFilter(earlier),
    past,
    today,
    upcoming,
    later,
    laterHeading: laterHeading(later),
    counts: countRows([...past, ...today, ...upcoming, ...later]),
  };
}

export function isQuietYear(year: Pick<PillowYear, "earlier" | "past" | "today" | "upcoming" | "later">): boolean {
  return !year.earlier.length && !year.past.length && !year.today.length && !year.upcoming.length && !year.later.length;
}

export type NothingOn = { key: string; name: string | null; title: string; meta: string | null };

export function nothingOn(person: Pick<HomePerson, "key" | "name" | "pillow" | "bolsters">): NothingOn {
  const title = `Nothing on ${possessiveOf(person)} calendar`;
  if (person.pillow || !person.bolsters.length) return { key: person.key, name: person.name, title, meta: null };
  const arrived = person.bolsters.flatMap((b) => (b.arrivedOn ? [b.arrivedOn] : [])).sort()[0];
  const one = person.bolsters.length === 1;
  return {
    key: person.key,
    name: person.name,
    title,
    meta: [
      "An Mbolster has no wash dates and is not re-adjusted.",
      arrived ? `${one ? "Its" : "The first one's"} fillings warranty runs until ${dateLabel(addYears(arrived, WARRANTY_YEARS))}.` : null,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export const bolstersOnly = (person: Pick<HomePerson, "pillow" | "bolsters">): boolean => !person.pillow && person.bolsters.length > 0;
