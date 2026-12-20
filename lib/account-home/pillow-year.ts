import type { SupabaseClient } from "@supabase/supabase-js";

import { addMonths, sgtMidnight } from "@/lib/aftercare/checkup";
import { loadCheckupSettings, readCheckupFee } from "@/lib/aftercare/checkup-server";
import {
  addDays,
  firstDueOn,
  monthOf,
  monthProgress,
  openWashes,
  upcomingWash,
  washDates,
  type CareInput,
  type CareTick,
  type SgDay,
  type SgMonth,
  type Wash,
  type WashDay,
  type WashTask,
} from "@/lib/care/schedule";
import { loadCareState, type HeldPillow } from "@/lib/care/server";
import { activityAmounts, careAmounts, NO_ACTIVITY_POINTS, readActivityHistory, type ActivityAmounts, type ActivityEntry } from "@/lib/points/activity";
import type { ActivityKind } from "@/lib/points/kinds";
import { readPointsSettings } from "@/lib/points/server";
import { formatDollarsShort } from "@/lib/points/value";
import { loadAccountReviews, type AccountReviews } from "@/lib/reviews/account-reviews";
import { REVIEWED_PRODUCTS, type ReviewedProductSlug } from "@/lib/reviews/product-page-reviews";
import type { MyBooking } from "@/lib/appointments/my-bookings";
import { dayLabel, daysFrom, shortDate, sgtDay, timeLabel } from "./dates";
import { tileRead } from "./load";
import { bookFor, countRows, earlierByFilter, holderKey, laterHeading, personKeyOf, possessiveOf } from "./showing";
import { lineHolder, type AccountHomeData, type HomePerson, type HomeUnit } from "./tiles";

export const RECENT_DAYS = 7;
export const WASHES_AHEAD_DAYS = 14;
export const NEAR_DAYS = 60;
export const REVIEW_AFTER_DAYS = 14;
export const PILLOW_YEAR_NIGHTS = 366;

export type EarnAmounts = ActivityAmounts & { namePillow: number };

export const NO_EARN_POINTS: EarnAmounts = { ...NO_ACTIVITY_POINTS, namePillow: 0 };

export type AttendedVisit = { id: string; on: SgDay; product: string | null; orderItemId: string | null };
export type DeliveredOrder = { number: string; on: SgDay };
export type CheckupOffer = { months: number; fee: string | null };

export type PillowYearRead = {
  today: SgDay;
  washDay: WashDay;
  washDaySetOn: SgDay | null;
  pillows: HeldPillow[];
  ticks: CareTick[];
  amounts: EarnAmounts;
  history: ActivityEntry[];
  nights: SgDay[] | null;
  reviews: AccountReviews | null;
  attended: AttendedVisit[] | null;
  delivered: DeliveredOrder[] | null;
  checkup: CheckupOffer | null;
};

async function readAttendedVisits(admin: SupabaseClient, customerId: string): Promise<AttendedVisit[]> {
  const { data, error } = await admin
    .from("readjustment_bookings")
    .select("id, start_at, product_label, order_item_id")
    .eq("customer_id", customerId)
    .eq("status", "attended")
    .order("start_at", { ascending: true });
  if (error) throw new Error(`Could not read the visits: ${error.message}`);
  return ((data ?? []) as { id: string; start_at: string; product_label: string | null; order_item_id: string | null }[]).map((r) => ({
    id: String(r.id),
    on: sgtDay(r.start_at),
    product: r.product_label,
    orderItemId: r.order_item_id ? String(r.order_item_id) : null,
  }));
}

async function readDeliveredOrders(admin: SupabaseClient, customerId: string, from: SgDay): Promise<DeliveredOrder[]> {
  const { data, error } = await admin
    .from("orders")
    .select("order_number, delivered_at")
    .eq("customer_id", customerId)
    .in("status", ["delivered", "partially_refunded"])
    .gte("delivered_at", sgtMidnight(from))
    .order("delivered_at", { ascending: true });
  if (error) throw new Error(`Could not read the orders: ${error.message}`);
  return ((data ?? []) as { order_number: string | null; delivered_at: string | null }[]).flatMap((o) =>
    o.order_number && o.delivered_at ? [{ number: o.order_number, on: sgtDay(o.delivered_at) }] : [],
  );
}

async function readCheckupOffer(admin: SupabaseClient): Promise<CheckupOffer | null> {
  const [settings, fee] = await Promise.all([loadCheckupSettings(admin), readCheckupFee(admin)]);
  return settings.enabled ? { months: settings.months, fee: fee.fee } : null;
}

