"use client";

import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, TriangleAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import type { Delta } from "@/lib/seo-metrics/aggregate";
import type { RankedKey, TrackedSearch } from "@/lib/seo-metrics/bing-visibility";
import { SEARCH_HEALTH_RANGES, type SearchHealthRange } from "@/lib/seo-metrics/search-health-range";
import { getBingVisibility } from "./site-health-actions";
import { PanelLoadError } from "./PanelLoadError";
import { formatDay, int, pathOf } from "./search-health-format";

type Bing = Awaited<ReturnType<typeof getBingVisibility>>;

const pct = (v: number) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
const pos = (v: number | null) => (v === null ? "—" : v.toFixed(1));

function Change({ delta, format }: { delta: Delta; format: (v: number) => string }) {
  if (delta.value === null || delta.direction === null) {
    return <span className="text-xs text-muted-foreground">No earlier data</span>;
  }
  const Icon = delta.direction === "flat" ? Minus : delta.value > 0 ? ArrowUpRight : ArrowDownRight;
  const tone =
    delta.direction === "better"
      ? "text-emerald-700 dark:text-emerald-400"
      : delta.direction === "worse"
        ? "text-red-700 dark:text-red-400"
        : "text-muted-foreground";
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
      <Icon className={`size-3.5 ${tone}`} aria-hidden />
      <span className="whitespace-nowrap tabular-nums text-foreground">{format(delta.value)}</span>
      <span className="whitespace-nowrap">
        vs previous period
        <span className="sr-only"> ({delta.direction === "flat" ? "no change" : delta.direction})</span>
      </span>
    </span>
  );
}

const relative = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
const places = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;

function Tile({ label, hint, value, children }: { label: string; hint: string; value: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="space-y-0.5">
        {children}
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
    </div>
  );
}

