"use client";

import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import {
  SPEED_THRESHOLDS as T,
  type PageSpeedPage,
  type Rating,
  type SpeedMetric,
  type SpeedReading,
} from "@/lib/seo-metrics/page-speed-report";
import { getPageSpeed } from "./site-health-actions";
import { PanelLoadError } from "./PanelLoadError";
import { formatDay, int, pathOf } from "./search-health-format";

type PageSpeed = Awaited<ReturnType<typeof getPageSpeed>>;

const RATING = {
  good: { text: "Good", tone: "text-emerald-700 dark:text-emerald-400", Icon: CircleCheck },
  needs_improvement: { text: "Needs improvement", tone: "text-amber-700 dark:text-amber-400", Icon: TriangleAlert },
  poor: { text: "Poor", tone: "text-red-700 dark:text-red-400", Icon: CircleX },
} satisfies Record<Rating, unknown>;

const NO_CHROME_TRAFFIC = "Not enough Chrome traffic";

const seconds = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${int.format(Math.round(ms))} ms`);
const cls = (v: number) => v.toFixed(3).replace(/\.?0+$/, "") || "0";

const FORMAT: Record<SpeedMetric, (v: number) => string> = {
  score: (v) => String(Math.round(v * 100)),
  lcp: seconds,
  inp: (v) => `${int.format(Math.round(v))} ms`,
  cls,
};

const CHANGE: Record<SpeedMetric, (change: number) => string> = {
  score: (c) => {
    const points = Math.abs(Math.round(c * 100));
    return `${points} ${points === 1 ? "point" : "points"} ${c > 0 ? "higher" : "lower"}`;
  },
  lcp: (c) => `${seconds(Math.abs(c))} ${c < 0 ? "faster" : "slower"}`,
  inp: (c) => `${int.format(Math.abs(Math.round(c)))} ms ${c < 0 ? "faster" : "slower"}`,
  cls: (c) => `${cls(Math.abs(c))} ${c < 0 ? "less shift" : "more shift"}`,
};

const better = (metric: SpeedMetric, change: number) => (metric === "score" ? change > 0 : change < 0);

const LABEL: Record<SpeedMetric, string> = {
  score: "Score",
  lcp: "LCP",
  inp: "INP",
  cls: "CLS",
};

function RatingText({ rating }: { rating: Rating }) {
  const { text, tone, Icon } = RATING[rating];
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${tone}`}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {text}
    </span>
  );
}

function Reading({
  metric,
  reading,
  from,
  showLabel,
}: {
  metric: SpeedMetric;
  reading: SpeedReading;
  from: "lab" | "field";
  showLabel?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-0.5 text-xs">
      {showLabel ? <div className="text-muted-foreground">{LABEL[metric]}</div> : null}
      {reading.value === null ? (
        from === "field" ? (
          <div className="text-muted-foreground">{NO_CHROME_TRAFFIC}</div>
        ) : (
          <div className="text-sm text-muted-foreground">
            <span aria-hidden>—</span>
            <span className="sr-only">No lab reading</span>
          </div>
        )
      ) : (
        <>
          <div className="text-sm font-semibold tabular-nums">{FORMAT[metric](reading.value)}</div>
          {reading.rating ? <RatingText rating={reading.rating} /> : null}
          <div
            className={`tabular-nums ${
              reading.change === null || reading.change === 0
                ? "text-muted-foreground"
                : better(metric, reading.change)
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-red-700 dark:text-red-400"
            }`}
          >
            {reading.change === null ? "No earlier run" : reading.change === 0 ? "No change" : CHANGE[metric](reading.change)}
          </div>
        </>
      )}
    </div>
  );
}

function PageName({ page }: { page: PageSpeedPage }) {
  const previous = formatDay(page.previousDate);
  return (
    <div className="min-w-0">
      <div className="font-medium [overflow-wrap:anywhere]" title={page.url}>
        {pathOf(page.url)}
      </div>
      <div className="text-xs font-normal text-muted-foreground">
        {formatDay(page.date)}
        {previous ? ` · vs ${previous}` : null}
      </div>
    </div>
  );
}

const NO_FIELD = "Not enough Chrome traffic for Google to report real users' numbers on this page yet.";

