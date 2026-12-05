import { compareTotals, previousPeriod, summarize, type Delta, type Totals } from "@/lib/seo-metrics/aggregate";
import { BING_SOURCE } from "@/lib/seo-metrics/ingest-bing";
import { GSC_SOURCE } from "@/lib/seo-metrics/ingest-gsc";
import type { KeyTotals } from "@/lib/seo-metrics/queries";
import { searchHealthWindow, type SearchHealthRange } from "@/lib/seo-metrics/search-health-range";

export const BING_KEYWORD_SOURCE = "bing";
export const TOP_KEYS = 10;

export type MetricRollup = (q: {
  source: string;
  dimension: "query" | "page" | "total";
  from: string;
  to: string;
}) => Promise<KeyTotals[]>;

export type KeywordMetricReportRow = { date: string; keyword: string; source: string; impressions: number | null };

export type RankedKey = { key: string; clicks: number; impressions: number; position: number | null };

export type TrackedSearch = {
  keyword: string;
  latest: { date: string; impressions: number } | null;
  previous: { date: string; impressions: number } | null;
  weeks: { date: string; impressions: number }[];
};

export type BingVisibility = {
  range: SearchHealthRange;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  hasData: boolean;
  totals: Totals;
  previousTotals: Totals;
  deltas: Record<keyof Totals, Delta>;
  searchConsoleClicks: number;
  share: number | null;
  topQueries: RankedKey[];
  topPages: RankedKey[];
  tracked: TrackedSearch[];
};

function ranked(rows: KeyTotals[], limit = TOP_KEYS): RankedKey[] {
  return rows
    .filter((r) => r.clicks > 0 || r.impressions > 0)
    .map((r) => ({
      key: r.key,
      clicks: r.clicks,
      impressions: r.impressions,
      position: r.impressions > 0 ? r.position_sum / r.impressions : null,
    }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.key.localeCompare(b.key))
    .slice(0, limit);
}

export function trackedSearches(
  tracked: string[],
  rows: KeywordMetricReportRow[],
  window: { from: string; to: string },
): TrackedSearch[] {
  const weeks = new Map<string, { date: string; impressions: number }[]>();
  for (const row of rows) {
    if (row.source !== BING_KEYWORD_SOURCE || row.impressions === null) continue;
    if (row.date < window.from || row.date > window.to) continue;
    weeks.set(row.keyword, [...(weeks.get(row.keyword) ?? []), { date: row.date, impressions: Number(row.impressions) }]);
  }
  return [...new Set(tracked)]
    .map((keyword) => {
      const series = (weeks.get(keyword) ?? []).sort((a, b) => a.date.localeCompare(b.date));
      return { keyword, latest: series.at(-1) ?? null, previous: series.at(-2) ?? null, weeks: series };
    })
    .sort(
      (a, b) =>
        (b.latest?.impressions ?? -1) - (a.latest?.impressions ?? -1) || a.keyword.localeCompare(b.keyword),
    );
}

export async function loadBingVisibility(
  rollup: MetricRollup,
  opts: { range: SearchHealthRange; today: string; tracked: string[]; keywords: KeywordMetricReportRow[] },
): Promise<BingVisibility> {
  const { from, to } = searchHealthWindow(opts.range, opts.today);
  const previous = previousPeriod(from, to);
  const [queries, previousQueries, pages, searchConsoleTotal] = await Promise.all([
    rollup({ source: BING_SOURCE, dimension: "query", from, to }),
    rollup({ source: BING_SOURCE, dimension: "query", ...previous }),
    rollup({ source: BING_SOURCE, dimension: "page", from, to }),
    rollup({ source: GSC_SOURCE, dimension: "total", from, to }),
  ]);
  const totals = summarize(queries);
  const previousTotals = summarize(previousQueries);
  const searchConsoleClicks = searchConsoleTotal.reduce((n, r) => n + r.clicks, 0);
  const searchClicks = totals.clicks + searchConsoleClicks;

  return {
    range: opts.range,
    from,
    to,
    previousFrom: previous.from,
    previousTo: previous.to,
    hasData: queries.length + previousQueries.length + pages.length > 0,
    totals,
    previousTotals,
    deltas: compareTotals(totals, previousTotals),
    searchConsoleClicks,
    share: searchClicks > 0 ? totals.clicks / searchClicks : null,
    topQueries: ranked(queries),
    topPages: ranked(pages),
    tracked: trackedSearches(opts.tracked, opts.keywords, { from, to }),
  };
}
