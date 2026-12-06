import { describe, expect, it } from "vitest";
import {
  loadBingVisibility,
  trackedSearches,
  type KeywordMetricReportRow,
  type MetricRollup,
} from "@/lib/seo-metrics/bing-visibility";
import type { KeyTotals } from "@/lib/seo-metrics/queries";

type DailyRow = KeyTotals & { date: string; source: string; dimension: string };

const TODAY = "2026-12-05";

function rollupOver(rows: DailyRow[]): MetricRollup {
  return async ({ source, dimension, from, to }) => {
    const sums = new Map<string, KeyTotals>();
    for (const r of rows) {
      if (r.source !== source || r.dimension !== dimension || r.date < from || r.date > to) continue;
      const s = sums.get(r.key) ?? { key: r.key, clicks: 0, impressions: 0, position_sum: 0 };
      s.clicks += r.clicks;
      s.impressions += r.impressions;
      s.position_sum += r.position_sum;
      sums.set(r.key, s);
    }
    return [...sums.values()];
  };
}

const bing = (date: string, key: string, clicks: number, impressions: number, position: number, dimension = "query"): DailyRow => ({
  date,
  source: "bing_web",
  dimension,
  key,
  clicks,
  impressions,
  position_sum: position * impressions,
});
const gsc = (date: string, key: string, clicks: number, dimension = "query"): DailyRow => ({
  date,
  source: "gsc_web",
  dimension,
  key,
  clicks,
  impressions: clicks * 20,
  position_sum: clicks * 20 * 5,
});

const load = (rows: DailyRow[], keywords: KeywordMetricReportRow[] = [], tracked: string[] = []) =>
  loadBingVisibility(rollupOver(rows), { range: "28d", today: TODAY, tracked, keywords });

describe("Bing visibility", () => {
  it("weights position by impressions across queries", async () => {
    const v = await load([
      bing("2026-11-23", "pillow singapore", 8, 100, 2),
      bing("2026-11-30", "cervical pillow", 1, 10, 20),
    ]);
    expect(v.totals.clicks).toBe(9);
    expect(v.totals.impressions).toBe(110);
    expect(v.totals.position).toBeCloseTo((2 * 100 + 20 * 10) / 110, 10);
    expect(v.totals.position).not.toBeCloseTo((2 + 20) / 2, 1);
  });

  it("compares against the previous period of equal length, edges included", async () => {
    const v = await load([
      bing("2026-11-08", "a", 30, 300, 5),
      bing("2026-12-05", "a", 10, 100, 5),
      bing("2026-11-07", "a", 15, 200, 8),
      bing("2026-10-11", "a", 5, 100, 8),
      bing("2026-10-10", "a", 999, 9999, 1),
    ]);
    expect([v.from, v.to, v.previousFrom, v.previousTo]).toEqual(["2026-11-08", "2026-12-05", "2026-10-11", "2026-11-07"]);
    expect(v.totals.clicks).toBe(40);
    expect(v.previousTotals.clicks).toBe(20);
    expect(v.deltas.clicks.value).toBeCloseTo(1);
    expect(v.deltas.clicks.direction).toBe("better");
    expect(v.previousTotals.position).toBeCloseTo(8);
    expect(v.deltas.position.direction).toBe("better");
  });

  it("counts every Google search click in the range, anonymised queries included, for Bing's share", async () => {
    const v = await load([
      bing("2026-11-30", "pillow", 20, 400, 4),
      gsc("2026-11-29", "", 70, "total"),
      gsc("2026-11-30", "", 50, "total"),
      gsc("2026-11-29", "pillow", 40),
      gsc("2026-11-30", "neck pillow", 30),
      gsc("2026-11-30", "https://www.mpillow.com/en-sg", 1000, "page"),
      gsc("2026-10-30", "", 1000, "total"),
    ]);
    expect(v.searchConsoleClicks).toBe(120);
    expect(v.share).toBeCloseTo(20 / (20 + 120));
  });

  it("never counts Search Console rows as Bing", async () => {
    const v = await load([
      bing("2026-11-30", "pillow", 3, 60, 6),
      bing("2026-11-30", "https://www.mpillow.com/en-sg/shop", 3, 60, 6, "page"),
      gsc("2026-11-30", "pillow", 400),
      gsc("2026-11-30", "custom pillow singapore", 90),
      gsc("2026-11-30", "https://www.mpillow.com/en-sg", 300, "page"),
      gsc("2026-11-30", "", 800, "total"),
      gsc("2026-11-01", "pillow", 70),
    ]);
    expect(v.totals).toMatchObject({ clicks: 3, impressions: 60 });
    expect(v.previousTotals).toMatchObject({ clicks: 0, impressions: 0 });
    expect(v.topQueries).toEqual([{ key: "pillow", clicks: 3, impressions: 60, position: 6 }]);
    expect(v.topPages.map((p) => p.key)).toEqual(["https://www.mpillow.com/en-sg/shop"]);
  });

  it("has no data when only Search Console has rows, and no share when nobody clicked", async () => {
    const onlyGoogle = await load([gsc("2026-11-30", "pillow", 40), gsc("2026-11-30", "", 55, "total")]);
    expect(onlyGoogle.hasData).toBe(false);
    expect(onlyGoogle.share).toBe(0);
    const nothing = await load([]);
    expect(nothing.hasData).toBe(false);
    expect(nothing.share).toBeNull();
    expect(nothing.totals.position).toBeNull();
  });

  it("ranks top queries by clicks, then impressions", async () => {
    const v = await load([
      bing("2026-11-30", "b", 2, 50, 3),
      bing("2026-11-30", "a", 2, 90, 3),
      bing("2026-11-30", "c", 5, 10, 3),
      bing("2026-11-30", "zero", 0, 0, 0),
    ]);
    expect(v.topQueries.map((q) => q.key)).toEqual(["c", "a", "b"]);
  });
});

describe("tracked searches on Bing", () => {
  const kw = (date: string, keyword: string, impressions: number | null, source = "bing"): KeywordMetricReportRow => ({
    date,
    keyword,
    source,
    impressions,
  });

  it("takes the latest week per tracked search and the week before, Bing rows only", () => {
    const tracked = trackedSearches(
      ["pillow for neck pain singapore", "custom pillow singapore", "tech neck pillow singapore"],
      [
        kw("2026-11-16", "pillow for neck pain singapore", 120),
        kw("2026-11-30", "pillow for neck pain singapore", 150),
        kw("2026-11-23", "pillow for neck pain singapore", 140),
        kw("2026-11-30", "pillow for neck pain singapore", 9000, "google_ads"),
        kw("2026-11-30", "custom pillow singapore", 40),
        kw("2026-11-30", "custom pillow singapore", 9000, "google_ads"),
        kw("2026-10-01", "tech neck pillow singapore", 80),
        kw("2026-11-30", "no longer tracked", 500),
      ],
      { from: "2026-11-08", to: "2026-12-05" },
    );
    expect(tracked.map((t) => [t.keyword, t.latest?.impressions ?? null, t.previous?.impressions ?? null])).toEqual([
      ["pillow for neck pain singapore", 150, 140],
      ["custom pillow singapore", 40, null],
      ["tech neck pillow singapore", null, null],
    ]);
    expect(tracked[0]!.weeks.map((w) => w.date)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"]);
  });
});