function PageTable({ pages }: { pages: PageSpeedPage[] }) {
  return (
    <div className="hidden overflow-x-auto rounded-md border md:block">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">PageSpeed on a phone for each key page, lab test and real Chrome users</caption>
        <thead className="bg-muted/60 text-xs">
          <tr>
            <th rowSpan={2} scope="col" className="w-48 px-3 py-2 align-bottom font-medium">
              Page
            </th>
            <th colSpan={3} scope="colgroup" className="border-l px-3 pt-2 font-medium">
              Lab test
              <span className="block font-normal text-muted-foreground">Lighthouse on a simulated phone</span>
            </th>
            <th colSpan={3} scope="colgroup" className="border-l px-3 pt-2 font-medium">
              Real Chrome users
              <span className="block font-normal text-muted-foreground">75th percentile, last 28 days</span>
            </th>
          </tr>
          <tr className="text-muted-foreground">
            <th scope="col" className="border-l px-3 pb-2 font-normal">Score</th>
            <th scope="col" className="px-3 pb-2 font-normal">LCP</th>
            <th scope="col" className="px-3 pb-2 font-normal">CLS</th>
            <th scope="col" className="border-l px-3 pb-2 font-normal">LCP</th>
            <th scope="col" className="px-3 pb-2 font-normal">INP</th>
            <th scope="col" className="px-3 pb-2 font-normal">CLS</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {pages.map((page) => (
            <tr key={page.url} className="align-top">
              <th scope="row" className="px-3 py-2 font-normal">
                <PageName page={page} />
              </th>
              <td className="border-l px-3 py-2"><Reading from="lab" metric="score" reading={page.lab.score} /></td>
              <td className="px-3 py-2"><Reading from="lab" metric="lcp" reading={page.lab.lcp} /></td>
              <td className="px-3 py-2"><Reading from="lab" metric="cls" reading={page.lab.cls} /></td>
              {page.field ? (
                <>
                  <td className="border-l px-3 py-2"><Reading from="field" metric="lcp" reading={page.field.lcp} /></td>
                  <td className="px-3 py-2"><Reading from="field" metric="inp" reading={page.field.inp} /></td>
                  <td className="px-3 py-2"><Reading from="field" metric="cls" reading={page.field.cls} /></td>
                </>
              ) : (
                <td colSpan={3} className="border-l px-3 py-2 text-xs text-muted-foreground">
                  {NO_FIELD}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PageCards({ pages }: { pages: PageSpeedPage[] }) {
  return (
    <ul className="space-y-3 md:hidden">
      {pages.map((page) => (
        <li key={page.url} className="space-y-3 rounded-md border p-3 text-sm">
          <PageName page={page} />
          <div className="space-y-1.5">
            <div className="text-xs font-medium">
              Lab test <span className="font-normal text-muted-foreground">· simulated phone</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Reading from="lab" metric="score" reading={page.lab.score} showLabel />
              <Reading from="lab" metric="lcp" reading={page.lab.lcp} showLabel />
              <Reading from="lab" metric="cls" reading={page.lab.cls} showLabel />
            </div>
          </div>
          <div className="space-y-1.5 border-t pt-3">
            <div className="text-xs font-medium">
              Real Chrome users <span className="font-normal text-muted-foreground">· last 28 days</span>
            </div>
            {page.field ? (
              <div className="grid grid-cols-3 gap-2">
                <Reading from="field" metric="lcp" reading={page.field.lcp} showLabel />
                <Reading from="field" metric="inp" reading={page.field.inp} showLabel />
                <Reading from="field" metric="cls" reading={page.field.cls} showLabel />
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">{NO_FIELD}</div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function RunNote({ run }: { run: PageSpeed["run"] }) {
  if (!run?.note) return null;
  return (
    <div className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span className="[overflow-wrap:anywhere]">
        The last run {formatDay(run.ran_at) ? `(${formatDay(run.ran_at)}) ` : ""}had a problem: {run.note}
      </span>
    </div>
  );
}

export function PageSpeedView({ report }: { report: PageSpeed }) {
  if (report.pages.length === 0) {
    return (
      <div className="space-y-2">
        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground max-md:p-4">
          No PageSpeed results yet. Google PageSpeed Insights measures five key pages on a phone once a week; the first
          results appear after the next weekly run on production.
        </div>
        <RunNote run={report.run} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <PageTable pages={report.pages} />
      <PageCards pages={report.pages} />
      <RunNote run={report.run} />
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>
          <strong className="font-medium text-foreground">LCP</strong> is how long the main content takes to appear,{" "}
          <strong className="font-medium text-foreground">INP</strong> how quickly the page responds to a tap, and{" "}
          <strong className="font-medium text-foreground">CLS</strong> how much the layout jumps. A lab test cannot
          tap, so INP comes from real Chrome users only.
        </p>
        <p>
          Ratings follow web.dev. Good: LCP up to {T.lcp.good / 1000} s, INP up to {T.inp.good} ms, CLS up to{" "}
          {T.cls.good}, score {Math.round(T.score.good * 100)} or more. Poor: LCP over {T.lcp.poor / 1000} s, INP over {T.inp.poor} ms,
          CLS over {T.cls.poor}, score under {Math.round(T.score.poor * 100)}. Measured weekly.
        </p>
      </div>
    </div>
  );
}

export function PageSpeedPanel() {
  const { data, error, reload } = useKeyedLoad("page-speed", getPageSpeed);
  if (error) return <PanelLoadError what="PageSpeed" error={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40" />;
  return <PageSpeedView report={data} />;
}
