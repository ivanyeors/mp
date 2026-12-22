"use client";

import { useMemo, type ReactNode } from "react";
import Link from "next/link";
import { BedDouble, CalendarDays, ChevronRight, Gift, Info, ShieldCheck, SlidersHorizontal, Users } from "lucide-react";
import { PillowXray } from "@/components/customer-pillow/pillow-drawing";
import { Button } from "@/components/ui/button";
import { addYears, dateLabel, dayLabel, monthYear } from "@/lib/account-home/dates";
import type { PillowDue } from "@/lib/account-home/pillow-year";
import { bookFor, personLabel } from "@/lib/account-home/showing";
import type { HomeBolster, HomeComplimentary, HomePerson, HomePillow } from "@/lib/account-home/tiles";
import { WARRANTY_YEARS } from "@/lib/account-home/tiles";
import { rowsToPillowPlacements } from "@/lib/spatial-fillings/core";
import { isNeckSupportItem, pieceLabel } from "@/lib/spatial-fillings/filling-groups";
import { cn } from "@/lib/utils";
import { PersonAvatar, ShowEveryone, toneOf, useShowing } from "./showing";
import { PointsBadge } from "./tile";

export type PillowsTileLinks = { bookings: string; book: string; care: string; terms: string };

type Booked = Readonly<Record<string, string | null>> | undefined;

const SECTIONS = [
  { key: "left", label: "Left side" },
  { key: "center", label: "Centre" },
  { key: "right", label: "Right side" },
] as const;

const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