function TopList({ title, keyLabel, rows, isPage }: { title: string; keyLabel: string; rows: RankedKey[]; isPage?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs font-medium">{title}</div>
      {rows.length ? (
        <div className="overflow-hidden rounded-md border">
          <table className="w-full table-fixed text-xs">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-1 text-left font-normal">{keyLabel}</th>
                <th scope="col" className="w-14 px-2 py-1 text-right font-normal">Clicks</th>
                <th scope="col" className="w-16 px-2 py-1 text-right font-normal">
                  <abbr title="Impressions" className="no-underline">Impr.</abbr>
                </th>
                <th scope="col" className="w-12 px-2 py-1 text-right font-normal">
                  <abbr title="Average position" className="no-underline">Pos.</abbr>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="px-2 py-1.5 [overflow-wrap:anywhere]" title={r.key}>{isPage ? pathOf(r.key) : r.key}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{int.format(r.clicks)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{int.format(r.impressions)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{pos(r.position)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">None this period.</div>
      )}
    </div>
  );
}

function Trend({ weeks }: { weeks: TrackedSearch["weeks"] }) {
  if (weeks.length < 2) return null;
  const w = 80;
  const h = 20;
  const max = Math.max(...weeks.map((p) => p.impressions)) || 1;
  const d = weeks
    .map((p, i) => `${i ? "L" : "M"}${((i / (weeks.length - 1)) * w).toFixed(1)},${(h - 2 - (p.impressions / max) * (h - 4)).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden className="h-5 w-16 overflow-visible sm:w-20">
      <path d={d} fill="none" stroke="var(--chart-1)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function weekChange(t: TrackedSearch): string {
  if (!t.latest || !t.previous) return "—";
  const c = t.latest.impressions - t.previous.impressions;
  return c === 0 ? "no change" : `${c > 0 ? "+" : "−"}${int.format(Math.abs(c))}`;
}

function TrackedTable({ tracked }: { tracked: TrackedSearch[] }) {
  return (
    <div className="space-y-2">
      <div>
        <h4 className="text-sm font-semibold">Tracked searches on Bing</h4>
        <div className="text-xs text-muted-foreground">
          How many times each tracked search was searched on Bing in Singapore, by week. Bing calls these
          impressions: they count searches, not times we were shown.
        </div>
      </div>
      {tracked.length === 0 ? (
        <div className="text-xs text-muted-foreground">No tracked searches. Add one under Search &amp; AI visibility above.</div>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-1 text-left font-normal">Search</th>
                <th scope="col" className="px-2 py-1 text-right font-normal">Latest week</th>
                <th scope="col" className="px-2 py-1 text-right font-normal">vs week before</th>
                <th scope="col" className="hidden px-2 py-1 text-left font-normal sm:table-cell">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {tracked.map((t) => (
                <tr key={t.keyword}>
                  <td className="px-2 py-1.5 [overflow-wrap:anywhere]">{t.keyword}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {t.latest ? (
                      <>
                        {int.format(t.latest.impressions)}
                        <span className="block whitespace-nowrap text-muted-foreground">{formatDay(t.latest.date)}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">No Bing data yet</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{weekChange(t)}</td>
                  <td className="hidden px-2 py-1.5 sm:table-cell">
                    <Trend weeks={t.weeks} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RunNote({ run }: { run: Bing["run"] }) {
  if (!run?.note) return null;
  return (
    <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span className="[overflow-wrap:anywhere]">
        The last pull from Bing {formatDay(run.ran_at) ? `(${formatDay(run.ran_at)}) ` : ""}had a problem: {run.note}
      </span>
    </div>
  );
}

export function BingView({ data, loading = false }: { data: Bing; loading?: boolean }) {
  const rangeLabel = SEARCH_HEALTH_RANGES.find((r) => r.value === data.range)?.label ?? data.range;
  const anyTracked = data.tracked.some((t) => t.latest !== null);

  if (data.lastDate === null && !anyTracked) {
    return (
      <div className="space-y-2">
        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground max-md:p-4">
          No Bing data yet. Clicks, impressions and positions on Bing arrive with the first weekly pull from Bing
          Webmaster Tools on production.
        </div>
        <RunNote run={data.run} />
      </div>
    );
  }

  return (
    <div aria-busy={loading} className={`space-y-6 transition-opacity ${loading ? "opacity-60" : ""}`}>
      {data.hasData ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Clicks from Bing" hint="From the searches Bing's report lists" value={int.format(data.totals.clicks)}>
              <Change delta={data.deltas.clicks} format={relative} />
            </Tile>
            <Tile label="Impressions" hint="Times Bing showed a result of ours" value={int.format(data.totals.impressions)}>
              <Change delta={data.deltas.impressions} format={relative} />
            </Tile>
            <Tile label="Avg position" hint="Impression-weighted; lower is better" value={pos(data.totals.position)}>
              <Change delta={data.deltas.position} format={places} />
            </Tile>
            <Tile
              label="Bing's share of search clicks"
              hint={`Bing ÷ (Bing + Google). Google had ${int.format(data.searchConsoleClicks)} in all; Bing counts only the searches its report lists`}
              value={data.share === null ? "—" : pct(data.share)}
            />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <TopList title="Top searches on Bing" keyLabel="Search" rows={data.topQueries} />
            <TopList title="Top pages on Bing" keyLabel="Page" rows={data.topPages} isPage />
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No clicks or impressions on Bing in the last {rangeLabel.toLowerCase()}.
        </div>
      )}

      <TrackedTable tracked={data.tracked} />

      <RunNote run={data.run} />
      <div className="text-xs text-muted-foreground">
        {formatDay(data.lastDate) ? `Bing data up to the week of ${formatDay(data.lastDate)}. ` : null}
        Compared with the {rangeLabel.toLowerCase()} before ({formatDay(data.previousFrom)} to {formatDay(data.previousTo)}).
        Pulled weekly from Bing Webmaster Tools, which reports by week, so the newest week can be incomplete. Bing gives
        no site total, so its figures add up the searches its report lists and can read a little low.
      </div>
    </div>
  );
}

type BingLoad = { data: Bing | null; last: Bing | null; error: string | null; loading: boolean; reload: () => void };

export function BingPanelBody({ load }: { load: BingLoad }) {
  if (load.error) return <PanelLoadError what="Bing data" error={load.error} onRetry={load.reload} />;
  const shown = load.data ?? load.last;
  if (!shown) return <Skeleton className="h-40" />;
  return <BingView data={shown} loading={load.loading} />;
}

export function BingPanel({ range }: { range: SearchHealthRange }) {
  const load = useKeyedLoad(range, () => getBingVisibility({ range }));
  return <BingPanelBody load={load} />;
}
