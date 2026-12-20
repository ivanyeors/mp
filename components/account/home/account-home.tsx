import type { ReactNode } from "react";
import { UnnamedUnitsNote } from "@/components/account/unnamed-units-note";
import { ExploreCard } from "@/components/explore/explore-card";
import { longDay, sgtDay, sgtHour } from "@/lib/account-home/dates";
import type { PillowDue } from "@/lib/account-home/pillow-year";
import { bookFor, byShowing, possessiveOf, type Showing } from "@/lib/account-home/showing";
import {
  fillingsWarranties,
  lineHolder,
  readjustmentsBooked,
  type AccountHomeData,
  type FillingsWarranty,
  type HomeComplimentary,
  type HomePerson,
  type HomeUnit,
  type HomeVisits,
} from "@/lib/account-home/tiles";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";
import { CustomisationsTile } from "./customisations-tile";
import { FitCard } from "./fit-card";
import { PillowsTile } from "./pillows-tile";
import { PointsTile, homePointsTotal } from "./points-tile";
import { SettingsRow } from "./settings-row";
import { ShowingProvider, ShowingRow, ShownFor, WholeAccountNote } from "./showing";
import { TopBar, type AnchorChip } from "./top-bar";
import { ComplimentaryTile, LatestOrderTile, NextVisitTile, WarrantyTile } from "./visit-tiles";

export type AccountHomeSlots = {
  upNext?: ReactNode;
  pointsMonthLine?: ReactNode;
  sleepLog?: ReactNode;
  pillowYear?: ReactNode;
  careCalendar?: ReactNode;
  yourReviews?: ReactNode;
  washDay?: ReactNode;
};

export type AccountHomeCustomer = { firstName: string | null; name: string; initials: string; contact: string };

const VISIT_COLUMNS = ["", "lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"] as const;

function greeting(now: Date, firstName: string | null): string {
  const hour = sgtHour(now);
  const part = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return firstName ? `${part}, ${firstName}` : part;
}

const SECTION = "scroll-mt-32 lg:scroll-mt-24";
const SECTION_SHOWING = "scroll-mt-52 lg:scroll-mt-40";

type VisitsFor = { visits: HomeVisits | null; complimentary: HomeComplimentary | null; warranty: FillingsWarranty | null };

function whoseLine(people: readonly HomePerson[], units: readonly HomeUnit[], orderItemId: string | null): HomePerson | null {
  const who = lineHolder(units, orderItemId);
  return people.find((p) => p.key === who) ?? null;
}

function visitsFor(data: AccountHomeData, people: readonly HomePerson[], units: readonly HomeUnit[], showing: Showing): VisitsFor {
  const warranties = fillingsWarranties(people);
  if (showing === null) return { visits: data.visits, complimentary: data.complimentary, warranty: warranties[0] ?? null };
  const theirs = (orderItemId: string | null) => lineHolder(units, orderItemId) === showing;
  const next = data.visits?.upcoming.find((b) => theirs(b.orderItemId)) ?? null;
  return {
    visits: data.visits ? { ...data.visits, next } : null,
    complimentary: data.complimentary && theirs(data.complimentary.orderItemId) ? data.complimentary : null,
    warranty: warranties.find((w) => w.key === showing) ?? null,
  };
}

function VisitsRow({
  row,
  data,
  people,
  units,
  today,
  links,
}: {
  row: VisitsFor;
  data: AccountHomeData;
  people: readonly HomePerson[];
  units: readonly HomeUnit[];
  today: string;
  links: { bookings: string; book: string; readjustment: string; terms: string; order: string | null; orders: string };
}) {
  const { visits, complimentary, warranty } = row;
  const count = [visits, complimentary, data.latestOrder, warranty].filter(Boolean).length;
  if (!count) return null;
  const pairOnPhone = Boolean(complimentary) && Boolean(warranty);
  const bookedFor = visits?.next ? whoseLine(people, units, visits.next.orderItemId) : null;
  const freeFor = complimentary ? whoseLine(people, units, complimentary.orderItemId) : null;
  return (
    <div className={cn("grid grid-cols-2 gap-4", VISIT_COLUMNS[count])}>
      {visits ? (
        <div className="col-span-2 flex max-lg:order-1 lg:col-span-1 [&>*]:flex-1">
          <NextVisitTile visits={visits} links={{ bookings: links.bookings, book: links.book }} whose={bookedFor ? possessiveOf(bookedFor) : "your"} />
        </div>
      ) : null}
      {complimentary ? (
        <div className={cn("flex max-lg:order-2 lg:col-span-1 [&>*]:flex-1", !pairOnPhone && "col-span-2")}>
          <ComplimentaryTile
            window={complimentary}
            bookHref={bookFor(links.readjustment, complimentary.orderItemId)}
            name={people.length > 1 ? (freeFor?.name ?? null) : null}
          />
        </div>
      ) : null}
      {data.latestOrder && links.order ? (
        <div className="col-span-2 flex max-lg:order-4 lg:col-span-1 [&>*]:flex-1">
          <LatestOrderTile order={data.latestOrder} links={{ order: links.order, orders: links.orders }} />
        </div>
      ) : null}
      {warranty ? (
        <div className={cn("flex max-lg:order-3 lg:col-span-1 [&>*]:flex-1", !pairOnPhone && "col-span-2")}>
          <WarrantyTile warranty={warranty} today={today} termsHref={links.terms} />
        </div>
      ) : null}
    </div>
  );
}

