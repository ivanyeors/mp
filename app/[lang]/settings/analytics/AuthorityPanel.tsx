"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { MobileList, MobileListRow } from "@/components/settings/mobile-list";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import { DR_CREDIT } from "@/lib/seo-metrics/ahrefs-dr";
import type { DrPoint } from "@/lib/seo-metrics/authority";
import type { SearchHealthRange } from "@/lib/seo-metrics/search-health-range";
import { addCompetitor, getAuthority, removeCompetitor } from "./links-actions";

export type AuthorityData = Awaited<ReturnType<typeof getAuthority>>;

const drFormat = new Intl.NumberFormat("en-SG", { maximumFractionDigits: 1 });
const changeFormat = new Intl.NumberFormat("en-SG", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const dayFormat = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "short", timeZone: "UTC" });

const formatDay = (iso: string | null) => (iso ? dayFormat.format(new Date(`${iso}T00:00:00Z`)) : "—");

export function DrCredit() {
  return (
    <a
      href={DR_CREDIT.href}
      target="_blank"
      rel="noreferrer"
      className="underline decoration-muted-foreground/40 underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {DR_CREDIT.text}
    </a>
  );
}

function DrValue({ value, className }: { value: number; className?: string }) {
  return (
    <span data-dr className={className}>
      {drFormat.format(value)}
    </span>
  );
}

function DrChange({ change }: { change: number | null }) {
  if (change === null) return <span className="text-muted-foreground">—</span>;
  const tone = change > 0 ? "text-emerald-700 dark:text-emerald-400" : change < 0 ? "text-red-700 dark:text-red-400" : "";
  return (
    <span data-dr className={tone}>
      {changeFormat.format(change)}
    </span>
  );
}

function Trend({ points }: { points: DrPoint[] }) {
  if (points.length < 2) return null;
  const w = 120;
  const h = 32;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const d = values
    .map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * w).toFixed(1)},${(2 + (1 - (v - min) / span) * (h - 4)).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden className="h-8 w-28 shrink-0 overflow-visible">
      <path d={d} fill="none" stroke="var(--chart-1)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function OwnDr({ own, changeDays }: { own: AuthorityData["own"]; changeDays: number }) {
  if (own.current === null) {
    return (
      <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        No Domain Rating yet. The daily job asks Ahrefs once a week, so the first figure for {own.domain} shows here after
        the next weekly run.
      </div>
    );
  }
  return (
    <div data-dr-credit className="space-y-1 rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">Mpillow · {own.domain}</div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <DrValue value={own.current} className="text-3xl font-semibold tabular-nums leading-none" />
        <div className="text-xs tabular-nums">
          <DrChange change={own.change} />{" "}
          <span className="text-muted-foreground">
            {own.change === null ? `no figure from ${changeDays} days earlier yet` : `in ${changeDays} days`}
          </span>
        </div>
        <Trend points={own.series} />
      </div>
      <div className="text-xs text-muted-foreground">
        <DrCredit /> · updated {formatDay(own.date)}
        {own.series.length > 1 ? ` · trend from ${formatDay(own.series[0]!.date)}` : ""}
      </div>
    </div>
  );
}

function competitorName(c: { domain: string; label: string | null }) {
  return c.label ? `${c.label} (${c.domain})` : c.domain;
}

