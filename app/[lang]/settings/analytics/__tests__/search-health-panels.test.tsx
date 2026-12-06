import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { buildPageSpeedReport, type PageSpeedReportRow } from "@/lib/seo-metrics/page-speed-report";
import { buildSiteHealth, siteHealthAsText } from "@/lib/seo-metrics/site-health";
import { loadBingVisibility } from "@/lib/seo-metrics/bing-visibility";

vi.mock("../site-health-actions", () => ({
  getSiteHealth: vi.fn(async () => null),
  getPageSpeed: vi.fn(async () => null),
  getBingVisibility: vi.fn(async () => null),
  getStrikingDistance: vi.fn(async () => null),
}));
const { PageSpeedView } = await import("../PageSpeedPanel");
const { SiteHealthView } = await import("../SiteHealthPanel");
const { BingPanelBody, BingView } = await import("../BingPanel");
const { StrikingDistanceView } = await import("../StrikingDistancePanel");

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
    url: `${SITE}/en-sg`,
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
      speedRow({ url: `${SITE}/en-sg/mbolster-config` }),
      speedRow({ url: `${SITE}/en-sg/shop`, field_lcp_ms: 2600, field_inp_ms: null, field_cls: 0.3 }),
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

  it("shows a missing lab value as a dash read out as 'No lab reading', not as missing Chrome traffic", () => {
    const report = buildPageSpeedReport([
      speedRow({ lab_score: null, lab_lcp_ms: null, field_lcp_ms: 2300, field_inp_ms: 120, field_cls: 0.02 }),
    ]);
    const html = renderToString(<PageSpeedView report={{ ...report, run: null }} />);
    const out = text(html);
    expect(out).not.toContain("Not enough Chrome traffic");
    expect(out.match(/No lab reading/g)).toHaveLength(4);
    expect(html).toContain('<span aria-hidden="true">—</span>');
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
          url: `${SITE}/en-sg/shop`,
          status_code: 200,
          title: "Shop | Mpillow",
          issues: [{ code: "h1_missing", detail: "", since: "2026-11-20T02:00:00Z" }],
          audited_at: "2026-12-03T02:00:00Z",
          attempted_at: "2026-12-03T02:00:00Z",
          error: null,
        },
        {
          url: `${SITE}/zh-sg/shop`,
          status_code: 200,
          title: "shop | mpillow",
          issues: [],
          audited_at: "2026-12-03T02:00:00Z",
          attempted_at: "2026-12-03T02:00:00Z",
          error: null,
        },
        {
          url: `${SITE}/en-sg/faq`,
          status_code: null,
          title: null,
          issues: [],
          audited_at: null,
          attempted_at: "2026-12-04T02:00:00Z",
          error: "fetch failed",
        },
      ],
      [],
      null,
    );
    const out = text(renderToString(<SiteHealthView report={{ ...report, text: siteHealthAsText(report) }} />));
    expect(out).toContain("No main heading (H1) 1 page · first seen 20 Nov");
    expect(out).toContain("Same title on several pages");
    expect(out).toContain("/zh-sg/shop");
    expect(out).toContain("1 page could not be checked");
    expect(out).toContain("Copy all issues");
    expect(out).toContain("No Bing crawl report yet");
  });

  it("explains an empty crawl", () => {
    const report = buildSiteHealth([], [], null);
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
          : [{ key: "", clicks: 75, impressions: 900, position_sum: 4500 }],
      {
        range: "28d",
        today: "2026-12-05",
        tracked: ["custom pillow singapore"],
        keywords: [{ date: "2026-11-30", keyword: "custom pillow singapore", source: "bing", impressions: 180 }],
      },
    );
    const out = text(renderToString(<BingView data={{ ...v, lastDate: "2026-11-30", run: null }} />));
    expect(out).toContain("Bing's share of search clicks 25%");
    expect(out).toContain("Google had 75 in all; Bing counts only the searches its report lists");
    expect(out).toContain("custom pillow singapore 180");
  });

  it("shows a failed load with Retry and hides the previous range's figures", async () => {
    const earlier = await loadBingVisibility(
      async ({ source }) => (source === "bing_web" ? [{ key: "pillow", clicks: 12, impressions: 300, position_sum: 1500 }] : []),
      { range: "3m", today: "2026-12-05", tracked: [], keywords: [] },
    );
    const reload = vi.fn();
    const html = renderToString(
      <BingPanelBody
        load={{ data: null, last: { ...earlier, lastDate: "2026-11-30", run: null }, error: "timeout", loading: false, reload }}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(text(html)).toContain("Bing data could not load: timeout Retry");
    expect(text(html)).not.toContain("Clicks from Bing");
  });

  it("dims the previous range's figures while the new range loads", async () => {
    const earlier = await loadBingVisibility(
      async ({ source }) => (source === "bing_web" ? [{ key: "pillow", clicks: 12, impressions: 300, position_sum: 1500 }] : []),
      { range: "3m", today: "2026-12-05", tracked: [], keywords: [] },
    );
    const html = renderToString(
      <BingPanelBody
        load={{ data: null, last: { ...earlier, lastDate: "2026-11-30", run: null }, error: null, loading: true, reload: vi.fn() }}
      />,
    );
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("opacity-60");
  });
});

describe("Searches close to page one", () => {
  it("lists the searches with clicks, impressions, position and whether each is tracked", () => {
    const out = text(
      renderToString(
        <StrikingDistanceView
          data={{
            from: "2026-10-24",
            to: "2026-11-20",
            rows: [
              { query: "orthopedic pillow singapore", clicks: 4, impressions: 320, position: 9.44, tracked: false },
              { query: "neck support pillow singapore", clicks: 2, impressions: 140, position: 12.05, tracked: true },
            ],
          }}
        />,
      ),
    );
    expect(out).toContain("2 searches , 1 of them tracked");
    expect(out).toContain("orthopedic pillow singapore 4 320 9.4");
    expect(out).toContain("neck support pillow singapore Tracked 2 140 12.1");
    expect(out).toContain("28 days from 24 Oct to 20 Nov (the latest Search Console data)");
  });

  it("shows the first 15 and folds the rest away", () => {
    const rows = Array.from({ length: 18 }, (_, i) => ({
      query: `search ${String(i + 1).padStart(2, "0")}`,
      clicks: 0,
      impressions: 200 - i,
      position: 12,
      tracked: false,
    }));
    const html = renderToString(<StrikingDistanceView data={{ from: "2026-10-24", to: "2026-11-20", rows }} />);
    const [open, folded] = html.split("<details");
    expect(open).toContain("search 15");
    expect(open).not.toContain("search 16");
    expect(text(folded)).toContain("Show 3 more searches");
    expect(folded).toContain("search 18");
  });

  it("explains an empty list and missing Search Console data", () => {
    const none = text(renderToString(<StrikingDistanceView data={{ from: "2026-10-24", to: "2026-11-20", rows: [] }} />));
    expect(none).toContain("No search had an average position 8 to 20 with at least 10 impressions in the 28 days from 24 Oct to 20 Nov.");
    const nothing = text(renderToString(<StrikingDistanceView data={{ from: null, to: null, rows: [] }} />));
    expect(nothing).toContain("No Search Console searches stored yet");
  });
});
