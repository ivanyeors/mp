export type Rating = "good" | "needs_improvement" | "poor";
export type SpeedMetric = "score" | "lcp" | "inp" | "cls";

export const SPEED_THRESHOLDS = {
  lcp: { good: 2500, poor: 4000 },
  inp: { good: 200, poor: 500 },
  cls: { good: 0.1, poor: 0.25 },
  score: { good: 0.9, poor: 0.5 },
} as const satisfies Record<SpeedMetric, { good: number; poor: number }>;

export const PAGE_SPEED_STALE_DAYS = 35;

const round = (metric: SpeedMetric, value: number) =>
  metric === "cls" ? Math.round(value * 1000) / 1000 : metric === "score" ? Math.round(value * 100) / 100 : Math.round(value);

export function rateSpeed(metric: SpeedMetric, raw: number | null): Rating | null {
  if (raw === null || !Number.isFinite(raw)) return null;
  const value = round(metric, raw);
  const { good, poor } = SPEED_THRESHOLDS[metric];
  if (metric === "score") return value >= good ? "good" : value < poor ? "poor" : "needs_improvement";
  return value <= good ? "good" : value > poor ? "poor" : "needs_improvement";
}

export type PageSpeedReportRow = {
  date: string;
  url: string;
  strategy: string;
  lab_score: number | null;
  lab_lcp_ms: number | null;
  lab_cls: number | null;
  field_lcp_ms: number | null;
  field_inp_ms: number | null;
  field_cls: number | null;
};

export type SpeedReading = {
  value: number | null;
  rating: Rating | null;
  previous: number | null;
  change: number | null;
};

export type PageSpeedPage = {
  url: string;
  date: string;
  previousDate: string | null;
  lab: { score: SpeedReading; lcp: SpeedReading; cls: SpeedReading };
  field: { lcp: SpeedReading; inp: SpeedReading; cls: SpeedReading } | null;
};

export type PageSpeedReport = { lastDate: string | null; pages: PageSpeedPage[] };

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function reading(metric: SpeedMetric, value: number | null | undefined, previous: number | null | undefined): SpeedReading {
  const now = num(value);
  const before = num(previous);
  return {
    value: now === null ? null : round(metric, now),
    rating: rateSpeed(metric, now),
    previous: before === null ? null : round(metric, before),
    change: now === null || before === null ? null : round(metric, round(metric, now) - round(metric, before)),
  };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

export function buildPageSpeedReport(rows: PageSpeedReportRow[]): PageSpeedReport {
  const mobile = rows.filter((r) => r.strategy === "mobile");
  const lastDate = mobile.map((r) => r.date).sort().at(-1) ?? null;
  const byUrl = new Map<string, PageSpeedReportRow[]>();
  for (const row of mobile) byUrl.set(row.url, [...(byUrl.get(row.url) ?? []), row]);

  const pages: PageSpeedPage[] = [];
  for (const [url, list] of byUrl) {
    const [latest, previous] = list.sort((a, b) => b.date.localeCompare(a.date));
    if (!latest || !lastDate || daysBetween(latest.date, lastDate) > PAGE_SPEED_STALE_DAYS) continue;
    const hasField = [latest.field_lcp_ms, latest.field_inp_ms, latest.field_cls].some((v) => num(v) !== null);
    pages.push({
      url,
      date: latest.date,
      previousDate: previous?.date ?? null,
      lab: {
        score: reading("score", latest.lab_score, previous?.lab_score),
        lcp: reading("lcp", latest.lab_lcp_ms, previous?.lab_lcp_ms),
        cls: reading("cls", latest.lab_cls, previous?.lab_cls),
      },
      field: hasField
        ? {
            lcp: reading("lcp", latest.field_lcp_ms, previous?.field_lcp_ms),
            inp: reading("inp", latest.field_inp_ms, previous?.field_inp_ms),
            cls: reading("cls", latest.field_cls, previous?.field_cls),
          }
        : null,
    });
  }
  return { lastDate, pages: pages.sort((a, b) => a.url.localeCompare(b.url)) };
}
