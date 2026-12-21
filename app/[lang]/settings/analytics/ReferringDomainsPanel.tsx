"use client";

import { useState, useTransition } from "react";
import { ExternalLink, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import { BACKLINK_SOURCE_LABELS, type BacklinkSource, type ReferringDomain } from "@/lib/seo-metrics/referring-domains";
import { SEARCH_HEALTH_RANGES, type SearchHealthRange } from "@/lib/seo-metrics/search-health-range";
import { getReferringDomains } from "./links-actions";
import { importAiReports } from "./seo-actions";

export type ReferringDomainsData = Awaited<ReturnType<typeof getReferringDomains>>;
type ImportResult = Extract<Awaited<ReturnType<typeof importAiReports>>, { ok: true }>["results"][number];

const int = new Intl.NumberFormat("en-SG");
const dayFormat = new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDay = (iso: string) => dayFormat.format(new Date(`${iso}T00:00:00Z`));

const SHORT_SOURCE: Record<BacklinkSource, string> = { bing: "Bing", gsc_csv: "Search Console", referral: "Referral visits" };
const COLLAPSED = 10;

function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return decodeURIComponent(`${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`);
  } catch {
    return url;
  }
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-1 rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{int.format(value)}</div>
    </div>
  );
}

function DomainRows<T extends ReferringDomain>({ domains, detail }: { domains: T[]; detail: (d: T) => string }) {
  const [all, setAll] = useState(false);
  const shown = all ? domains : domains.slice(0, COLLAPSED);
  return (
    <>
      <ul className="divide-y rounded-md border text-xs">
        {shown.map((d) => {
          const href = safeHref(d.sampleUrl);
          return (
            <li key={d.domain} className="flex items-center gap-2 px-2 py-1.5 max-md:py-2">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="min-w-0 break-all text-sm font-medium">{d.domain}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{detail(d)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-muted-foreground">
                  {d.sources.map((s) => (
                    <span key={s} className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-foreground">
                      {SHORT_SOURCE[s]}
                    </span>
                  ))}
                  <span className="min-w-0 truncate" title={d.sampleUrl}>
                    {shortUrl(d.sampleUrl)}
                  </span>
                </div>
              </div>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer nofollow"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:size-7"
                  aria-label={`Open the linking page on ${d.domain}`}
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
      {domains.length > COLLAPSED ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${int.format(domains.length)}`}
        </Button>
      ) : null}
    </>
  );
}

function LinksUpload({ onImported }: { onImported: () => void }) {
  const [results, setResults] = useState<ImportResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const upload = (list: FileList | null) => {
    if (!list?.length) return;
    startTransition(async () => {
      const files = await Promise.all([...list].map(async (f) => ({ name: f.name, text: await f.text() })));
      const r = await importAiReports(files);
      if (!r.ok) {
        setError(r.error);
        setResults(null);
        return;
      }
      setError(null);
      setResults(r.results);
      onImported();
    });
  };

  return (
    <div className="space-y-2 rounded-md border p-3">
      <label className="block text-xs font-medium" htmlFor="links-report-upload">
        Upload Search Console&apos;s Links export
      </label>
      <input
        id="links-report-upload"
        type="file"
        accept=".csv,text/csv"
        multiple
        disabled={pending}
        onChange={(e) => {
          upload(e.target.files);
          e.target.value = "";
        }}
        className="block w-full text-xs file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs max-md:file:min-h-11 active:file:bg-press"
      />
      <div className="text-xs text-muted-foreground">
        Search Console → Links → Export external links → Latest links or More sample links (CSV), or Top linking sites →
        More → Export. Uploading the same file again changes nothing.
      </div>
      {error ? (
        <div role="alert" className="text-xs text-destructive">
          {error}
        </div>
      ) : null}
      <div aria-live="polite" className="space-y-1">
        {pending ? <div className="text-xs text-muted-foreground">Importing…</div> : null}
        {results && !pending ? (
          <ul className="space-y-1 text-xs">
            {results.map((r) => (
              <li key={r.name} className="break-words">
                <span className="font-medium">{r.name}</span>:{" "}
                {r.ok ? (
                  <span>
                    {r.label}, {int.format(r.rows ?? 0)} links
                    {r.skipped ? `, ${int.format(r.skipped)} skipped (our own site, payment, sign-in, webmail or AI hosts, or unreadable rows)` : ""}
                  </span>
                ) : (
                  <span className="text-destructive">{r.error}</span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function ReferralProblem({ problem }: { problem: ReferringDomainsData["referralProblem"] }) {
  if (!problem) return null;
  return (
    <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span className="[overflow-wrap:anywhere]">
        The daily job that adds sites from referral visits had a problem on {formatDay(problem.day)}: {problem.note}
      </span>
    </div>
  );
}

export function ReferringDomainsView({
  data,
  canEdit,
  loading = false,
  onImported,
}: {
  data: ReferringDomainsData;
  canEdit: boolean;
  loading?: boolean;
  onImported: () => void;
}) {
  const range = SEARCH_HEALTH_RANGES.find((r) => r.value === data.range)?.label ?? "range";

  if (!data.hasData) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {canEdit
            ? "No links yet. Bing's backlinks arrive after the weekly Bing run, sites that send us visitors are added by the daily job, and Search Console's Links export can be uploaded below."
            : "No links yet. Bing's backlinks arrive after the weekly Bing run, and sites that send us visitors are added by the daily job."}
        </div>
        <ReferralProblem problem={data.referralProblem} />
        {canEdit ? <LinksUpload onImported={onImported} /> : null}
      </div>
    );
  }

  return (
    <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Linking to us" value={data.live} />
        <Stat label={`New, ${range}`} value={data.newInRange} />
        <Stat label={`Lost, ${range}`} value={data.lostInRange} />
      </div>

      <div className="space-y-1">
        <div className="overflow-hidden rounded-md border">
          <table className="w-full text-xs tabular-nums">
            <thead className="bg-muted text-left">
              <tr>
                <th className="px-2 py-1.5 font-medium">Found by</th>
                <th className="px-2 py-1.5 text-right font-medium">Linking to us</th>
                <th className="px-2 py-1.5 text-right font-medium">New</th>
              </tr>
            </thead>
            <tbody>
              {data.bySource.map((s) => (
                <tr key={s.source} className="border-t">
                  <td className="px-2 py-1.5">{BACKLINK_SOURCE_LABELS[s.source]}</td>
                  <td className="px-2 py-1.5 text-right">{int.format(s.live)}</td>
                  <td className="px-2 py-1.5 text-right">{int.format(s.newInRange)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-xs text-muted-foreground">
          A site found by several sources counts once in the totals.
          {data.latestBingPull ? ` Bing's latest weekly pull: ${formatDay(data.latestBingPull)}.` : ""}
        </div>
        <ReferralProblem problem={data.referralProblem} />
      </div>

      <div className="space-y-2">
        <div className="text-sm font-medium">New in the last {range}</div>
        {data.newDomains.length ? (
          <DomainRows domains={data.newDomains} detail={(d) => `first seen ${formatDay(d.firstSeen)}`} />
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No new linking sites in the last {range}.
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="text-sm font-medium">Lost in the last {range}</div>
        {data.lostDomains.length ? (
          <DomainRows domains={data.lostDomains} detail={(d) => `last seen ${formatDay(d.lostOn)}`} />
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No linking site lost in the last {range}.
          </div>
        )}
        <div className="text-xs text-muted-foreground">
          Only Bing keeps a full list each week, so only Bing&apos;s links can be lost: a site counts as lost once Bing has
          missed all its links for two weekly pulls ({data.lostAfterDays} days) and no other source has seen it since.
        </div>
      </div>

      {canEdit ? <LinksUpload onImported={onImported} /> : null}
    </div>
  );
}

export function ReferringDomainsPanel({ range, canEdit }: { range: SearchHealthRange; canEdit: boolean }) {
  const { data, error, loading, last, reload } = useKeyedLoad(range, () => getReferringDomains({ range }));
  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
        Referring domains could not load: {error}
        <Button variant="outline" size="sm" onClick={reload}>
          Try again
        </Button>
      </div>
    );
  }
  const view = data ?? last;
  if (!view) return <Skeleton className="h-40 w-full" />;
  return <ReferringDomainsView data={view} canEdit={canEdit} loading={loading} onImported={reload} />;
}