export async function loadPillowYear(
  admin: SupabaseClient,
  customerId: string,
  now: Date,
  sleepNights: Promise<SgDay[] | null>,
): Promise<PillowYearRead> {
  const today = sgtDay(now);
  const [care, settings, history, nights, reviews, attended, delivered, checkup] = await Promise.all([
    loadCareState(admin, customerId, today),
    readPointsSettings(admin),
    // ponytail: the whole activity history, one ledger row per wash, night or visit (a few hundred a year).
    // Read since a date and keep a running total once an account holds thousands.
    readActivityHistory(admin, customerId, new Date(0)),
    sleepNights,
    tileRead("reviews", () => loadAccountReviews(admin, customerId)),
    tileRead("visits attended", () => readAttendedVisits(admin, customerId)),
    tileRead("orders delivered", () => readDeliveredOrders(admin, customerId, recentFrom(today))),
    tileRead("check-up", () => readCheckupOffer(admin)),
  ]);
  return {
    today,
    ...care,
    amounts: { ...activityAmounts(settings, { partner: false }), namePillow: settings.enabled ? Math.max(0, settings.namePillow) : 0 },
    history,
    nights,
    reviews,
    attended,
    delivered,
    checkup,
  };
}

export function recentFrom(today: SgDay): SgDay {
  return addDays(today, -(RECENT_DAYS - 1));
}

export function earnAmounts(read: Pick<PillowYearRead, "amounts">, data: Pick<AccountHomeData, "points" | "visits">): EarnAmounts {
  if (data.points?.view !== "live") return NO_EARN_POINTS;
  return { ...read.amounts, visit: data.visits?.visitPoints ?? 0 };
}

export type YearFilter = "care" | "sleep" | "shop" | "visits";

export type YearIcon = "wash" | "sleep" | "review" | "visit" | "order" | "points" | "month" | "checkup" | "gift";

export type YearPoints = { points: number; note: "earned" | "to earn" | "once checked" | "when you attend" };

export type YearAction = { kind: "wash"; task: WashTask; dueOn: SgDay } | { kind: "link"; label: string; short: string; href: string };

export type YearRow = {
  key: string;
  on: SgDay;
  until: SgDay | null;
  filter: YearFilter;
  icon: YearIcon;
  title: string;
  meta: string | null;
  points: YearPoints | null;
  action: YearAction | null;
  count: number;
  people: string[];
};

export type YearLinks = {
  sleepLog: string;
  bookings: string;
  book: string;
  shop: string;
  review: (path: string) => string;
};

export type YearPending = { orderNumber: string | null; points: number; releaseAt: string | null };

export type PillowYearInput = {
  read: PillowYearRead;
  live: boolean;
  amounts: EarnAmounts;
  people: readonly HomePerson[];
  units: readonly HomeUnit[];
  bookings: readonly MyBooking[];
  complimentary: AccountHomeData["complimentary"];
  pending: readonly YearPending[];
  links: YearLinks;
};

export type YearCounts = Record<"all" | YearFilter, number>;

export type EarlierSummary = { count: number; points: number; since: SgDay };

export type PillowYear = {
  upNext: YearRow | null;
  upNextRows: YearRow[];
  earlier: YearRow[];
  earlierBy: Record<"all" | YearFilter, EarlierSummary | null>;
  past: YearRow[];
  today: YearRow[];
  todayKnown: boolean;
  upcoming: YearRow[];
  later: YearRow[];
  laterHeading: string;
  counts: YearCounts;
};

export function pillowYearInput(
  read: PillowYearRead,
  data: Pick<AccountHomeData, "points" | "visits" | "pillows" | "complimentary">,
  links: YearLinks,
): PillowYearInput {
  return {
    read,
    live: data.points?.view === "live",
    amounts: earnAmounts(read, data),
    people: data.pillows?.people ?? [],
    units: data.pillows?.units ?? [],
    bookings: data.visits?.upcoming ?? (data.visits?.next ? [data.visits.next] : []),
    complimentary: data.complimentary,
    pending: data.points?.view === "live" ? data.points.pending : [],
    links,
  };
}

export function careInput(read: Pick<PillowYearRead, "washDay" | "washDaySetOn" | "pillows" | "ticks">, amounts: EarnAmounts): CareInput {
  return {
    washDay: read.washDay,
    washDaySetOn: read.washDaySetOn,
    pillows: read.pillows.map((p) => ({ arrivedOn: p.arrivedOn })),
    ticks: read.ticks,
    amounts: careAmounts(amounts),
  };
}

const WASH_TITLE: Record<WashTask, string> = {
  sheets: "Wash the cover sheets",
  case: "Wash the pillow cases",
  whole: "Wash the whole pillow",
};

