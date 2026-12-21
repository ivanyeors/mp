"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/settings/empty-state";
import { MobileList } from "@/components/settings/mobile-list";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";
import type { StaffWork, StaffWorkDrill } from "./staff-work-panel";
import {
  DRILL_HEADING_ID,
  KIND_CHIPS,
  clampRange,
  customerText,
  drillTitle,
  latestText,
  noWorkText,
  timeText,
  whatWasDone,
  type WorkRow,
} from "./staff-work-view";

const CHIP = "inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors max-md:min-h-11 max-md:px-4";

export function chipClass(active: boolean) {
  return cn(CHIP, active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent active:bg-press");
}

export function CouldNotLoad({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      action={
        <Button variant="outline" size="sm" className="max-md:min-h-11" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      Couldn&apos;t load Staff work.
    </EmptyState>
  );
}

export function WorkRangePicker({ work }: { work: StaffWork }) {
  return (
    <DateRangePicker
      value={work.range}
      max={work.today}
      onChange={(next) => work.setRange(clampRange(next, work.range))}
      aria-label="Staff work dates"
    />
  );
}

function Times({ row }: { row: WorkRow }) {
  return (
    <ul className="space-y-1 rounded-lg border bg-muted/20 px-3 py-2 text-xs">
      {row.actions.map((action, i) => (
        <li key={i} className="flex gap-3">
          <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{timeText(action.at)}</span>
          <span>{action.label}</span>
        </li>
      ))}
    </ul>
  );
}

function RowChips({ row }: { row: WorkRow }) {
  return (
    <>
      {row.paired ? <Badge variant="outline">Paired build</Badge> : null}
      {row.reorder ? <Badge variant="outline">Reorder</Badge> : null}
    </>
  );
}

function Customer({ row, href }: { row: WorkRow; href: string | null }) {
  const name = customerText(row);
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5">
        {href ? (
          <Link href={href} className="font-semibold underline-offset-2 hover:underline">
            {name}
          </Link>
        ) : (
          <span className="font-semibold">{name}</span>
        )}
        <RowChips row={row} />
      </div>
      {row.customerEmail ? <p className="whitespace-nowrap text-xs text-muted-foreground">{row.customerEmail}</p> : null}
    </div>
  );
}

function RowsTable({ rows, did, nowMs, hrefOf }: { rows: WorkRow[]; did: string; nowMs: number; hrefOf: (row: WorkRow) => string | null }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <div className="relative hidden min-w-0 overflow-x-auto rounded-xl border md:block">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-left">
            <th scope="col" className="px-3 py-2 font-medium">
              Customer
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {did}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Status
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Latest
            </th>
            <th scope="col" className="w-20">
              <span className="sr-only">Times and link</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const href = hrefOf(row);
            const name = customerText(row);
            const shown = open.has(row.resultId);
            return (
              <Fragment key={row.resultId}>
                <tr data-result={row.resultId} className={cn("border-t align-top", !row.exists && "text-muted-foreground")}>
                  <td className="px-3 py-2">
                    <Customer row={row} href={href} />
                  </td>
                  <td className="px-3 py-2">{whatWasDone(row.actions)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{row.status}</td>
                  <td className="whitespace-nowrap px-3 py-2">{latestText(row.latestAt, nowMs)}</td>
                  <td className="px-2 py-1">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-expanded={shown}
                        aria-label={`Show times for ${name}`}
                        onClick={() => toggle(row.resultId)}
                      >
                        <ChevronDown className={cn("transition-transform", shown && "rotate-180")} aria-hidden />
                      </Button>
                      {href ? (
                        <Button asChild variant="ghost" size="icon" className="size-8">
                          <Link href={href} aria-label={`Open ${name}'s Result`}>
                            <ChevronRight aria-hidden />
                          </Link>
                        </Button>
                      ) : (
                        <span className="size-8" aria-hidden />
                      )}
                    </div>
                  </td>
                </tr>
                {shown ? (
                  <tr>
                    <td colSpan={5} className="px-3 pb-3">
                      <Times row={row} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RowsList({ rows, nowMs, hrefOf }: { rows: WorkRow[]; nowMs: number; hrefOf: (row: WorkRow) => string | null }) {
  return (
    <MobileList>
      {rows.map((row) => {
        const href = hrefOf(row);
        return (
          <li key={row.resultId} className={cn(!row.exists && "text-muted-foreground")}>
            <details className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-start gap-3 px-3 py-3 transition-colors active:bg-press [&::-webkit-details-marker]:hidden">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{customerText(row)}</span>
                    <RowChips row={row} />
                  </p>
                  {row.customerEmail ? <p className="truncate text-xs text-muted-foreground">{row.customerEmail}</p> : null}
                  <p className="text-xs">{whatWasDone(row.actions)}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.status} · {latestText(row.latestAt, nowMs)}
                  </p>
                </div>
                <ChevronDown
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <div className="space-y-2 px-3 pb-3">
                <Times row={row} />
                {href ? (
                  <Button asChild variant="outline" className="min-h-11 w-full">
                    <Link href={href}>Open Result</Link>
                  </Button>
                ) : null}
              </div>
            </details>
          </li>
        );
      })}
    </MobileList>
  );
}

export function StaffWorkProfile({ work, drill, nowMs }: { work: StaffWork; drill: StaffWorkDrill; nowMs: number }) {
  const locale = getLocaleFromPathname(usePathname() ?? "/") ?? DEFAULT_LOCALE;
  const { who, kind, page, status, more } = drill;
  const title = drillTitle(who);
  const hrefOf = (row: WorkRow) => (row.exists ? withLocale(`/settings/results/${row.resultId}`, locale) : null);

  let body;
  if (status === "error") body = <CouldNotLoad onRetry={work.retryDrill} />;
  else if (!page)
    body = (
      <div className="space-y-2">
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
      </div>
    );
  else if (page.total === 0)
    body = (
      <EmptyState
        action={
          kind === "all" ? undefined : (
            <Button variant="outline" size="sm" className="max-md:min-h-11" onClick={() => work.setKind("all")}>
              Show all work
            </Button>
          )
        }
      >
        {noWorkText(title.subject, kind)}
      </EmptyState>
    );
  else
    body = (
      <div className="space-y-3">
        <div className={cn("space-y-3 transition-opacity", status === "loading" && "opacity-60")}>
          <RowsTable rows={page.rows} did={title.did} nowMs={nowMs} hrefOf={hrefOf} />
          <RowsList rows={page.rows} nowMs={nowMs} hrefOf={hrefOf} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            Showing {page.rows.length} of {page.total}
          </span>
          {page.nextCursor ? (
            <Button variant="outline" size="sm" className="max-md:min-h-11" disabled={status === "loading" || more === "loading"} onClick={work.loadMore}>
              Load more
            </Button>
          ) : null}
        </div>
        {more === "error" ? <CouldNotLoad onRetry={work.loadMore} /> : null}
      </div>
    );

  return (
    <section aria-labelledby={DRILL_HEADING_ID} aria-busy={status === "loading" || more === "loading"} className="space-y-4">
      <Button variant="ghost" size="sm" className="-ml-2 max-md:min-h-11" onClick={work.back}>
        <ArrowLeft aria-hidden /> Staff work
      </Button>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id={DRILL_HEADING_ID} tabIndex={-1} className="break-words text-base font-semibold outline-none">
              {title.heading}
            </h3>
            {who.archived ? <Badge variant="outline">Archived</Badge> : null}
          </div>
          <p className="break-words text-sm text-muted-foreground">{title.sub}</p>
        </div>
        <WorkRangePicker work={work} />
      </div>
      {page ? (
        <div role="group" aria-label="Kind of work" className="flex flex-wrap gap-2">
          {KIND_CHIPS.map((chip) => (
            <button
              key={chip.kind}
              type="button"
              aria-pressed={kind === chip.kind}
              className={chipClass(kind === chip.kind)}
              onClick={() => work.setKind(chip.kind)}
            >
              {chip.label} {page.counts[chip.kind]}
            </button>
          ))}
        </div>
      ) : null}
      {body}
    </section>
  );
}
