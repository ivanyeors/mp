import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { buildPageSpeedReport, type PageSpeedReportRow } from "@/lib/seo-metrics/page-speed-report";
import { buildSiteHealth, siteHealthAsText } from "@/lib/seo-metrics/site-health";
import { loadBingVisibility } from "@/lib/seo-metrics/bing-visibility";

vi.mock("../site-health-actions", () => ({
  getSiteHealth: vi.fn(async () => null),
  getPageSpeed: vi.fn(async () => null),
  getBingVisibility: vi.fn(async () => null),
}));
const { PageSpeedView } = await import("../PageSpeedPanel");
const { SiteHealthView } = await import("../SiteHealthPanel");
const { BingView } = await import("../BingPanel");

const SITE = "https://www.mpillow.com";
const text = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

function speedRow(over: Partial<PageSpeedReportRow>): PageSpeedReportRow {
  return {
    date: "2026-12-01",
    url: `${SITE}/en-US`,
    strategy: "mobile",
    lab_score: 0.95,
    lab_lcp_ms: 2000,
    lab_cls: 0,
    field_lcp_ms: null,
    field_inp_ms: null,
    field_cls: null,
    ...over,
  };
}

describe("Page speed panel", () => {
  it("says there is not enough Chrome traffic instead of showing 0", () => {
    const report = buildPageSpeedReport([
      speedRow({ url: `${SITE}/en-US/mbolster-config` }),
      speedRow({ url: `${SITE}/en-US/shop`, field_lcp_ms: 2600, field_inp_ms: null, field_cls: 0.3 }),
    ]);
    const out = text(renderToString(<PageSpeedView report={{ ...report, run: null }} />));
    expect(out).toContain("Not enough Chrome traffic for Google to report real users' numbers on this page yet.");
    expect(out).toContain("Not enough Chrome traffic");
    expect(out).not.toMatch(/\b0 ms\b/);
    expect(out).toContain("Lab test");
    expect(out).toContain("Real Chrome users");
  });

  it("writes each rating out in words, not only in colour", () => {
    const report = buildPageSpeedReport([
      speedRow({ lab_score: 0.42, lab_lcp_ms: 2501, lab_cls: 0.05 }),
      speedRow({ date: "2026-11-24", lab_score: 0.5, lab_lcp_ms: 2000, lab_cls: 0.05 }),
    ]);
    const out = text(renderToString(<PageSpeedView report={{ ...report, run: null }} />));
    expect(out).toContain("42 Poor 8 points lower");
    expect(out).toContain("2.50 s Needs improvement 501 ms slower");
    expect(out).toContain("0.05 Good No change");
  });

  it("explains when there are no results yet, with the last run's problem", () => {
    const out = text(
      renderToString(
        <PageSpeedView
          report={{ lastDate: null, pages: [], run: { ran_at: "2026-12-04T02:00:00Z", ok_at: null, note: "429 Quota exceeded" } }}
        />,
      ),
    );
    expect(out).toContain("No PageSpeed results yet");
    expect(out).toContain("had a problem: 429 Quota exceeded");
  });
});

describe("Site health panel", () => {
  it("lists issues by plain-English label, duplicate titles and pages that could not be checked", () => {
    const report = buildSiteHealth(
      [
        {
          url: `${SITE}/en-US/shop`,
          status_code: 200,
          title: "Shop | Mpillow",
          issues: [{ code: "h1_missing", detail: "", since: "2026-11-20T02:00:00Z" }],
          audited_at: "2026-12-03T02:00:00Z",
          attempted_at: "2026-12-03T02:00:00Z",
          error: null,
        },
        {
          url: `${SITE}/zh-CN/shop`,
          status_code: 200,
          title: "shop | mpillow",
          issues: [],
          audited_at: "2026-12-03T02:00:00Z",
          attempted_at: "2026-12-03T02:00:00Z",
          error: null,
        },
        {
          url: `${SITE}/en-US/faq`,
          status_code: null,
          title: null,
          issues: [],
          audited_at: null,
          attempted_at: "2026-12-04T02:00:00Z",
          error: "fetch failed",
        },
      ],
      [],
    );
    const out = text(renderToString(<SiteHealthView report={{ ...report, text: siteHealthAsText(report) }} />));
    expect(out).toContain("No main heading (H1) 1 page · first seen 20 Nov");
    expect(out).toContain("Same title on several pages");
    expect(out).toContain("/zh-CN/shop");
    expect(out).toContain("1 page could not be checked");
    expect(out).toContain("Copy all issues");
    expect(out).toContain("No Bing crawl report yet");
  });

  it("explains an empty crawl", () => {
    const report = buildSiteHealth([], []);
    const out = text(renderToString(<SiteHealthView report={{ ...report, text: "" }} />));
    expect(out).toContain("No pages checked yet");
    expect(out).toContain("live site only");
    expect(out).not.toContain("Copy all issues");
  });
});

describe("Bing panel", () => {
  it("explains that Bing data arrives with the first weekly pull", async () => {
    const v = await loadBingVisibility(async () => [], {
      range: "3m",
      today: "2026-12-05",
      tracked: ["custom pillow singapore"],
      keywords: [],
    });
    const out = text(renderToString(<BingView data={{ ...v, lastDate: null, run: null }} />));
    expect(out).toContain("No Bing data yet");
  });

  it("shows Bing's share of search clicks and the tracked searches", async () => {
    const v = await loadBingVisibility(
      async ({ source }) =>
        source === "bing_web"
          ? [{ key: "custom pillow singapore", clicks: 25, impressions: 500, position_sum: 2500 }]
          : [{ key: "custom pillow singapore", clicks: 75, impressions: 900, position_sum: 4500 }],
      {
        range: "28d",
        today: "2026-12-05",
        tracked: ["custom pillow singapore"],
        keywords: [{ date: "2026-11-30", keyword: "custom pillow singapore", source: "bing", impressions: 180 }],
      },
    );
    const out = text(renderToString(<BingView data={{ ...v, lastDate: "2026-11-30", run: null }} />));
    expect(out).toContain("Bing's share of search clicks 25%");
    expect(out).toContain("Google had 75");
    expect(out).toContain("custom pillow singapore 180");
  });
});