const WASHED_TITLE: Record<WashTask, string> = {
  sheets: "Washed the cover sheets",
  case: "Washed the pillow cases",
  whole: "Washed the whole pillow",
};

const WASH_EVERY: Record<WashTask, string> = { sheets: "weekly", case: "monthly", whole: "once a year" };

const toEarn = (points: number): YearPoints | null => (points > 0 ? { points, note: "to earn" } : null);
const earned = (points: number): YearPoints | null => (points > 0 ? { points, note: "earned" } : null);

function possessive(name: string | null): string {
  return possessiveOf({ name });
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function pillowsLabel(names: readonly (string | null)[], pillows: number): string {
  if (names.length === 0 || names.length !== pillows) return pillows === 1 ? "One pillow" : `${pillows} pillows`;
  const ordered = [...names].sort((a, b) => (a === null ? -1 : b === null ? 1 : 0));
  if (ordered.length === 1) return `${capital(possessive(ordered[0]!))} pillow`;
  if (ordered.length === 2) return `${capital(possessive(ordered[0]!))} pillow and ${ordered[1] === null ? "yours" : possessive(ordered[1]!)}`;
  const list = ordered.map((n) => n ?? "You");
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

export function washPeople(read: Pick<PillowYearRead, "pillows" | "washDay">, people: readonly HomePerson[], on: SgDay): string[] {
  const due = new Set(
    read.pillows.flatMap((p) => {
      const key = p.person && firstDueOn(p.arrivedOn, read.washDay) <= on ? personKeyOf(people, p.person.sleeperId) : null;
      return key ? [key] : [];
    }),
  );
  return people.flatMap((p) => (due.has(p.key) ? [p.key] : []));
}

function namesOf(people: readonly HomePerson[], keys: readonly string[]): (string | null)[] {
  return people.flatMap((p) => (keys.includes(p.key) ? [p.name] : []));
}

const bookedFor = (units: readonly HomeUnit[], orderItemId: string | null): string[] => {
  const who = lineHolder(units, orderItemId);
  return who ? [who] : [];
};

const holderOnly = (people: readonly HomePerson[]): string[] => {
  const holder = holderKey(people);
  return holder ? [holder] : [];
};

function wholeTitle(pillows: number): string {
  return pillows <= 1 ? WASH_TITLE.whole : `Whole wash, ${pillows === 2 ? "both" : "every"} pillow${pillows === 2 ? "s" : ""}`;
}

const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" });
const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });

const weekday = (d: SgDay) => WEEKDAY.format(new Date(`${d}T12:00:00Z`));

export function monthName(month: SgMonth): string {
  return MONTH.format(new Date(`${month}-15T12:00:00Z`));
}

function nightsRange(first: SgDay, last: SgDay, nights: number): string {
  if (nights === 1) return weekday(first);
  return daysFrom(first, last) < 7 ? `${weekday(first)} to ${weekday(last)}` : `${shortDate(first)} to ${shortDate(last)}`;
}

function activityDay(e: ActivityEntry): SgDay {
  const key = e.activityKey ?? "";
  if (e.kind === "care_done") return key.slice(key.indexOf(":") + 1, key.indexOf(":") + 11);
  if (e.kind === "sleep_logged") return key.slice(0, 10);
  return sgtDay(e.createdAt);
}

function activityMonth(e: ActivityEntry): SgMonth {
  return e.kind === "care_month" && e.activityKey && /^\d{4}-\d{2}$/.test(e.activityKey) ? e.activityKey : monthOf(activityDay(e));
}

const entriesOf = (history: readonly ActivityEntry[], kind: ActivityKind) => history.filter((e) => e.kind === kind);

const BY_FILTER: Record<YearFilter, number> = { care: 0, sleep: 1, shop: 2, visits: 3 };

function byDate(a: YearRow, b: YearRow): number {
  return a.on === b.on ? BY_FILTER[a.filter] - BY_FILTER[b.filter] : a.on < b.on ? -1 : 1;
}

type ProductArrival = { slug: ReviewedProductSlug; arrivedOn: SgDay; names: (string | null)[]; people: string[] };

