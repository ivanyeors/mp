"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle, Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import { getSiteHealth } from "./site-health-actions";
import { formatDay, int, pathOf, plural } from "./search-health-format";

type SiteHealth = Awaited<ReturnType<typeof getSiteHealth>>;
type Row = { key: string; main: string; title?: string; sub: string };

const SHOWN = 5;

function RowItem({ row }: { row: Row }) {
  return (
    <li className="px-2 py-1.5">
      <div className="[overflow-wrap:anywhere]" title={row.title}>
        {row.main}
      </div>
      {row.sub ? <div className="[overflow-wrap:anywhere] text-muted-foreground">{row.sub}</div> : null}
    </li>
  );
}

function RowList({ rows }: { rows: Row[] }) {
  const rest = rows.slice(SHOWN);
  return (
    <div className="rounded-md border text-xs">
      <ul className="divide-y">
        {rows.slice(0, SHOWN).map((row) => (
          <RowItem key={row.key} row={row} />
        ))}
      </ul>
      {rest.length ? (
        <details className="border-t">
          <summary className="cursor-pointer px-2 py-1.5 text-muted-foreground active:opacity-60 max-md:py-3">
            Show {plural(rest.length, "more page", "more pages")}
          </summary>
          <ul className="divide-y border-t">
            {rest.map((row) => (
              <RowItem key={row.key} row={row} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function Group({ label, count, note, rows }: { label: ReactNode; count: number; note?: string | null; rows: Row[] }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
        <span className="min-w-0 break-words">{label}</span>
        <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
          {plural(count, "page", "pages")}
          {note ? ` · ${note}` : null}
        </span>
      </div>
      <RowList rows={rows} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{int.format(value)}</div>
    </div>
  );
}

function Quiet({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{children}</div>;
}

export function SiteHealthView({ report }: { report: SiteHealth }) {
  const [copied, setCopied] = useState(false);
  const duplicatePages = report.duplicateTitles.reduce((n, g) => n + g.urls.length, 0);
  const lastCrawled = formatDay(report.lastCrawled);
  const bingWeek = formatDay(report.bing.seenOn);

  if (report.pagesChecked === 0 && report.couldNotCheck.length === 0 && report.bing.seenOn === null) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground max-md:p-4">
        No pages checked yet. Our own crawler reads every page in the sitemap once a week and lists here what it finds:
        missing titles, broken links, pages that tell search engines to stay away. It runs on the live site only, a batch
        each day, so the first results appear after its first daily run on production. Bing&apos;s own crawl report
        arrives with the first weekly pull from Bing Webmaster Tools.
      </div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report.text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <Stat label="Pages checked" value={report.pagesChecked} />
          <Stat label="With an issue" value={report.pagesWithIssues} />
          <Stat label="Sharing a title" value={duplicatePages} />
          <Stat label="Bing crawl issues" value={report.bing.pages} />
        </div>
        {report.text ? (
          <Button variant="outline" size="sm" onClick={copy}>
            {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied ? "Copied" : "Copy all issues"}
          </Button>
        ) : null}
      </div>

      <div className="space-y-3">
        <h4 className="text-sm font-semibold">Our crawl</h4>
        {report.pagesChecked === 0 ? (
          <Quiet>No page has answered our crawler yet.</Quiet>
        ) : report.groups.length === 0 ? (
          <Quiet>No issue on any page checked.</Quiet>
        ) : (
          report.groups.map((group) => {
            const since = formatDay(group.since);
            return (
              <Group
                key={group.code}
                label={group.label}
                count={group.pages.length}
                note={since ? `first seen ${since}` : null}
                rows={group.pages.map((page) => ({
                  key: page.url,
                  main: pathOf(page.url),
                  title: page.url,
                  sub: [page.detail, formatDay(page.since) ? `Since ${formatDay(page.since)}` : null].filter(Boolean).join(" · "),
                }))}
              />
            );
          })
        )}
      </div>

      {report.duplicateTitles.length ? (
        <div className="space-y-3">
          <div>
            <h4 className="text-sm font-semibold">Same title on several pages</h4>
            <div className="text-xs text-muted-foreground">
              Search engines may show only one of them. Give each page a title of its own.
            </div>
          </div>
          {report.duplicateTitles.map((group) => (
            <Group
              key={group.title.toLowerCase()}
              label={<q className="[overflow-wrap:anywhere]">{group.title}</q>}
              count={group.urls.length}
              rows={group.urls.map((url) => ({ key: url, main: pathOf(url), title: url, sub: "" }))}
            />
          ))}
        </div>
      ) : null}

      <div className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold">Bing crawl issues</h4>
          <div className="text-xs text-muted-foreground">
            {bingWeek ? `From Bing Webmaster Tools, pulled ${bingWeek}.` : "From Bing Webmaster Tools, weekly."}
          </div>
        </div>
        {report.bing.seenOn === null ? (
          <Quiet>No Bing crawl report yet. It arrives with the first weekly pull from Bing Webmaster Tools.</Quiet>
        ) : report.bing.groups.length === 0 ? (
          <Quiet>Bing reports no crawl issue.</Quiet>
        ) : (
          report.bing.groups.map((group) => (
            <Group
              key={group.issue}
              label={group.label}
              count={group.pages.length}
              rows={group.pages.map((page) => ({
                key: page.url,
                main: pathOf(page.url),
                title: page.url,
                sub: [
                  page.httpCode ? `HTTP ${page.httpCode}` : null,
                  page.inLinks !== null ? plural(page.inLinks, "link to it", "links to it") : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
              }))}
            />
          ))
        )}
      </div>

      {report.couldNotCheck.length ? (
        <details className="text-xs">
          <summary className="flex cursor-pointer items-start gap-1.5 text-amber-700 active:opacity-60 dark:text-amber-400 max-md:py-2">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              {plural(report.couldNotCheck.length, "page", "pages")} could not be checked: the crawler&apos;s request
              failed. <span className="underline underline-offset-2">Show which</span>
            </span>
          </summary>
          <ul className="mt-2 divide-y rounded-md border">
            {report.couldNotCheck.map((row) => (
              <RowItem
                key={row.url}
                row={{
                  key: row.url,
                  main: pathOf(row.url),
                  title: row.url,
                  sub: [row.error, formatDay(row.attemptedAt) ? `tried ${formatDay(row.attemptedAt)}` : null]
                    .filter(Boolean)
                    .join(" · "),
                }}
              />
            ))}
          </ul>
        </details>
      ) : null}

      <div className="text-xs text-muted-foreground">
        {lastCrawled ? `Last crawled ${lastCrawled}. ` : null}
        Our crawler reads every sitemap page once a week on the live site, one batch a day. Duplicate titles are worked
        out from the titles it found on pages that loaded. An issue clears here the next time its page is read after the
        fix.
      </div>
    </div>
  );
}

export function SiteHealthPanel() {
  const { data, error, reload } = useKeyedLoad("site-health", getSiteHealth);
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-red-700 dark:text-red-400">
        Site health could not load: {error}
        <Button variant="outline" size="sm" onClick={reload}>
          Try again
        </Button>
      </div>
    );
  }
  if (!data) return <Skeleton className="h-40" />;
  return <SiteHealthView report={data} />;
}
