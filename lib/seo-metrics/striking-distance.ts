import type { MetricRollup } from "@/lib/seo-metrics/bing-visibility";
import { addDays } from "@/lib/seo-metrics/dates";
import { GSC_SOURCE } from "@/lib/seo-metrics/ingest-gsc";
import type { KeyTotals } from "@/lib/seo-metrics/queries";
import { STRIKING_DAYS, STRIKING_MIN_IMPRESSIONS, STRIKING_POSITION } from "@/lib/seo-metrics/striking-distance-rule";

export type StrikingDistanceRow = {
  query: string;
  clicks: number;
  impressions: number;
  position: number;
  tracked: boolean;
};

export type StrikingDistance = { from: string | null; to: string | null; rows: StrikingDistanceRow[] };

export type StrikingDistanceReader = {
  newestDate(q: { source: string; dimension: "query" }): Promise<string | null>;
  rollup: MetricRollup;
};

export function strikingDistanceWindow(latest: string): { from: string; to: string } {
  return { from: addDays(latest, -(STRIKING_DAYS - 1)), to: latest };
}

export function strikingDistanceRows(totals: KeyTotals[], tracked: string[]): StrikingDistanceRow[] {
  const trackedSet = new Set(tracked);
  return totals
    .filter((t) => t.impressions >= STRIKING_MIN_IMPRESSIONS)
    .map((t) => ({
      query: t.key,
      clicks: t.clicks,
      impressions: t.impressions,
      position: t.position_sum / t.impressions,
      tracked: trackedSet.has(t.key),
    }))
    .filter((r) => r.position >= STRIKING_POSITION.from && r.position <= STRIKING_POSITION.to)
    .sort((a, b) => b.impressions - a.impressions || a.position - b.position || a.query.localeCompare(b.query));
}

export async function loadStrikingDistance(reader: StrikingDistanceReader, tracked: string[]): Promise<StrikingDistance> {
  const latest = await reader.newestDate({ source: GSC_SOURCE, dimension: "query" });
  if (!latest) return { from: null, to: null, rows: [] };
  const window = strikingDistanceWindow(latest);
  const totals = await reader.rollup({ source: GSC_SOURCE, dimension: "query", ...window });
  return { ...window, rows: strikingDistanceRows(totals, tracked) };
}