export function AuthorityView({
  data,
  canEdit,
  loading = false,
  onChange,
}: {
  data: AuthorityData;
  canEdit: boolean;
  loading?: boolean;
  onChange: () => void;
}) {
  const [domain, setDomain] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const full = data.competitors.length >= data.maxCompetitors;

  const add = () =>
    startTransition(async () => {
      const r = await addCompetitor({ domain, label });
      if (!r.ok) return setError(r.error);
      setError(null);
      setDomain("");
      setLabel("");
      onChange();
    });
  const remove = (d: string) =>
    startTransition(async () => {
      const r = await removeCompetitor(d);
      if (!r.ok) return setError(r.error);
      setError(null);
      onChange();
    });

  const removeLabel = (c: { domain: string }) => `Stop tracking ${c.domain}`;
  const waiting = <span className="text-muted-foreground">After the next weekly run</span>;
  const overLimit = (
    <span className="text-muted-foreground">
      Not asked: over the limit of {data.maxCompetitors}, remove one to include it
    </span>
  );

  return (
    <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
      <OwnDr own={data.own} changeDays={data.changeDays} />

      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-sm font-medium">Competitors</div>
          <div className="text-xs tabular-nums text-muted-foreground">
            {data.competitors.length} of {data.maxCompetitors} tracked
          </div>
        </div>

        {data.competitors.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            {canEdit
              ? "No competitors tracked yet. Add a competitor's website below, such as their shop's address; its Domain Rating shows here after the next weekly run."
              : "No competitors tracked yet."}
          </div>
        ) : (
          <>
            <div data-dr-credit className="space-y-1 md:hidden">
              <div className="text-xs text-muted-foreground">
                Figures: <DrCredit />, change over {data.changeDays} days
              </div>
              <MobileList className="rounded-md text-xs tabular-nums">
                {data.competitors.map((c) => (
                  <MobileListRow
                    key={c.domain}
                    actions={
                      canEdit ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          disabled={pending}
                          onClick={() => remove(c.domain)}
                          aria-label={removeLabel(c)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      ) : null
                    }
                  >
                    <div className="break-words text-sm font-medium">{competitorName(c)}</div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-muted-foreground">
                      {c.overLimit ? (
                        overLimit
                      ) : c.current === null ? (
                        waiting
                      ) : (
                        <>
                          <span className="text-foreground">
                            DR <DrValue value={c.current} className="font-medium" />
                          </span>
                          <span>
                            <DrChange change={c.change} />
                          </span>
                          <span>updated {formatDay(c.date)}</span>
                        </>
                      )}
                    </div>
                  </MobileListRow>
                ))}
              </MobileList>
            </div>

            <div data-dr-credit className="hidden overflow-x-auto rounded-md border md:block">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-muted text-left">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">Competitor</th>
                    <th className="px-2 py-1.5 text-right font-medium">
                      <DrCredit />
                    </th>
                    <th className="px-2 py-1.5 text-right font-medium">Change, {data.changeDays} days</th>
                    <th className="px-2 py-1.5 font-medium">Updated</th>
                    <th className="px-2 py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {data.competitors.map((c) => (
                    <tr key={c.domain} className="border-t">
                      <td className="px-2 py-1.5">{competitorName(c)}</td>
                      {c.overLimit || c.current === null ? (
                        <td className="px-2 py-1.5 text-right" colSpan={3}>
                          {c.overLimit ? overLimit : waiting}
                        </td>
                      ) : (
                        <>
                          <td className="px-2 py-1.5 text-right">
                            <DrValue value={c.current} className="font-medium" />
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <DrChange change={c.change} />
                          </td>
                          <td className="px-2 py-1.5">{formatDay(c.date)}</td>
                        </>
                      )}
                      <td className="px-1 py-1 text-right">
                        {canEdit ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              disabled={pending}
                              onClick={() => remove(c.domain)}
                              aria-label={removeLabel(c)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {canEdit ? (
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <Input
              value={domain}
              maxLength={253}
              placeholder="Competitor's website, e.g. example.com.sg"
              onChange={(e) => setDomain(e.target.value)}
              aria-label="Competitor's website"
              disabled={full}
            />
            <Input
              value={label}
              maxLength={60}
              placeholder="Name (optional)"
              onChange={(e) => setLabel(e.target.value)}
              aria-label="Competitor's name"
              className="sm:max-w-48"
              disabled={full}
            />
            <Button type="submit" disabled={pending || full || domain.trim().length < 4}>
              Track
            </Button>
          </form>
        ) : null}
        {error ? (
          <div role="alert" className="text-xs text-destructive">
            {error}
          </div>
        ) : null}
        <div className="text-xs text-muted-foreground">
          {full
            ? `${data.maxCompetitors} is the most Ahrefs' licence allows: remove one to add another.`
            : `Up to ${data.maxCompetitors}: Ahrefs' free Domain Rating licence forbids bulk use.`}{" "}
          A new competitor&apos;s figure arrives with the next weekly run. Shown in the Admin Panel only.
        </div>
      </div>
    </div>
  );
}

export function AuthorityPanel({ range, canEdit }: { range: SearchHealthRange; canEdit: boolean }) {
  const { data, error, loading, last, reload } = useKeyedLoad(range, () => getAuthority({ range }));
  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
        Domain Rating could not load: {error}
        <Button variant="outline" size="sm" onClick={reload}>
          Try again
        </Button>
      </div>
    );
  }
  const view = data ?? last;
  if (!view) return <Skeleton className="h-40 w-full" />;
  return <AuthorityView data={view} canEdit={canEdit} loading={loading} onChange={reload} />;
}