function productArrivals(read: PillowYearRead, people: readonly HomePerson[]): ProductArrival[] {
  const out: ProductArrival[] = [];
  for (const slug of Object.keys(REVIEWED_PRODUCTS) as ReviewedProductSlug[]) {
    const product = REVIEWED_PRODUCTS[slug];
    const held = new Set(
      read.pillows.flatMap((p) => (p.tier === product.tier && p.deliveredOn && p.person ? [personKeyOf(people, p.person.sleeperId)] : [])),
    );
    const holders =
      product.productType === "bolster" ? people.filter((p) => p.bolsters.some((b) => b.arrivedOn)) : people.filter((p) => held.has(p.key));
    const days = [
      ...(product.productType === "bolster"
        ? holders.flatMap((p) => p.bolsters.flatMap((b) => (b.arrivedOn ? [b.arrivedOn] : [])))
        : read.pillows.flatMap((p) => (p.tier === product.tier && p.deliveredOn ? [p.deliveredOn] : []))),
    ].sort();
    if (days[0]) out.push({ slug, arrivedOn: days[0], names: holders.map((p) => p.name), people: holders.map((p) => p.key) });
  }
  return out;
}

function productName(slug: ReviewedProductSlug): string {
  return slug === "mpillow-premium" ? "Premium Mpillow" : slug === "mpillow-basic" ? "Basic Mpillow" : "Mbolster";
}

function productOf(arrivals: readonly ProductArrival[], slug: ReviewedProductSlug): string {
  const names = arrivals.find((a) => a.slug === slug)?.names ?? [];
  return `${names.length === 1 ? possessive(names[0]!) : "your"} ${productName(slug)}`;
}

const productPeople = (arrivals: readonly ProductArrival[], slug: ReviewedProductSlug): string[] =>
  arrivals.find((a) => a.slug === slug)?.people ?? [];

function activityRows(input: PillowYearInput, arrivals: readonly ProductArrival[]): YearRow[] {
  const { read, amounts, people } = input;
  const rows: YearRow[] = read.ticks.map((t) => {
    const covered = washPeople(read, people, t.dueOn);
    return {
      key: `tick:${t.task}:${t.dueOn}`,
      on: t.dueOn,
      until: null,
      filter: "care",
      icon: "wash",
      title: WASHED_TITLE[t.task],
      meta: pillowsLabel(namesOf(people, covered), t.pillows),
      points: earned(t.points),
      action: null,
      count: 1,
      people: covered,
    };
  });

  for (const e of entriesOf(read.history, "care_month")) {
    rows.push({
      key: `month:${e.activityKey ?? e.id}`,
      on: activityDay(e),
      until: null,
      filter: "care",
      icon: "month",
      title: `Every wash of ${e.activityKey ? monthName(e.activityKey) : "the month"} ticked`,
      meta: "Month complete",
      points: earned(e.points),
      action: null,
      count: 1,
      people: [],
    });
  }

  const sleepPaid = new Map(entriesOf(read.history, "sleep_logged").map((e) => [activityDay(e), e.points]));
  const nights = [...new Set([...(read.nights ?? []), ...sleepPaid.keys()])].sort();
  const recent = recentFrom(read.today);
  const runs: SgDay[][] = [];
  for (const night of nights) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && addDays(last, 1) === night && (last >= recent) === (night >= recent)) run.push(night);
    else runs.push([night]);
  }
  for (const run of runs) {
    const first = run[0]!;
    const last = run.at(-1)!;
    rows.push({
      key: `sleep:${first}`,
      on: first,
      until: run.length > 1 ? last : null,
      filter: "sleep",
      icon: "sleep",
      title: run.length === 1 ? "Logged a night's sleep" : `Logged ${run.length} nights of sleep`,
      meta: nightsRange(first, last, run.length),
      points: earned(run.reduce((n, night) => n + (sleepPaid.get(night) ?? 0), 0)),
      action: null,
      count: run.length,
      people: holderOnly(people),
    });
  }

  const reviewPaid = new Map(entriesOf(read.history, "review_checked").map((e) => [e.activityKey, e.points]));
  for (const p of read.reviews?.products ?? []) {
    if ((p.state !== "pending" && p.state !== "approved") || !p.reviewedAt) continue;
    const product = productName(p.slug);
    const paid = reviewPaid.get(p.productId) ?? 0;
    const waiting = p.state === "pending" && !p.pointsPaid && amounts.review > 0;
    rows.push({
      key: `review:${p.productId}`,
      on: sgtDay(p.reviewedAt),
      until: null,
      filter: "shop",
      icon: "review",
      title: `Sent a review of ${productOf(arrivals, p.slug)}`,
      meta: p.state === "pending" ? "Waiting for our check · usually within 2 days" : `Checked by our team · on the ${product} page`,
      points: waiting ? { points: amounts.review, note: "once checked" } : earned(paid),
      action: null,
      count: 1,
      people: productPeople(arrivals, p.slug),
    });
  }

  for (const e of entriesOf(read.history, "google_review_linked")) {
    rows.push({
      key: `google:${e.id}`,
      on: activityDay(e),
      until: null,
      filter: "shop",
      icon: "review",
      title: "Shared your review on Google",
      meta: null,
      points: earned(e.points),
      action: null,
      count: 1,
      people: [],
    });
  }

  const visitPaid = new Map(entriesOf(read.history, "visit_attended").map((e) => [e.activityKey ?? e.id, e]));
  const visits = new Map((read.attended ?? []).map((v) => [v.id, v]));
  for (const id of new Set([...visits.keys(), ...visitPaid.keys()])) {
    const visit = visits.get(id);
    const entry = visitPaid.get(id);
    rows.push({
      key: `visit:${id}`,
      on: visit?.on ?? sgtDay(entry!.createdAt),
      until: null,
      filter: "visits",
      icon: "visit",
      title: "Came to your re-adjustment",
      meta: visit?.product ?? null,
      points: earned(entry?.points ?? 0),
      action: null,
      count: 1,
      people: bookedFor(input.units, visit?.orderItemId ?? null),
    });
  }
  return rows;
}