export function AccountHome({
  data,
  customer,
  locale,
  now,
  upNext,
  pointsMonthLine,
  sleepLog,
  pillowYear,
  careCalendar,
  yourReviews,
  washDay,
  pillowDue = null,
}: {
  data: AccountHomeData;
  customer: AccountHomeCustomer;
  locale: Locale;
  now: Date;
  pillowDue?: Readonly<Record<string, PillowDue>> | null;
} & AccountHomeSlots) {
  const to = (path: string) => withLocale(path, locale);
  const today = sgtDay(now);
  const links = {
    home: to("/"),
    shop: to("/shop"),
    results: to("/results"),
    orders: to("/account/orders"),
    bookings: to("/account/bookings"),
    addresses: to("/account/addresses"),
    signOut: `/auth/signout?next=${encodeURIComponent(to("/"))}`,
  };
  const order = (number: string) => to(`/account/orders/${encodeURIComponent(number)}`);

  const pillows = data.pillows;
  const people = pillows?.people ?? [];
  const units = pillows?.units ?? [];
  const showPillows = people.length > 0 || Boolean(pillows?.unnamed);
  const readjustmentOn = data.visits ? readjustmentsBooked(people, units, data.visits.readjustments) : undefined;
  const several = people.length > 1;
  const SECTION_AT = several ? SECTION_SHOWING : SECTION;
  const visitRows = several
    ? byShowing(
        people,
        (showing) => visitsFor(data, people, units, showing),
        (row) => [row.visits?.next?.eventId ?? "-", row.complimentary?.orderItemId ?? "-", row.warranty ? `${row.warranty.key}:${row.warranty.product}` : "-"].join("|"),
      )
    : [{ value: visitsFor(data, people, units, null), showing: [null] }];
  const visitTiles = [data.visits, data.complimentary, data.latestOrder, fillingsWarranties(people)[0]].filter(Boolean).length;
  const visitLinks = {
    bookings: links.bookings,
    book: to("/appointments"),
    readjustment: to("/appointments?type=readjustment"),
    terms: to("/shipping-refund-policies"),
    order: data.latestOrder ? order(data.latestOrder.number) : null,
    orders: links.orders,
  };

  const chips: AnchorChip[] = [
    { id: "today", label: "Today" },
    ...(pillowYear ? [{ id: "earn", label: "Earn" }] : []),
    ...(careCalendar ? [{ id: "care", label: "Care" }] : []),
    ...(showPillows ? [{ id: "pillows", label: "Pillows" }] : []),
    ...(visitTiles || data.fit || data.customisations || yourReviews ? [{ id: "orders-visits", label: "Orders & visits" }] : []),
    { id: "settings", label: "Settings" },
  ];

  return (
    <div data-typography-scope="app" data-page="account-home" className="min-h-svh w-full bg-background [--home-bar:6.75rem] lg:[--home-bar:4.3rem]">
      <TopBar chips={chips} pointsTotal={homePointsTotal(data.points)} initials={customer.initials} name={customer.name} links={links} />
      <ShowingProvider>
        <main className="mx-auto flex w-full max-w-[80rem] flex-col gap-6 px-4 pb-[calc(2.5rem+var(--app-dock-clearance))] pt-5 sm:px-6 lg:gap-4 lg:pt-10">
          <section
            aria-labelledby="home-greeting"
            className={cn("flex flex-col gap-4 max-lg:order-1 lg:flex-row lg:items-end lg:justify-between", several ? "max-lg:contents" : "lg:mb-4")}
          >
            <div id="today" className={cn(SECTION_AT, "min-w-0 max-lg:order-1")}>
              <p className="text-sm text-muted-foreground">{longDay(now)}</p>
              <h1 id="home-greeting" className="mt-1 text-3xl font-semibold tracking-tight lg:text-4xl">
                {greeting(now, customer.firstName)}
              </h1>
              <p className="mt-2 text-muted-foreground">Your pillows, care and points, all on one page.</p>
            </div>
            <div className="empty:hidden max-lg:order-3 lg:max-w-md lg:shrink-0">{upNext}</div>
          </section>
          {several ? (
            <>
              <ShowingRow people={people} className="max-lg:order-2 max-lg:-mt-3" />
              <WholeAccountNote className="max-lg:order-2 max-lg:-mt-5" />
            </>
          ) : null}

          <div className={cn("max-lg:contents lg:grid lg:grid-cols-2 lg:items-stretch lg:gap-4", several && "lg:mt-2")}>
            {showPillows ? (
              <section id="pillows" className={cn(SECTION_AT, "flex min-w-0 flex-col gap-3 max-lg:order-4")}>
                {pillows?.unnamed ? (
                  <UnnamedUnitsNote pillows={pillows.unnamed.pillows} bolsters={pillows.unnamed.bolsters} href={order(pillows.unnamed.orderNumber)} />
                ) : null}
                {people.length ? (
                  <div className="flex-1">
                    <PillowsTile
                      people={people}
                      readjustmentOn={readjustmentOn}
                      due={pillowDue}
                      complimentary={data.complimentary}
                      complimentaryFor={data.complimentary ? lineHolder(units, data.complimentary.orderItemId) : null}
                      links={{
                        bookings: links.bookings,
                        book: to("/appointments?type=readjustment"),
                        care: to("/mp-care"),
                        terms: to("/shipping-refund-policies"),
                      }}
                    />
                  </div>
                ) : null}
              </section>
            ) : null}
            <div className={cn("max-lg:contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4", !showPillows && "lg:col-span-2")}>
              {data.points ? (
                <div id="points" className={cn(SECTION_AT, "max-lg:order-5")}>
                  <PointsTile points={data.points} shopHref={links.shop} monthLine={pointsMonthLine} />
                </div>
              ) : null}
              <div className="empty:hidden max-lg:order-8">{sleepLog}</div>
            </div>
          </div>

          <section id="earn" className={cn(SECTION_AT, "empty:hidden max-lg:order-6 lg:mt-8")}>
            {pillowYear}
          </section>
          <section id="care" className={cn(SECTION_AT, "empty:hidden max-lg:order-7 lg:mt-4")}>
            {careCalendar}
          </section>

          <section id="orders-visits" aria-label="Orders & visits" className={cn(SECTION_AT, "flex flex-col gap-4 max-lg:order-9 lg:mt-4")}>
            {several
              ? visitRows.map(({ value, showing }) => (
                  <ShownFor key={showing.map((s) => s ?? "everyone").join(" ")} showing={showing}>
                    <VisitsRow row={value} data={data} people={people} units={units} today={today} links={visitLinks} />
                  </ShownFor>
                ))
              : visitRows.map(({ value }) => <VisitsRow key="everyone" row={value} data={data} people={people} units={units} today={today} links={visitLinks} />)}
            {data.fit || data.customisations ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {data.fit ? <FitCard people={data.fit.people} everyone={people} bookFitting={to("/appointments?type=customisation")} /> : null}
                {data.customisations ? (
                  <CustomisationsTile
                    customisations={data.customisations}
                    links={{ results: links.results, result: (id) => to(`/results/${encodeURIComponent(id)}`), design: to("/mp-config") }}
                  />
                ) : null}
              </div>
            ) : null}
            <div className="empty:hidden">{yourReviews}</div>
          </section>

          <section data-tile="explore" className="max-lg:order-10 lg:mt-4">
            <ExploreCard size="small" locale={locale} />
          </section>

          <section id="settings" aria-labelledby="home-settings-title" className={cn(SECTION_AT, "border-t pt-8 max-lg:order-11 lg:mt-8")}>
            <SettingsRow
              settings={data.settings}
              contact={customer.contact}
              names={pillows ? { names: pillows.names, manage: pillows.namesOrderNumber ? order(pillows.namesOrderNumber) : null } : null}
              washDay={washDay}
              links={{ addresses: links.addresses, signOut: links.signOut }}
            />
          </section>
        </main>
      </ShowingProvider>
    </div>
  );
}
