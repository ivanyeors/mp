"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import type { StrikingDistance, StrikingDistanceRow } from "@/lib/seo-metrics/striking-distance";
import { STRIKING_DAYS, STRIKING_MIN_IMPRESSIONS, STRIKING_POSITION } from "@/lib/seo-metrics/striking-distance-rule";
import { getStrikingDistance } from "./site-health-actions";
import { PanelLoadError } from "./PanelLoadError";
import { formatDay, int, plural } from "./search-health-format";

const SHOWN = 15;
const RULE = `average position ${STRIKING_POSITION.from} to ${STRIKING_POSITION.to} with at least ${STRIKING_MIN_IMPRESSIONS} impressions`;

function Rows({ rows }: { rows: StrikingDistanceRow[] }) {
  return (
    <tbody className="divide-y">
      {rows.map((r) => (
        <tr key={r.query}>
          <td className="px-2 py-1.5">
            <span className="[overflow-wrap:anywhere]">{r.query}</span>
            {r.tracked ? (
              <span className="ml-2 inline-block rounded-full border px-1.5 text-[11px] leading-4 text-muted-foreground">
                Tracked
              </span>
            ) : null}
          </td>
          <td className="px-2 py-1.5 text-right tabular-nums">{int.format(r.clicks)}</td>
          <td className="px-2 py-1.5 text-right tabular-nums">{int.format(r.impressions)}</td>
          <td className="px-2 py-1.5 text-right tabular-nums">{r.position.toFixed(1)}</td>
        </tr>
      ))}
    </tbody>
  );
}

function Head() {
  return (
    <thead className="bg-muted/60 text-muted-foreground">
      <tr>
        <th scope="col" className="px-2 py-1 text-left font-normal">Search</th>
        <th scope="col" className="w-14 px-2 py-1 text-right font-normal">Clicks</th>
        <th scope="col" className="w-16 px-2 py-1 text-right font-normal">
          <abbr title="Impressions" className="no-underline">Impr.</abbr>
        </th>
        <th scope="col" className="w-14 px-2 py-1 text-right font-normal">
          <abbr title="Average position" className="no-underline">Pos.</abbr>
        </th>
      </tr>
    </thead>
  );
}

export function StrikingDistanceView({ data }: { data: StrikingDistance }) {
  if (data.to === null) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground max-md:p-4">
        No Search Console searches stored yet. Once the daily import has stored them, the searches where we sit just off
        page one of Google show here.
      </div>
    );
  }

  const window = `${formatDay(data.from)} to ${formatDay(data.to)}`;
  if (data.rows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        No search had an {RULE} in the {STRIKING_DAYS} days from {window}.
      </div>
    );
  }

  const tracked = data.rows.filter((r) => r.tracked).length;
  const rest = data.rows.slice(SHOWN);
  return (
    <div className="space-y-3">
      <div className="text-sm">
        <span className="font-semibold tabular-nums">{plural(data.rows.length, "search", "searches")}</span>
        {tracked ? <span className="text-muted-foreground">, {int.format(tracked)} of them tracked</span> : null}
        <span className="text-muted-foreground">, most impressions first</span>
      </div>
      <div className="overflow-hidden rounded-md border">
        <table className="w-full table-fixed text-xs">
          <caption className="sr-only">Google searches close to page one, most impressions first</caption>
          <Head />
          <Rows rows={data.rows.slice(0, SHOWN)} />
        </table>
        {rest.length ? (
          <details className="border-t">
            <summary className="cursor-pointer px-2 py-1.5 text-xs text-muted-foreground active:opacity-60 max-md:py-3">
              Show {plural(rest.length, "more search", "more searches")}
            </summary>
            <table className="w-full table-fixed border-t text-xs">
              <caption className="sr-only">More Google searches close to page one</caption>
              <Head />
              <Rows rows={rest} />
            </table>
          </details>
        ) : null}
      </div>
      <div className="text-xs text-muted-foreground">
        Google searches with an {RULE}, over the {STRIKING_DAYS} days from {window} (the latest Search Console data).
        Position is weighted by impressions. These sit at the bottom of page one or on page two, where a small gain brings
        far more clicks. The Content agent reads the same list.
      </div>
    </div>
  );
}

export function StrikingDistancePanel() {
  const { data, error, reload } = useKeyedLoad("striking-distance", getStrikingDistance);
  if (error) return <PanelLoadError what="Searches close to page one" error={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40" />;
  return <StrikingDistanceView data={data} />;
}
