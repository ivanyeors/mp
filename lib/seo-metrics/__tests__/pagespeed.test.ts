import { describe, expect, it } from "vitest";
import { PAGESPEED_ENDPOINT, runPageSpeed, toPageSpeedRow, type PageSpeedRow, type PageSpeedStore } from "@/lib/seo-metrics/pagespeed";
import type { SourceRun } from "@/lib/seo-metrics/source-runs";

const NOW = "2026-12-07T02:00:00.000Z";
const HOME = "https://www.mpillow.com/en-US";
const SHOP = "https://www.mpillow.com/en-US/shop";

const psi = {
  loadingExperience: {
    overall_category: "AVERAGE",
    metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2900, category: "AVERAGE" },
      INTERACTION_TO_NEXT_PAINT: { percentile: 180, category: "FAST" },
      CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 7, category: "FAST" },
    },
  },
  lighthouseResult: {
    lighthouseVersion: "13.0.1",
    categories: { performance: { score: 0.71 } },
    audits: {
      "largest-contentful-paint": { numericValue: 3412.5 },
      "cumulative-layout-shift": { numericValue: 0.021 },
      "total-blocking-time": { numericValue: 240 },
    },
  },
};

describe("PageSpeed Insights", () => {
  it("keeps lab and field numbers apart and turns CrUX's CLS ×100 back into a CLS", () => {
    expect(toPageSpeedRow(psi, HOME, "2026-12-07")).toEqual<PageSpeedRow>({
      date: "2026-12-07",
      url: HOME,
      strategy: "mobile",
      lab_score: 0.71,
      lab_lcp_ms: 3412.5,
      lab_cls: 0.021,
      lab_tbt_ms: 240,
      field_lcp_ms: 2900,
      field_inp_ms: 180,
      field_cls: 0.07,
      field_category: "AVERAGE",
      lighthouse_version: "13.0.1",
    });
  });

  it("leaves field data empty, not zero, for a page Chrome has too few visits to", () => {
    const row = toPageSpeedRow({ loadingExperience: { overall_category: "NONE" }, lighthouseResult: psi.lighthouseResult }, SHOP, "2026-12-07");
    expect([row.field_lcp_ms, row.field_inp_ms, row.field_cls, row.field_category]).toEqual([null, null, null, null]);
    expect(row.lab_score).toBe(0.71);
  });

  function store(run: SourceRun | null = null) {
    const rows: PageSpeedRow[] = [];
    const runs: SourceRun[] = run ? [run] : [];
    const s: PageSpeedStore = {
      async last() {
        return runs.at(-1) ?? null;
      },
      async record(r) {
        runs.push(r);
      },
      async upsert(batch) {
        rows.push(...batch);
      },
    };
    return { s, rows, runs };
  }

  it("measures each key page with the key, keeps the ones that worked, and reports Google's error for the rest", async () => {
    const { s, rows, runs } = store();
    const asked: URL[] = [];
    const fetchImpl = (async (url: string) => {
      const u = new URL(url);
      asked.push(u);
      return u.searchParams.get("url") === SHOP
        ? Response.json({ error: { message: "Lighthouse returned error: NO_FCP" } }, { status: 500 })
        : Response.json(psi);
    }) as unknown as typeof fetch;

    const result = await runPageSpeed(s, { now: NOW, apiKey: "PSI-KEY", urls: [HOME, SHOP], fetchImpl });

    expect(asked.map((u) => `${u.origin}${u.pathname}`)).toEqual([PAGESPEED_ENDPOINT, PAGESPEED_ENDPOINT]);
    expect(asked.every((u) => u.searchParams.get("key") === "PSI-KEY" && u.searchParams.get("strategy") === "mobile")).toBe(true);
    expect(rows.map((r) => r.url)).toEqual([HOME]);
    expect(result).toEqual({ ok: false, measured: 1, failed: 1, errors: [`${SHOP}: 500 Lighthouse returned error: NO_FCP`] });
    expect(runs.at(-1)?.ok_at).toBeNull();
  });

  it("measures nothing again in the same week", async () => {
    const { s } = store({ source: "pagespeed", ran_at: NOW, ok_at: NOW, note: null });
    const fetchImpl = (async () => {
      throw new Error("should not be called");
    }) as unknown as typeof fetch;
    expect(await runPageSpeed(s, { now: "2026-12-10T02:00:00.000Z", apiKey: "k", urls: [HOME], fetchImpl })).toEqual({
      ok: true,
      skipped: "ran this week",
    });
  });
});
