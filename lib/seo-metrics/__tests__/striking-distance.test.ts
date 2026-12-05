import { describe, expect, it } from "vitest";
import type { KeyTotals } from "@/lib/seo-metrics/queries";
import {
  loadStrikingDistance,
  strikingDistanceRows,
  strikingDistanceWindow,
  type StrikingDistanceReader,
} from "@/lib/seo-metrics/striking-distance";

type DailyRow = KeyTotals & { date: string; source: string; dimension: string };

function readerOver(rows: DailyRow[]): StrikingDistanceReader {
  return {
    async newestDate({ source, dimension }) {
      return rows.filter((r) => r.source === source && r.dimension === dimension).map((r) => r.date).sort().at(-1) ?? null;
    },
    async rollup({ source, dimension, from, to }) {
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
    },
  };
}

const at = (key: string, position: number, impressions: number, clicks = 1): KeyTotals => ({
  key,
  clicks,
  impressions,
  position_sum: position * impressions,
});

const day = (date: string, key: string, position: number, impressions: number, source = "gsc_web", dimension = "query"): DailyRow => ({
  date,
  source,
  dimension,
  ...at(key, position, impressions),
});

describe("striking distance", () => {
  it("keeps impression-weighted positions from 8 to 20 inclusive", () => {
    const rows = strikingDistanceRows(
      [at("a 7.99", 7.99, 100), at("b 8", 8, 100), at("c 20", 20, 100), at("d 20.01", 20.01, 100), at("e 13.5", 13.5, 100)],
      [],
    );
    expect(rows.map((r) => r.query).sort()).toEqual(["b 8", "c 20", "e 13.5"]);
  });

  it("needs at least 10 impressions", () => {
    const rows = strikingDistanceRows([at("nine", 12, 9), at("ten", 12, 10)], []);
    expect(rows.map((r) => r.query)).toEqual(["ten"]);
  });

  it("weights position by impressions across the days, not by averaging days", async () => {
    const result = await loadStrikingDistance(
      readerOver([day("2026-11-20", "neck pillow", 4, 90), day("2026-11-21", "neck pillow", 30, 10)]),
      [],
    );
    expect(result.rows).toEqual([]);
  });

  it("ends the 28 days on the latest stored Search Console query date, not today", async () => {
    const result = await loadStrikingDistance(
      readerOver([
        day("2026-11-20", "inside at the end", 12, 50),
        day("2026-10-24", "inside at the start", 12, 50),
        day("2026-10-23", "one day too early", 12, 50),
        day("2026-11-30", "a later bing row", 12, 50, "bing_web"),
        day("2026-11-30", "", 12, 5000, "gsc_web", "total"),
      ]),
      [],
    );
    expect([result.from, result.to]).toEqual(["2026-10-24", "2026-11-20"]);
    expect(result.rows.map((r) => r.query).sort()).toEqual(["inside at the end", "inside at the start"]);
    expect(strikingDistanceWindow("2026-11-20")).toEqual({ from: "2026-10-24", to: "2026-11-20" });
  });

  it("marks tracked searches, matched exactly as stored", async () => {
    const result = await loadStrikingDistance(
      readerOver([day("2026-11-20", "pillow for neck pain singapore", 11, 40), day("2026-11-20", "cervical pillow", 9, 80)]),
      ["pillow for neck pain singapore", "Cervical Pillow"],
    );
    expect(result.rows).toEqual([
      { query: "cervical pillow", clicks: 1, impressions: 80, position: 9, tracked: false },
      { query: "pillow for neck pain singapore", clicks: 1, impressions: 40, position: 11, tracked: true },
    ]);
  });

  it("has no window before Search Console has stored any query", async () => {
    expect(await loadStrikingDistance(readerOver([day("2026-11-30", "", 5, 100, "gsc_web", "total")]), [])).toEqual({
      from: null,
      to: null,
      rows: [],
    });
  });
});
