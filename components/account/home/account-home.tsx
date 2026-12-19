import type { ReactNode } from "react";
import { UnnamedUnitsNote } from "@/components/account/unnamed-units-note";
import { longDay, sgtDay, sgtHour } from "@/lib/account-home/dates";
import { fillingsWarranties, type AccountHomeData } from "@/lib/account-home/tiles";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";
import { CustomisationsTile } from "./customisations-tile";
import { FitCard } from "./fit-card";
import { PillowsTile } from "./pillows-tile";
import { PointsTile, homePointsTotal } from "./points-tile";
import { SettingsRow } from "./settings-row";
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
}: {
  data: AccountHomeData;
  customer: AccountHomeCustomer;
  locale: Locale;
  now: Date;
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
  const showPillows = people.length > 0 || Boolean(pillows?.unnamed);
  const next = data.visits?.next ?? null;
  const readjustment =
    data.visits === null ? undefined : next?.kind === "readjustment" ? { on: next.startsAt, detail: next.detail } : null;
  const warranty = fillingsWarranties(people)[0] ?? null;
  const visitTiles = [data.visits, data.complimentary, data.latestOrder, warranty].filter(Boolean).length;
  const pairOnPhone = Boolean(data.complimentary) && Boolean(warranty);

  const chips: AnchorChip[] = [
    { id: "today", label: "Today" },
    ...(pillowYear ? [{ id: "earn", label: "Earn" }] : []),
    ...(careCalendar ? [{ id: "care", label: "Care" }] : []),
    ...(showPillows ? [{ id: "pillows", label: "Pillows" }] : []),
    ...(visitTiles || data.fit || data.customisations || yourReviews ? [{ id: "orders-visits", label: "Orders & visits" }] : []),
    { id: "settings", label: "Settings" },
  ];

  return (
    <div data-typography-scope="app" data-page="account-home" className="min-h-svh w-full bg-background">
      <TopBar chips={chips} pointsTotal={homePointsTotal(data.points)} initials={customer.initials} name={customer.name} links={links} />
      <main className="mx-auto flex w-full max-w-[80rem] flex-col gap-6 px-4 pb-[calc(2.5rem+var(--app-dock-clearance))] pt-5 sm:px-6 lg:gap-4 lg:pt-10">
        <section id="today" aria-labelledby="home-greeting" className={cn(SECTION, "flex flex-col gap-4 max-lg:order-1 lg:mb-4 lg:flex-row lg:items-end lg:justify-between")}>
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{longDay(now)}</p>
            <h1 id="home-greeting" className="mt-1 text-3xl font-semibold tracking-tight lg:text-4xl">
              {greeting(now, customer.firstName)}
            </h1>
            <p className="mt-2 text-muted-foreground">Your pillows, care and points, all on one page.</p>
          </div>
          <div className="empty:hidden lg:max-w-md lg:shrink-0">{upNext}</div>
        </section>

        <div className="max-lg:contents lg:grid lg:grid-cols-2 lg:items-stretch lg:gap-4">
          {showPillows ? (
            <section id="pillows" className={cn(SECTION, "flex min-w-0 flex-col gap-3 max-lg:order-2")}>
              {pillows?.unnamed ? (
                <UnnamedUnitsNote pillows={pillows.unnamed.pillows} bolsters={pillows.unnamed.bolsters} href={order(pillows.unnamed.orderNumber)} />
              ) : null}
              {people.length ? (
                <div className="flex-1">
                  <PillowsTile
                    people={people}
                    readjustment={readjustment}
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
              <div id="points" className={cn(SECTION, "max-lg:order-3")}>
                <PointsTile points={data.points} shopHref={links.shop} monthLine={pointsMonthLine} />
              </div>
            ) : null}
            <div className="empty:hidden max-lg:order-6">{sleepLog}</div>
          </div>
        </div>

        <section id="earn" className={cn(SECTION, "empty:hidden max-lg:order-4 lg:mt-8")}>
          {pillowYear}
        </section>
        <section id="care" className={cn(SECTION, "empty:hidden max-lg:order-5 lg:mt-4")}>
          {careCalendar}
        </section>

        <section id="orders-visits" aria-label="Orders & visits" className={cn(SECTION, "flex flex-col gap-4 max-lg:order-7 lg:mt-4")}>
          {visitTiles ? (
            <div className={cn("grid grid-cols-2 gap-4", VISIT_COLUMNS[visitTiles])}>
              {data.visits ? (
                <div className="col-span-2 flex max-lg:order-1 lg:col-span-1 [&>*]:flex-1">
                  <NextVisitTile visits={data.visits} links={{ bookings: links.bookings, book: to("/appointments") }} />
                </div>
              ) : null}
              {data.complimentary ? (
                <div className={cn("flex max-lg:order-2 lg:col-span-1 [&>*]:flex-1", !pairOnPhone && "col-span-2")}>
                  <ComplimentaryTile window={data.complimentary} bookHref={to("/appointments?type=readjustment")} />
                </div>
              ) : null}
              {data.latestOrder ? (
                <div className="col-span-2 flex max-lg:order-4 lg:col-span-1 [&>*]:flex-1">
                  <LatestOrderTile order={data.latestOrder} links={{ order: order(data.latestOrder.number), orders: links.orders }} />
                </div>
              ) : null}
              {warranty ? (
                <div className={cn("flex max-lg:order-3 lg:col-span-1 [&>*]:flex-1", !pairOnPhone && "col-span-2")}>
                  <WarrantyTile warranty={warranty} today={today} termsHref={to("/shipping-refund-policies")} />
                </div>
              ) : null}
            </div>
          ) : null}
          {data.fit || data.customisations ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {data.fit ? <FitCard people={data.fit.people} /> : null}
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

        <section id="settings" aria-labelledby="home-settings-title" className={cn(SECTION, "border-t pt-8 max-lg:order-8 lg:mt-8")}>
          <SettingsRow
            settings={data.settings}
            contact={customer.contact}
            names={pillows ? { names: pillows.names, manage: pillows.namesOrderNumber ? order(pillows.namesOrderNumber) : null } : null}
            washDay={washDay}
            links={{ addresses: links.addresses, signOut: links.signOut }}
          />
        </section>
      </main>
    </div>
  );
}