function arrivalLine(arrivedOn: string | null, orderNumber: string | null): string | null {
  const parts = [arrivedOn ? `Delivered ${dateLabel(arrivedOn)}` : null, orderNumber ? `Order ${orderNumber}` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function Legend({ pillow }: { pillow: HomePillow }) {
  const items = new Map(pillow.view.items.map((i) => [i.id, i]));
  const necks = new Map<string, number>();
  const neckIds = new Set<number>();
  for (const p of pillow.view.placements) {
    const item = items.get(p.item_id);
    if (!item || !isNeckSupportItem(item)) continue;
    neckIds.add(item.id);
    const label = pieceLabel(item, p.made_of_item_id == null ? null : items.get(p.made_of_item_id));
    necks.set(label, (necks.get(label) ?? 0) + 1);
  }
  const rows = [
    ...SECTIONS.map((s) => ({
      label: s.label,
      count: pillow.view.placements.filter((p) => p.section === s.key && !neckIds.has(p.item_id)).length,
    })),
    ...[...necks].map(([label, count]) => ({ label, count })),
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
              : `${WARRANTY_YEARS}-year fillings warranty, from the day it is delivered`}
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

function Xray({ pillow }: { pillow: HomePillow }) {
  const placements = useMemo(() => rowsToPillowPlacements(pillow.view.placements), [pillow.view.placements]);
  return (
    <PillowXray
      placements={placements}
      items={pillow.view.items}
      size={pillow.view.size}
      colorOverrides={pillow.view.colorOverrides}
      dimensionOverrides={pillow.view.dimensionOverrides}
      crossSections={false}
    />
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
        <Xray pillow={pillow} />
      </figure>
      <Legend pillow={pillow} />
      {readjustmentOn !== undefined ? (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button asChild variant="outline" size="sm">
            <Link href={readjustmentOn ? links.bookings : bookFor(links.book, pillow.orderItemId)}>
              <CalendarDays aria-hidden="true" />
              {readjustmentOn ? `Re-adjustment booked · ${dayLabel(readjustmentOn)}` : "Book a re-adjustment"}
            </Link>
          </Button>
        </div>
      ) : null}
      <FirmnessTip href={links.care} />
    </div>
  );
}

function FirmnessTip({ href, every = false }: { href: string; every?: boolean }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center gap-3 rounded-xl border p-3 text-sm transition-colors hover:bg-muted/40"
      data-section="firmness-tip"
    >
      <SlidersHorizontal className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-muted-foreground">
        <span className="font-medium text-foreground">Softer or firmer?</span>
        {every
          ? " Each pillow's firmness can be changed at home, no visit needed."
          : " You can change the firmness yourself at home, no visit needed."}
      </span>
      <span className="shrink-0 font-medium text-brand-ink">Show me</span>
    </Link>
  );
}

function BolsterCard({ bolsters, links }: { bolsters: HomeBolster[]; links: PillowsTileLinks }) {
  return (
    <div className="space-y-4" data-section="bolster-card">
      <h3 className="text-xl font-semibold tracking-tight">{bolsters.length === 1 ? "Mbolster" : `${bolsters.length} Mbolsters`}</h3>
      <ul className="space-y-3">
        {bolsters.map((b) => {
          const meta = arrivalLine(b.arrivedOn, b.orderNumber);
          return (
            <li key={b.key} className="space-y-2" data-bolster={b.key}>
              {meta ? <p className="text-xs text-muted-foreground">{meta}</p> : null}
              <Warranty arrivedOn={b.arrivedOn} product="Mbolster" />
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground">An Mbolster needs no re-adjustment visit. You can change its firmness yourself at home.</p>
      <Link href={links.terms} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-ink md:min-h-8">
        Warranty terms
        <ChevronRight className="size-4 text-[var(--brand-ink)]" aria-hidden="true" />
      </Link>
    </div>
  );
}

const DUE_WHEN: Record<PillowDue["when"], string> = { today: "Due today", now: "Due now", next: "Next" };

function DueBlock({ due, bolstersOnly }: { due: PillowDue | null; bolstersOnly: boolean }) {
  if (!due && !bolstersOnly) return null;
  return (
    <div data-section="pillow-due" className="flex items-center gap-3 rounded-xl border bg-muted/20 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className={cn("text-[0.65rem] font-semibold uppercase tracking-widest", due && due.when !== "next" ? "text-brand-ink" : "text-muted-foreground")}>
          {due ? (due.when === "next" ? `${DUE_WHEN.next} · ${dayLabel(due.on)}` : DUE_WHEN[due.when]) : "Care"}
        </p>
        <p className="text-sm font-medium">{due ? due.what : "No wash dates for an Mbolster"}</p>
      </div>
      {due && due.points > 0 ? <PointsBadge points={due.points} /> : null}
    </div>
  );
}

function CardLine({ icon: Icon, children }: { icon: typeof Info; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm text-muted-foreground">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function bolstersTitle(n: number): string {
  return n === 1 ? "Mbolster" : `${n} Mbolsters`;
}

function itemsLine(people: readonly HomePerson[]): string {
  const pillows = people.filter((p) => p.pillow).length;
  const bolsters = people.reduce((n, p) => n + p.bolsters.length, 0);
  return [
    pillows ? `${pillows} ${pillows === 1 ? "pillow" : "pillows"}` : null,
    bolsters ? (bolsters === 1 ? "a bolster" : `${bolsters} bolsters`) : null,
  ]
    .filter(Boolean)
    .join(" and ");
}

function PersonCard({
  person,
  tone,
  due,
  readjustmentOn,
  complimentary,
  complimentaryFor,
  links,
}: {
  person: HomePerson;
  tone: string;
  due: PillowDue | null;
  readjustmentOn: Booked;
  complimentary: HomeComplimentary | null;
  complimentaryFor: string | null;
  links: PillowsTileLinks;
}) {
  const { show } = useShowing();
  const label = personLabel(person);
  const pillow = person.pillow;
  const firstBolster = person.bolsters.find((b) => b.arrivedOn)?.arrivedOn ?? null;
  const booked = readjustmentOn ? (readjustmentOn[person.key] ?? null) : undefined;
  const free =
    pillow && complimentary && !complimentary.bookedFor && complimentary.daysLeft >= 0 && complimentaryFor === person.key
      ? complimentary
      : null;
  return (
    <article
      data-person={person.key}
      aria-label={label}
      className="flex w-[85%] shrink-0 snap-start flex-col gap-3 rounded-2xl border bg-card p-4 sm:w-[60%] lg:w-auto lg:bg-background/40"
    >
      <div className="flex items-center gap-3">
        <PersonAvatar label={label} tone={tone} className="size-9 text-sm" />
        <div className="min-w-0">
          <h3 className="font-semibold leading-tight">{label}</h3>
          <p className="truncate text-xs text-muted-foreground">
            {pillow ? [pillow.product, pillow.view.size ? `Size ${pillow.view.size}` : null].filter(Boolean).join(" · ") : bolstersTitle(person.bolsters.length)}
          </p>
        </div>
      </div>
      {pillow ? (
        <figure className="rounded-xl border bg-muted/20 p-2" data-xray>
          <figcaption className="sr-only">X-ray · top view</figcaption>
          <Xray pillow={pillow} />
        </figure>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border bg-muted/20 px-3 py-6 text-center" data-section="bolster-box">
          <span className="block h-8 w-28 rounded-full border-2 border-muted-foreground/40" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">
            {firstBolster
              ? `${WARRANTY_YEARS}-year fillings warranty until ${dateLabel(addYears(firstBolster, WARRANTY_YEARS))}`
              : `${WARRANTY_YEARS}-year fillings warranty, from the day it is delivered`}
          </p>
        </div>
      )}
      <DueBlock due={due} bolstersOnly={!pillow} />
      <ul className="space-y-2">
        {pillow ? (
          booked ? (
            <CardLine icon={CalendarDays}>
              <Link href={links.bookings} className="hover:text-foreground">{`Re-adjustment booked · ${dayLabel(booked)}`}</Link>
            </CardLine>
          ) : free ? (
            <CardLine icon={Gift}>
              {`Complimentary re-adjustment until ${dayLabel(free.freeUntil)} · `}
              <Link href={bookFor(links.book, free.orderItemId)} className="font-medium text-brand-ink">
                Book
              </Link>
            </CardLine>
          ) : booked === null ? (
            <CardLine icon={CalendarDays}>
              <Link href={bookFor(links.book, pillow.orderItemId)} className="font-medium text-brand-ink">
                Book a re-adjustment
              </Link>
            </CardLine>
          ) : null
        ) : null}
        {pillow?.tier === "basic" ? <CardLine icon={ShieldCheck}>Basic Mpillow · no long-term fillings warranty</CardLine> : null}
        {pillow?.tier === "premium" && pillow.arrivedOn ? (
          <CardLine icon={ShieldCheck}>{`Fillings warranty until ${dateLabel(addYears(pillow.arrivedOn, WARRANTY_YEARS))}`}</CardLine>
        ) : null}
        {person.bolsters.length ? <CardLine icon={Info}>{`${bolstersTitle(person.bolsters.length)} · not re-adjusted`}</CardLine> : null}
      </ul>
      <button
        type="button"
        onClick={() => show(person.key)}
        className="mt-auto inline-flex min-h-11 items-center justify-end gap-1 border-t pt-2 text-sm font-medium text-brand-ink md:min-h-9"
      >
        {person.name === null ? "Show only you" : `Show only ${person.name}`}
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </article>
  );
}

function FullCard({ person, readjustmentOn, links }: { person: HomePerson; readjustmentOn: Booked; links: PillowsTileLinks }) {
  return person.pillow ? (
    <div className="space-y-4">
      <PillowCard pillow={person.pillow} readjustmentOn={readjustmentOn ? (readjustmentOn[person.key] ?? null) : undefined} links={links} />
      {person.bolsters.length ? <BolsterRows bolsters={person.bolsters} links={links} /> : null}
    </div>
  ) : person.bolsters.length ? (
    <BolsterCard bolsters={person.bolsters} links={links} />
  ) : null;
}

function OnePillow({ person, readjustmentOn, links }: { person: HomePerson; readjustmentOn: Booked; links: PillowsTileLinks }) {
  return (
    <section data-tile="pillows" aria-labelledby="home-pillows-title" className="min-w-0 lg:h-full lg:rounded-2xl lg:border lg:bg-card lg:p-6">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id="home-pillows-title" className="flex items-center gap-2 text-base font-semibold lg:text-sm lg:font-medium">
          <BedDouble className="hidden size-4 text-muted-foreground lg:block" aria-hidden="true" />
          Your pillows
        </h2>
      </div>
      <div className="mt-3 lg:mt-5">
        <article
          data-person={person.key}
          aria-label={personLabel(person)}
          className="w-full rounded-2xl border bg-card p-4 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0"
        >
          <FullCard person={person} readjustmentOn={readjustmentOn} links={links} />
        </article>
      </div>
    </section>
  );
}

export function PillowsTile({
  people,
  readjustmentOn,
  due = null,
  complimentary = null,
  complimentaryFor = null,
  links,
}: {
  people: HomePerson[];
  readjustmentOn: Booked;
  due?: Readonly<Record<string, PillowDue>> | null;
  complimentary?: HomeComplimentary | null;
  complimentaryFor?: string | null;
  links: PillowsTileLinks;
}) {
  const { showing } = useShowing();
  const [first] = people;
  if (!first) return null;
  if (people.length === 1) return <OnePillow person={first} readjustmentOn={readjustmentOn} links={links} />;
  const chosen = people.find((p) => p.key === showing) ?? null;
  return (
    <section
      data-tile="pillows"
      data-showing={chosen?.key ?? "everyone"}
      aria-labelledby="home-pillows-title"
      className="min-w-0 lg:h-full lg:rounded-2xl lg:border lg:bg-card lg:p-6"
    >
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id="home-pillows-title" className="flex items-center gap-2 text-base font-semibold lg:text-sm lg:font-medium">
          <Users className="hidden size-4 text-muted-foreground lg:block" aria-hidden="true" />
          Who your pillows are for
        </h2>
        {chosen ? (
          <ShowEveryone />
        ) : (
          <p className="text-xs text-muted-foreground">
            <span className="lg:hidden">{`${people.length} on this account · swipe`}</span>
            <span className="max-lg:hidden">{itemsLine(people)}</span>
          </p>
        )}
      </div>
      {chosen ? (
        <article
          data-person={chosen.key}
          aria-label={personLabel(chosen)}
          className="mt-3 space-y-4 rounded-2xl border bg-card p-4 lg:mt-5 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0"
        >
          <p className="flex items-center gap-2 text-sm font-medium">
            <PersonAvatar label={personLabel(chosen)} tone={toneOf(people, chosen.key)} />
            {personLabel(chosen)}
          </p>
          <DueBlock due={due?.[chosen.key] ?? null} bolstersOnly={!chosen.pillow} />
          <FullCard person={chosen} readjustmentOn={readjustmentOn} links={links} />
        </article>
      ) : (
        <>
          <div className="relative mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 max-lg:-mx-4 max-lg:px-4 max-lg:scroll-px-4 sm:max-lg:-mx-6 sm:max-lg:px-6 lg:mt-5 lg:grid lg:grid-cols-2 lg:overflow-visible lg:pb-0">
            {people.map((p) => (
              <PersonCard
                key={p.key}
                person={p}
                tone={toneOf(people, p.key)}
                due={due?.[p.key] ?? null}
                readjustmentOn={readjustmentOn}
                complimentary={complimentary}
                complimentaryFor={complimentaryFor}
                links={links}
              />
            ))}
          </div>
          {people.some((p) => p.pillow) ? (
            <div className="mt-3 lg:mt-4">
              <FirmnessTip href={links.care} every />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
