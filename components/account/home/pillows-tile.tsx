"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BedDouble, CalendarDays, ChevronRight, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { PillowXray } from "@/components/customer-pillow/pillow-drawing";
import { Button } from "@/components/ui/button";
import { addYears, dateLabel, dayLabel, monthYear } from "@/lib/account-home/dates";
import type { HomeBolster, HomePerson, HomePillow } from "@/lib/account-home/tiles";
import { WARRANTY_YEARS } from "@/lib/account-home/tiles";
import { rowsToPillowPlacements } from "@/lib/spatial-fillings/core";
import { cn } from "@/lib/utils";

export type PillowsTileLinks = { bookings: string; book: string; care: string; terms: string };

const SECTIONS = [
  { key: "left", label: "Left side" },
  { key: "center", label: "Centre" },
  { key: "right", label: "Right side" },
] as const;

const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

function personLabel(person: Pick<HomePerson, "name">): string {
  return person.name ?? "You";
}

function arrivalLine(arrivedOn: string | null, orderNumber: string | null): string | null {
  const parts = [arrivedOn ? `Delivered ${dateLabel(arrivedOn)}` : null, orderNumber ? `Order ${orderNumber}` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function Legend({ pillow }: { pillow: HomePillow }) {
  const neckIds = new Set(pillow.view.items.filter((i) => /neck support/i.test(i.name)).map((i) => i.id));
  const rows = [
    ...SECTIONS.map((s) => ({
      label: s.label,
      count: pillow.view.placements.filter((p) => p.section === s.key && !neckIds.has(p.item_id)).length,
    })),
    { label: "Neck support", count: pillow.view.placements.filter((p) => neckIds.has(p.item_id)).length },
  ].filter((r) => r.count > 0);
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-2 sm:block">
          <dt>{r.label}</dt>
          <dd className="text-xs text-muted-foreground sm:mt-0.5">{pieces(r.count)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Warranty({ arrivedOn, product }: { arrivedOn: string | null; product: string }) {
  const until = arrivedOn ? addYears(arrivedOn, WARRANTY_YEARS) : null;
  return (
    <div className="space-y-2 rounded-xl border bg-muted/30 p-4" data-section="bolster-warranty">
      <p className="flex items-center gap-2 text-sm font-medium">
        <ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />
        {`${WARRANTY_YEARS}-year fillings warranty`}
      </p>
      <p className="text-sm text-muted-foreground">
        {until
          ? `On the fillings of this ${product}. Covered until ${dateLabel(until)}.`
          : `On the fillings of this ${product}, from the day it is delivered.`}
      </p>
      {arrivedOn && until ? (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{monthYear(arrivedOn)}</span>
          <span>{monthYear(until)}</span>
        </div>
      ) : null}
    </div>
  );
}

function BolsterRows({ bolsters, links }: { bolsters: HomeBolster[]; links: PillowsTileLinks }) {
  return (
    <ul className="space-y-2">
      {bolsters.map((b) => (
        <li key={b.key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border p-3 text-sm">
          <span className="font-medium">Mbolster</span>
          <span className="text-xs text-muted-foreground">
            {b.arrivedOn
              ? `${WARRANTY_YEARS}-year fillings warranty until ${dateLabel(addYears(b.arrivedOn, WARRANTY_YEARS))}`
              : arrivalLine(null, b.orderNumber)}
          </span>
        </li>
      ))}
      <li>
        <Link href={links.terms} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-ink md:min-h-8">
          Warranty terms
          <ChevronRight className="size-4 text-[var(--brand-ink)]" aria-hidden="true" />
        </Link>
      </li>
    </ul>
  );
}

function PillowCard({
  pillow,
  readjustmentOn,
  links,
}: {
  pillow: HomePillow;
  readjustmentOn: string | null | undefined;
  links: PillowsTileLinks;
}) {
  const placements = useMemo(() => rowsToPillowPlacements(pillow.view.placements), [pillow.view.placements]);
  const meta = arrivalLine(pillow.arrivedOn, pillow.orderNumber);
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h3 className="text-xl font-semibold tracking-tight">{pillow.product}</h3>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {pillow.view.size ? <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium">Size {pillow.view.size}</span> : null}
          {pillow.view.name ? <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium">{pillow.view.name}</span> : null}
          {meta ? <span className="text-xs text-muted-foreground">{meta}</span> : null}
        </div>
      </div>
      <figure className="space-y-2 rounded-xl border bg-muted/20 p-3" data-xray>
        <figcaption className="text-xs text-muted-foreground">X-ray · top view</figcaption>
        <PillowXray
          placements={placements}
          items={pillow.view.items}
          size={pillow.view.size}
          colorOverrides={pillow.view.colorOverrides}
          dimensionOverrides={pillow.view.dimensionOverrides}
          crossSections={false}
        />
      </figure>
      <Legend pillow={pillow} />
      {readjustmentOn !== undefined ? (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button asChild variant="outline" size="sm">
            <Link href={readjustmentOn ? links.bookings : links.book}>
              <CalendarDays aria-hidden="true" />
              {readjustmentOn ? `Re-adjustment booked · ${dayLabel(readjustmentOn)}` : "Book a re-adjustment"}
            </Link>
          </Button>
        </div>
      ) : null}
      <Link
        href={links.care}
        className="flex min-h-11 items-center gap-3 rounded-xl border p-3 text-sm transition-colors hover:bg-muted/40"
        data-section="firmness-tip"
      >
        <SlidersHorizontal className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-muted-foreground">
          <span className="font-medium text-foreground">Softer or firmer?</span> You can change the firmness yourself at home, no visit
          needed.
        </span>
        <span className="shrink-0 font-medium text-brand-ink">Show me</span>
      </Link>
    </div>
  );
}

function BolsterCard({ bolster, links }: { bolster: HomeBolster; links: PillowsTileLinks }) {
  const meta = arrivalLine(bolster.arrivedOn, bolster.orderNumber);
  return (
    <div className="space-y-4" data-section="bolster-card">
      <div className="space-y-1">
        <h3 className="text-xl font-semibold tracking-tight">Mbolster</h3>
        {meta ? <p className="text-xs text-muted-foreground">{meta}</p> : null}
      </div>
      <Warranty arrivedOn={bolster.arrivedOn} product="Mbolster" />
      <p className="text-sm text-muted-foreground">An Mbolster needs no re-adjustment visit. You can change its firmness yourself at home.</p>
      <Link href={links.terms} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-ink md:min-h-8">
        Warranty terms
        <ChevronRight className="size-4 text-[var(--brand-ink)]" aria-hidden="true" />
      </Link>
    </div>
  );
}

function Initial({ name, active }: { name: string; active?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-[0.65rem] font-semibold",
        active ? "badge-brand" : "bg-muted text-muted-foreground",
      )}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function PillowsTile({
  people,
  readjustment,
  links,
}: {
  people: HomePerson[];
  readjustment: { on: string; detail: string | null } | null | undefined;
  links: PillowsTileLinks;
}) {
  const [selected, setSelected] = useState(people[0]?.key ?? "");
  const several = people.length > 1;
  const bookedFor = (pillow: HomePillow): string | null | undefined => {
    if (readjustment === undefined) return undefined;
    if (!readjustment) return null;
    const label = pillow.view.size ? `${pillow.product} · Size ${pillow.view.size}` : pillow.product;
    return readjustment.detail === label ? readjustment.on : null;
  };
  return (
    <section
      data-tile="pillows"
      aria-labelledby="home-pillows-title"
      className="min-w-0 lg:h-full lg:rounded-2xl lg:border lg:bg-card lg:p-6"
    >
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id="home-pillows-title" className="flex items-center gap-2 text-base font-semibold lg:text-sm lg:font-medium">
          <BedDouble className="hidden size-4 text-muted-foreground lg:block" aria-hidden="true" />
          Your pillows
        </h2>
        {several ? (
          <>
            <p className="text-xs text-muted-foreground lg:hidden">{`${people.length} on this account · swipe`}</p>
            <div role="group" aria-label="Whose pillow" className="hidden items-center gap-1 rounded-full border p-1 lg:flex">
              {people.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={p.key === selected}
                  onClick={() => setSelected(p.key)}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-full px-2.5 text-sm transition-colors",
                    p.key === selected ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Initial name={personLabel(p)} active={p.key === selected} />
                  {personLabel(p)}
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
      <div className="relative mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 max-lg:-mx-4 max-lg:px-4 max-lg:scroll-px-4 sm:max-lg:-mx-6 sm:max-lg:px-6 lg:mt-5 lg:block lg:overflow-visible lg:pb-0">
        {people.map((p) => (
          <article
            key={p.key}
            data-person={p.key}
            aria-label={personLabel(p)}
            className={cn(
              "w-[85%] shrink-0 snap-start rounded-2xl border bg-card p-4 sm:w-[60%] lg:w-auto lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0",
              several && p.key !== selected && "lg:hidden",
              !several && "w-full",
            )}
          >
            {several ? (
              <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground lg:hidden">
                <Initial name={personLabel(p)} active />
                {personLabel(p)}
              </p>
            ) : null}
            {p.pillow ? (
              <div className="space-y-4">
                <PillowCard pillow={p.pillow} readjustmentOn={bookedFor(p.pillow)} links={links} />
                {p.bolsters.length ? <BolsterRows bolsters={p.bolsters} links={links} /> : null}
              </div>
            ) : p.bolsters[0] ? (
              <BolsterCard bolster={p.bolsters[0]} links={links} />
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