function washRow(wash: Wash, input: PillowYearInput): YearRow {
  const { read, people } = input;
  const covered = washPeople(read, people, wash.dueOn);
  const who = pillowsLabel(namesOf(people, covered), wash.pillows);
  return {
    key: `wash:${wash.task}:${wash.dueOn}`,
    on: wash.dueOn,
    until: null,
    filter: "care",
    icon: "wash",
    title: wash.task === "whole" ? wholeTitle(wash.pillows) : WASH_TITLE[wash.task],
    meta: `${who} · ${WASH_EVERY[wash.task]}`,
    points: toEarn(wash.points),
    action: wash.state === "open" ? { kind: "wash", task: wash.task, dueOn: wash.dueOn } : null,
    count: 1,
    people: covered,
  };
}

function lastNightLogged(read: PillowYearRead): boolean | null {
  if (read.nights === null) return null;
  const lastNight = addDays(read.today, -1);
  return read.nights.includes(lastNight) || entriesOf(read.history, "sleep_logged").some((e) => activityDay(e) === lastNight);
}

function sleepRow(input: PillowYearInput): YearRow | null {
  const { read, amounts, links } = input;
  if (!read.pillows.length || lastNightLogged(read) !== false) return null;
  return {
    key: "log-sleep",
    on: read.today,
    until: null,
    filter: "sleep",
    icon: "sleep",
    title: "Log last night's sleep",
    meta: "Bedtime, wake time and how your pillow felt",
    points: toEarn(amounts.sleepNight),
    action: { kind: "link", label: "Log sleep", short: "Log", href: links.sleepLog },
    count: 1,
    people: holderOnly(input.people),
  };
}

function reviewRows(input: PillowYearInput, arrivals: readonly ProductArrival[]): YearRow[] {
  const { read, amounts, links } = input;
  if (!read.reviews) return [];
  return read.reviews.products.flatMap((p): YearRow[] => {
    const arrival = arrivals.find((a) => a.slug === p.slug);
    if (p.state !== "none" || !arrival || daysFrom(arrival.arrivedOn, read.today) < REVIEW_AFTER_DAYS) return [];
    const product = productName(p.slug);
    const weeks = Math.floor(daysFrom(arrival.arrivedOn, read.today) / 7);
    return [
      {
        key: `write-review:${p.productId}`,
        on: read.today,
        until: null,
        filter: "shop",
        icon: "review",
        title: `Review ${productOf(arrivals, p.slug)}`,
        meta: `Arrived ${weeks} weeks ago · shows on the ${product} page once our team has checked it`,
        points: p.pointsPaid ? null : toEarn(amounts.review),
        action: { kind: "link", label: "Write a review", short: "Write", href: links.review(p.path) },
        count: 1,
        people: productPeople(arrivals, p.slug),
      },
    ];
  });
}

function complimentaryRow(input: PillowYearInput): YearRow | null {
  const { complimentary: c, amounts, links, read, people } = input;
  if (!c || c.bookedFor || c.daysLeft < 0) return null;
  const holders = bookedFor(input.units, c.orderItemId);
  const whose = holders[0] ? possessive(people.find((p) => p.key === holders[0])?.name ?? null) : "your";
  return {
    key: "complimentary",
    on: read.today,
    until: null,
    filter: "visits",
    icon: "gift",
    title: `Book ${whose} complimentary re-adjustment`,
    meta: `For ${whose} ${c.product} · until ${dayLabel(c.freeUntil)}`,
    points: amounts.visit > 0 ? { points: amounts.visit, note: "when you attend" } : null,
    action: { kind: "link", label: "Book", short: "Book", href: bookFor(links.book, c.orderItemId) },
    count: 1,
    people: holders,
  };
}

