import Link from "next/link";
import { CalendarDays, Check, Gift, Package, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { calendarParts, dateLabel, dayLabel, daysFrom, monthYear, shortDate, timeLabel } from "@/lib/account-home/dates";
import type { FillingsWarranty, HomeComplimentary, HomeOrder, HomeVisits, OrderStage } from "@/lib/account-home/tiles";
import { WARRANTY_YEARS } from "@/lib/account-home/tiles";
import { addDays, sgtDate } from "@/lib/readjustment/eligibility";
import { formatDollarsShort } from "@/lib/points/value";
import { cn } from "@/lib/utils";
import { PointsBadge, Tile, TileHeading, TileLink } from "./tile";

export function NextVisitTile({
  visits,
  links,
  whose = "your",
}: {
  visits: HomeVisits;
  links: { bookings: string; book: string };
  whose?: string;
}) {
  const next = visits.next;
  const earns = next?.kind === "readjustment" && visits.visitPoints > 0 ? visits.visitPoints : 0;
  if (!next) {
    return (
      <Tile name="next-visit" className="flex flex-col gap-4">
        <TileHeading icon={CalendarDays}>Next visit</TileHeading>
        <p className="text-sm text-muted-foreground">Nothing booked yet.</p>
        <div className="mt-auto">
          <Button asChild variant="outline" size="sm">
            <Link href={links.book}>Book a visit</Link>
          </Button>
        </div>
      </Tile>
    );
  }
  const day = calendarParts(next.startsAt);
  const changeUntil = addDays(sgtDate(next.startsAt), -1);
  return (
    <Tile name="next-visit" className="flex flex-col gap-4">
      <TileHeading icon={CalendarDays} aside={earns ? <PointsBadge points={earns} /> : null}>
        Next visit
      </TileHeading>
      <div className="flex items-start gap-3">
        <div className="w-14 shrink-0 overflow-hidden rounded-lg border text-center" aria-hidden="true">
          <p className="badge-brand py-0.5 text-[0.65rem] font-semibold tracking-wide">{day.month}</p>
          <p className="text-xl font-semibold leading-7">{day.day}</p>
          <p className="pb-1 text-[0.65rem] text-muted-foreground">{day.weekday}</p>
        </div>
        <div className="min-w-0">
          <h3 className="font-semibold">{next.title}</h3>
          <p className="text-sm text-muted-foreground">
            <span className="sr-only">{`${dayLabel(next.startsAt)}, `}</span>
            {[timeLabel(next.startsAt), next.locationName].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <div className="space-y-1 text-sm text-muted-foreground">
        {next.detail ? <p>{/\bM(pillow|bolster)\b/.test(next.detail) ? `For ${whose} ${next.detail}.` : `${next.detail}.`}</p> : null}
        {next.changeable ? <p>{`Change it until ${dayLabel(changeUntil)}.`}</p> : null}
        {next.feeDueAtVisit ? <p>{`Fee ${formatDollarsShort(next.feeDueAtVisit)}, paid in person at your visit.`}</p> : null}
        {earns ? (
          <p data-section="visit-points">
            <PointsBadge points={earns} suffix="when you attend" />
          </p>
        ) : null}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1">
        {next.changeable ? (
          <Button asChild variant="outline" size="sm">
            <Link href={links.bookings}>Change</Link>
          </Button>
        ) : null}
        <TileLink href={links.bookings}>All bookings</TileLink>
      </div>
    </Tile>
  );
}

function DaysRing({ left, of }: { left: number; of: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const share = of > 0 ? Math.min(Math.max(left / of, 0), 1) : 0;
  return (
    <div className="relative size-16 shrink-0">
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-muted" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${c * share} ${c}`}
          className="stroke-blue-500"
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-lg font-semibold tabular-nums">{left}</span>
        <span className="text-[0.6rem] text-muted-foreground">{left === 1 ? "day" : "days"}</span>
      </span>
    </div>
  );
}

export function ComplimentaryTile({ window: w, bookHref, name = null }: { window: HomeComplimentary; bookHref: string; name?: string | null }) {
  const visits = Math.max(w.freeVisits, 1);
  return (
    <Tile name="complimentary" className="flex flex-col gap-4">
      <TileHeading icon={Gift}>Complimentary re-adjustment</TileHeading>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <DaysRing left={w.daysLeft} of={w.windowDays} />
        <div className="min-w-0">
          {name ? <p className="font-semibold">{`${name}'s pillow`}</p> : null}
          <p className={cn("font-semibold", w.bookedFor && "max-sm:hidden", name && "text-sm font-normal text-muted-foreground")}>
            {w.bookedFor ? `${w.daysLeft} ${w.daysLeft === 1 ? "day" : "days"} left` : `1 complimentary visit until ${shortDate(w.freeUntil)}`}
          </p>
          <p className={cn("text-sm text-muted-foreground", w.bookedFor && "max-sm:font-medium max-sm:text-foreground")}>
            {`Until ${dayLabel(w.freeUntil)}`}
          </p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground max-sm:hidden">
        {`${visits === 1 ? "One" : visits} per ${w.product}, when the visit is within ${w.windowDays} days of purchase.`}
      </p>
      <p className="text-sm text-muted-foreground sm:hidden">{`Within ${w.windowDays} days of purchase.`}</p>
      <div className="mt-auto">
        {w.bookedFor ? (
          <p className="flex items-center gap-2 text-sm font-medium">
            <span className="flex size-5 items-center justify-center rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300">
              <Check className="size-3" aria-hidden="true" />
            </span>
            {`Booked for ${dayLabel(w.bookedFor)}`}
          </p>
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href={bookHref}>{name ? `Book ${name}'s visit` : "Book your visit"}</Link>
          </Button>
        )}
      </div>
    </Tile>
  );
}

const ORDER_STAGE: Record<OrderStage, string> = {
  confirmed: "Confirmed",
  processing: "Being made",
  shipped: "On its way",
  delivered: "Delivered",
};

export function LatestOrderTile({ order, links }: { order: HomeOrder; links: { order: string; orders: string } }) {
  const stage = ORDER_STAGE[order.stage];
  const dates = [order.paidAt, order.shippedAt, order.deliveredAt];
  const steps = ["Paid", "Shipped", "Delivered"].map((label, i) => ({
    label,
    at: dates[i] ?? null,
    done: dates.slice(i).some(Boolean),
  }));
  return (
    <Tile name="latest-order" className="flex flex-col gap-4">
      <TileHeading
        icon={Package}
        aside={<span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-medium text-blue-700 dark:text-blue-300">{stage}</span>}
      >
        Latest order
      </TileHeading>
      <div className="min-w-0">
        <h3 className="text-lg font-semibold tracking-tight">{order.number}</h3>
        {order.lines.map((l, i) => (
          <p key={`${i}-${l}`} className="text-sm text-muted-foreground">
            {l}
          </p>
        ))}
      </div>
      <ol className="grid grid-cols-3 gap-1 text-center" aria-label="Order progress">
        {steps.map((s, i) => (
          <li key={s.label} className="relative flex flex-col items-center gap-1">
            {i > 0 ? (
              <span
                aria-hidden="true"
                className={cn("absolute right-1/2 top-2.5 h-0.5 w-full -translate-y-1/2", s.done ? "bg-blue-500" : "bg-muted")}
              />
            ) : null}
            <span
              className={cn(
                "relative flex size-5 items-center justify-center rounded-full",
                s.done ? "bg-blue-500 text-white" : "border-2 border-muted bg-card",
              )}
            >
              {s.done ? <Check className="size-3" aria-hidden="true" /> : null}
            </span>
            <span className="text-xs font-medium">
              {s.label}
              <span className="sr-only">{s.done ? ", done" : ", not yet"}</span>
            </span>
            <span className="text-xs text-muted-foreground">{s.at ? shortDate(s.at) : "–"}</span>
          </li>
        ))}
      </ol>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3">
        <TileLink href={links.order}>Order details</TileLink>
        <TileLink href={links.orders}>All orders</TileLink>
      </div>
    </Tile>
  );
}

export function WarrantyTile({ warranty, today, termsHref }: { warranty: FillingsWarranty; today: string; termsHref: string }) {
  const span = daysFrom(warranty.arrivedOn, warranty.until);
  const gone = span > 0 ? Math.min(Math.max(daysFrom(warranty.arrivedOn, today) / span, 0), 1) : 0;
  const whose = warranty.name ? `${warranty.name}'s` : "your";
  return (
    <Tile name="warranty" className="flex flex-col gap-4">
      <TileHeading icon={ShieldCheck}>Fillings warranty</TileHeading>
      <p className="flex items-baseline gap-1.5">
        <span className="text-4xl font-semibold leading-none tabular-nums">{WARRANTY_YEARS}</span>
        <span className="text-sm text-muted-foreground">years</span>
      </p>
      <p className="text-sm text-muted-foreground max-sm:hidden">
        {`On the fillings of ${whose} ${warranty.product}. Covered until `}
        <span className="font-medium text-foreground">{dateLabel(warranty.until)}</span>.
      </p>
      <p className="text-sm text-muted-foreground sm:hidden">
        <span className="block font-medium text-foreground">{`Until ${dateLabel(warranty.until)}`}</span>
        {warranty.name ? `${warranty.name}'s ${warranty.product}` : warranty.product}
      </p>
      <div className="mt-auto space-y-1.5">
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.max(gone * 100, 2)}%` }} />
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{monthYear(warranty.arrivedOn)}</span>
          <span>{monthYear(warranty.until)}</span>
        </div>
        <TileLink href={termsHref}>Warranty terms</TileLink>
      </div>
    </Tile>
  );
}
