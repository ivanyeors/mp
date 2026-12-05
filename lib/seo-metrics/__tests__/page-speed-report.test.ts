import { describe, expect, it } from "vitest";
import { buildPageSpeedReport, rateSpeed, type PageSpeedReportRow } from "@/lib/seo-metrics/page-speed-report";

const HOME = "https://www.mpillow.com/en-US";
const SHOP = "https://www.mpillow.com/en-US/shop";

function row(date: string, url: string, over: Partial<PageSpeedReportRow> = {}): PageSpeedReportRow {
  return {
    date,
    url,
    strategy: "mobile",
    lab_score: 0.92,
    lab_lcp_ms: 2100,
    lab_cls: 0.02,
    field_lcp_ms: 2300,
    field_inp_ms: 150,
    field_cls: 0.05,
    ...over,
  };
}

describe("web.dev ratings", () => {
  it("LCP: 2500 ms is good, 2501 needs improvement, 4000 still needs improvement, 4001 poor", () => {
    expect(rateSpeed("lcp", 2500)).toBe("good");
    expect(rateSpeed("lcp", 2501)).toBe("needs_improvement");
    expect(rateSpeed("lcp", 4000)).toBe("needs_improvement");
    expect(rateSpeed("lcp", 4001)).toBe("poor");
  });

  it("INP: 200 / 201 / 500 / 501 ms", () => {
    expect(rateSpeed("inp", 200)).toBe("good");
    expect(rateSpeed("inp", 201)).toBe("needs_improvement");
    expect(rateSpeed("inp", 500)).toBe("needs_improvement");
    expect(rateSpeed("inp", 501)).toBe("poor");
  });

  it("CLS: 0.1 / 0.101 / 0.25 / 0.251, and 0 is good", () => {
    expect(rateSpeed("cls", 0)).toBe("good");
    expect(rateSpeed("cls", 0.1)).toBe("good");
    expect(rateSpeed("cls", 10 / 100)).toBe("good");
    expect(rateSpeed("cls", 0.101)).toBe("needs_improvement");
    expect(rateSpeed("cls", 0.25)).toBe("needs_improvement");
    expect(rateSpeed("cls", 0.251)).toBe("poor");
  });

  it("Lighthouse score: 0.9 good, 0.89 needs improvement, 0.5 needs improvement, 0.49 poor", () => {
    expect(rateSpeed("score", 0.9)).toBe("good");
    expect(rateSpeed("score", 0.89)).toBe("needs_improvement");
    expect(rateSpeed("score", 0.5)).toBe("needs_improvement");
    expect(rateSpeed("score", 0.49)).toBe("poor");
  });

  it("has no rating for a missing value", () => {
    expect(rateSpeed("lcp", null)).toBeNull();
    expect(rateSpeed("inp", Number.NaN)).toBeNull();
  });
});

describe("PageSpeed report", () => {
  it("takes the latest mobile row per page and the change since the run before", () => {
    const report = buildPageSpeedReport([
      row("2026-11-16", HOME, { lab_lcp_ms: 1000 }),
      row("2026-11-23", HOME, { lab_score: 0.81, lab_lcp_ms: 2900, lab_cls: 0.1 }),
      row("2026-11-30", HOME, { lab_score: 0.93, lab_lcp_ms: 2400.4, lab_cls: 0.12 }),
      row("2026-11-30", HOME, { strategy: "desktop", lab_score: 0.2 }),
      row("2026-11-30", SHOP),
    ]);
    expect(report.lastDate).toBe("2026-11-30");
    expect(report.pages.map((p) => p.url)).toEqual([HOME, SHOP]);
    const home = report.pages[0]!;
    expect(home.date).toBe("2026-11-30");
    expect(home.previousDate).toBe("2026-11-23");
    expect(home.lab.score).toEqual({ value: 0.93, rating: "good", previous: 0.81, change: 0.12 });
    expect(home.lab.lcp).toEqual({ value: 2400, rating: "good", previous: 2900, change: -500 });
    expect(home.lab.cls).toEqual({ value: 0.12, rating: "needs_improvement", previous: 0.1, change: 0.02 });
    const shop = report.pages[1]!;
    expect(shop.previousDate).toBeNull();
    expect(shop.lab.lcp.change).toBeNull();
  });

  it("keeps field data missing as missing, never 0", () => {
    const report = buildPageSpeedReport([
      row("2026-11-30", HOME, { field_lcp_ms: null, field_inp_ms: null, field_cls: null }),
      row("2026-11-30", SHOP, { field_inp_ms: null }),
    ]);
    expect(report.pages[0]!.field).toBeNull();
    const shop = report.pages[1]!.field!;
    expect(shop.inp).toEqual({ value: null, rating: null, previous: null, change: null });
    expect(shop.lcp.value).toBe(2300);
  });

  it("drops a page that has not been measured for five weeks", () => {
    const report = buildPageSpeedReport([
      row("2026-10-19", "https://www.mpillow.com/en-US/retired"),
      row("2026-10-26", "https://www.mpillow.com/en-US/guides/neck-pain"),
      row("2026-11-30", HOME),
    ]);
    expect(report.pages.map((p) => p.url)).toEqual([HOME, "https://www.mpillow.com/en-US/guides/neck-pain"]);
  });
});