function visitRow(input: PillowYearInput, next: MyBooking): YearRow {
  const { amounts, links } = input;
  const fee = next.feeDueAtVisit ? `fee ${formatDollarsShort(next.feeDueAtVisit)}, paid in person at your visit` : null;
  return {
    key: `booking:${next.eventId}`,
    on: sgtDay(next.startsAt),
    until: null,
    filter: "visits",
    icon: "visit",
    title: `${next.title} visit`,
    meta: [`${timeLabel(next.startsAt)}${next.locationName ? `, ${next.locationName}` : ""}`, fee].filter(Boolean).join(" · "),
    points: next.kind === "readjustment" && amounts.visit > 0 ? { points: amounts.visit, note: "when you attend" } : null,
    action: next.changeable ? { kind: "link", label: "Change", short: "Change", href: links.bookings } : null,
    count: 1,
    people: bookedFor(input.units, next.orderItemId),
  };
}

function checkupOf(pillow: Pick<HeldPillow, "tier" | "deliveredOn">, months: number, today: SgDay): SgDay | null {
  if (pillow.tier !== "premium" || !pillow.deliveredOn) return null;
  let k = 1;
  while (addMonths(pillow.deliveredOn, k * months) <= today) k++;
  return addMonths(pillow.deliveredOn, k * months);
}

export function nextCheckup(pillows: readonly Pick<HeldPillow, "tier" | "deliveredOn">[], months: number, today: SgDay): SgDay | null {
  return pillows.flatMap((p) => checkupOf(p, months, today) ?? []).sort()[0] ?? null;
}

function checkupRow(input: PillowYearInput): YearRow | null {
  const { read, amounts, links } = input;
  if (!read.checkup) return null;
  const months = read.checkup.months;
  const on = nextCheckup(read.pillows, months, read.today);
  if (!on) return null;
  const due = read.pillows.flatMap((p) => {
    const key = p.person && checkupOf(p, months, read.today) === on ? personKeyOf(input.people, p.person.sleeperId) : null;
    return key ? [key] : [];
  });
  return {
    key: `checkup:${on}`,
    on,
    until: null,
    filter: "visits",
    icon: "checkup",
    title: read.checkup.months === 12 ? "Your yearly check-up" : "Your check-up",
    meta: read.checkup.fee ? `Fee ${read.checkup.fee}, paid in person at your visit` : null,
    points: amounts.visit > 0 ? { points: amounts.visit, note: "when you attend" } : null,
    action: { kind: "link", label: "Book", short: "Book", href: links.book },
    count: 1,
    people: input.people.flatMap((p) => (due.includes(p.key) ? [p.key] : [])),
  };
}

function pendingRows(input: PillowYearInput): YearRow[] {
  const { pending, read, links } = input;
  return pending.flatMap((p): YearRow[] => {
    if (!p.releaseAt || p.points <= 0) return [];
    const on = sgtDay(p.releaseAt);
    if (on <= read.today) return [];
    return [
      {
        key: `release:${p.orderNumber ?? on}`,
        on,
        until: null,
        filter: "shop",
        icon: "points",
        title: `${p.points.toLocaleString("en-SG")} points become usable`,
        meta: p.orderNumber ? `From order ${p.orderNumber}, 30 days after delivery` : "30 days after delivery",
        points: null,
        action: { kind: "link", label: "Shop", short: "Shop", href: links.shop },
        count: 1,
        people: [],
      },
    ];
  });
}

export function buildPillowYear(input: PillowYearInput): PillowYear {
  const { read } = input;
  const today = read.today;
  const care = careInput(read, input.amounts);
  const arrivals = productArrivals(read, input.people);
  const recent = recentFrom(today);

  const activities = activityRows(input, arrivals).map((r) => (input.live ? r : { ...r, points: null }));
  const earlier = activities.filter((r) => r.on < recent).sort(byDate);
  const delivered = (read.delivered ?? []).map(
    (o): YearRow => ({
      key: `delivered:${o.number}`,
      on: o.on,
      until: null,
      filter: "shop",
      icon: "order",
      title: `Order ${o.number} arrived`,
      meta: null,
      points: null,
      action: null,
      count: 1,
      people: [],
    }),
  );
  const past = [...activities, ...delivered].filter((r) => r.on >= recent && r.on <= today).sort(byDate);

  const open = openWashes(care, today).map((w) => washRow(w, input));
  const sleep = sleepRow(input);
  const visits = input.bookings.map((b) => visitRow(input, b));
  const todayRows = [
    ...open,
    ...(sleep ? [sleep] : []),
    ...reviewRows(input, arrivals),
    ...[complimentaryRow(input)].filter((r) => r !== null),
    ...visits.filter((v) => v.on === today),
  ];

  const ahead = washDates(care, today, addDays(today, 1), addDays(today, WASHES_AHEAD_DAYS)).map((w) => washRow(w, input));
  const whole = upcomingWash(care, today, "whole");
  const wholeRow = whole && !ahead.some((r) => r.key === `wash:whole:${whole.dueOn}`) ? [washRow(whole, input)] : [];
  const future = [...ahead, ...wholeRow, ...pendingRows(input), ...visits, ...[checkupRow(input)].filter((r) => r !== null)]
    .filter((r) => r.on > today)
    .sort(byDate);
  const nearUntil = addDays(today, NEAR_DAYS);
  const upcoming = future.filter((r) => r.on <= nearUntil);
  const later = future.filter((r) => r.on > nearUntil);

  const upNextRows = [...open, ...(sleep ? [sleep] : []), ...visits];
  return {
    upNext: upNextRows[0] ?? null,
    upNextRows,
    earlier,
    earlierBy: earlierByFilter(earlier),
    past,
    today: todayRows,
    todayKnown: read.nights !== null && read.reviews !== null,
    upcoming,
    later,
    laterHeading: laterHeading(later),
    counts: countRows([...past, ...todayRows, ...upcoming, ...later]),
  };
}

export type PillowDue = { when: "today" | "now" | "next"; on: SgDay; what: string; points: number };

const DUE_ONE: Record<WashTask, string> = { sheets: "Cover sheets", case: "Pillow case", whole: "Whole pillow" };
const DUE_SOME: Record<WashTask, string> = { sheets: "sheets", case: "case", whole: "whole pillow" };

export function dueWhat(tasks: readonly WashTask[]): string {
  const order: WashTask[] = ["sheets", "case", "whole"];
  const some = order.filter((t) => tasks.includes(t));
  if (some.length === 1) return DUE_ONE[some[0]!];
  const words = some.map((t) => DUE_SOME[t]);
  return capital(`${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
}

export function personWashes(read: PillowYearRead | null, data: Pick<AccountHomeData, "points" | "visits" | "pillows">): Record<string, PillowDue> | null {
  if (!read) return null;
  const people = data.pillows?.people ?? [];
  const care = careInput(read, earnAmounts(read, data));
  const today = read.today;
  const open = openWashes(care, today);
  const ahead = washDates(care, today, addDays(today, 1), addDays(today, WASHES_AHEAD_DAYS)).filter((w) => w.state === "ahead");
  const out: Record<string, PillowDue> = {};
  for (const person of people) {
    const held = (on: SgDay) =>
      read.pillows.filter((p) => p.person && personKeyOf(people, p.person.sleeperId) === person.key && firstDueOn(p.arrivedOn, read.washDay) <= on)
        .length;
    const theirOpen = open.filter((w) => held(w.dueOn) > 0);
    const nextOn = ahead.find((w) => held(w.dueOn) > 0)?.dueOn;
    const due = theirOpen.length ? theirOpen : ahead.filter((w) => w.dueOn === nextOn);
    if (!due.length) continue;
    out[person.key] = {
      when: !theirOpen.length ? "next" : theirOpen.every((w) => w.dueOn === today) ? "today" : "now",
      on: due[0]!.dueOn,
      what: dueWhat(due.map((w) => w.task)),
      points: due.reduce((n, w) => n + care.amounts[w.task] * held(w.dueOn), 0),
    };
  }
  return out;
}

export function isEmptyYear(year: PillowYear): boolean {
  return !year.earlier.length && !year.past.length && !year.today.length && !year.upcoming.length && !year.later.length;
}


export type MonthLine = { label: string; points: number };

export type ThisMonth = {
  month: SgMonth;
  points: number;
  lines: MonthLine[];
  washes: { total: number; done: number; points: number } | null;
  bonus: { state: "offer" | "complete"; points: number } | null;
};

export function thisMonth(read: PillowYearRead, amounts: EarnAmounts): ThisMonth {
  const month = monthOf(read.today);
  const entries = read.history.filter((e) => activityMonth(e) === month);
  const sum = (kinds: readonly ActivityKind[]) => entries.filter((e) => kinds.includes(e.kind)).reduce((n, e) => n + e.points, 0);
  const nights = entries.filter((e) => e.kind === "sleep_logged").length;
  const lines: MonthLine[] = [
    { label: "Care, every pillow", points: sum(["care_done", "care_month"]) },
    { label: `Sleep, ${nights} ${nights === 1 ? "night" : "nights"} logged`, points: sum(["sleep_logged"]) },
    { label: "Visits", points: sum(["visit_attended"]) },
    { label: "Reviews", points: sum(["review_checked", "google_review_linked"]) },
  ].filter((l) => l.points > 0);

  const care = careInput(read, amounts);
  const progress = monthProgress(care, read.today, month);
  const done = washDates(care, read.today, `${month}-01`, addDays(`${month}-01`, 31)).filter(
    (w) => w.state === "done" && monthOf(w.dueOn) === month,
  );
  const paid = read.history.find((e) => e.kind === "care_month" && e.activityKey === month);
  const bonus: ThisMonth["bonus"] = paid
    ? { state: "complete", points: paid.points }
    : amounts.careMonth > 0 && progress.open + progress.ahead > 0
      ? { state: "offer", points: amounts.careMonth }
      : null;

  return {
    month,
    points: entries.reduce((n, e) => n + e.points, 0),
    lines,
    washes: progress.washes > 0 ? { total: progress.washes, done: progress.done, points: done.reduce((n, w) => n + w.points, 0) } : null,
    bonus,
  };
}

export type WayToEarn = { key: keyof EarnAmounts; title: string; meta: string; points: number };

const WAYS: Omit<WayToEarn, "points">[] = [
  { key: "careSheets", title: "Wash the cover sheets", meta: "Once a week, each pillow" },
  { key: "careCase", title: "Wash the pillow case", meta: "Once a month, each pillow" },
  { key: "careWhole", title: "Wash the whole pillow", meta: "Once a year, each pillow" },
  { key: "careMonth", title: "Tick a whole month of care", meta: "Every wash due that month" },
  { key: "sleepNight", title: "Log your sleep", meta: "Last night or the night before, up to 7 a week" },
  { key: "visit", title: "Attend a re-adjustment or check-up", meta: "Given when you attend, not when you book" },
  { key: "namePillow", title: "Tell us who a pillow is for", meta: "Each pillow or bolster" },
  { key: "review", title: "Review a pillow or bolster you bought", meta: "On mpillow.com, whatever the stars · once per product" },
  { key: "googleReview", title: "Share your review on Google", meta: "Once, whatever the stars" },
];

export function waysToEarn(amounts: EarnAmounts): WayToEarn[] {
  return WAYS.flatMap((w) => (amounts[w.key] > 0 ? [{ ...w, points: amounts[w.key] }] : []));
}

export function howPointsWork(amounts: EarnAmounts, opts: { milestones: boolean }): string[] {
  return [
    "100 points = S$1 off a shop order.",
    "Points from activities are usable at once.",
    "Order points become usable 30 days after delivery.",
    ...(opts.milestones ? ["Milestone bonuses count only points earned from orders. Points from activities don't move that bar."] : []),
    ...(amounts.review > 0 || amounts.googleReview > 0 ? ["Review points land once our team has checked the review, whatever the stars."] : []),
    "Your points stay until you use them.",
  ];
}

export type Stamp = { key: string; label: string; collected: boolean };

export const FRESH_WEEKS = 4;
export const SLEEP_WEEK_NIGHTS = 7;

export function stamps(read: PillowYearRead, pillows: Pick<NonNullable<AccountHomeData["pillows"]>, "people" | "unnamed"> | null): Stamp[] {
  const nights = new Set([...(read.nights ?? []), ...entriesOf(read.history, "sleep_logged").map(activityDay)]);
  const ticks = (task: WashTask) => read.ticks.filter((t) => t.task === task).length;
  const visits = new Set([...(read.attended ?? []).map((v) => v.id), ...entriesOf(read.history, "visit_attended").map((e) => e.activityKey ?? e.id)]);
  const units = (pillows?.people ?? []).filter((p) => p.pillow || p.bolsters.length).length;
  const unlessUnread = (stamp: Stamp, readFailed: boolean) => (readFailed && !stamp.collected ? [] : [stamp]);
  return [
    ...(pillows ? [{ key: "named", label: "Named every pillow", collected: units > 0 && !pillows.unnamed }] : []),
    ...unlessUnread({ key: "sleep-week", label: "First sleep week", collected: nights.size >= SLEEP_WEEK_NIGHTS }, read.nights === null),
    { key: "fresh-weeks", label: "Four fresh weeks", collected: ticks("sheets") >= FRESH_WEEKS },
    { key: "whole-wash", label: "First whole wash", collected: ticks("whole") > 0 },
    ...unlessUnread({ key: "checkup", label: "Check-up done", collected: visits.size > 0 }, read.attended === null),
  ];
}
