import { describe, expect, it } from "vitest";
import { detectReport, parseCsv, parseReport, parseReportDate, siteMismatchWarning } from "@/lib/seo-metrics/csv-import";

const GSC_CHART = "Date,Impressions\n2026-07-09,0\n2026-07-10,1\n2026-07-11,4\n";
const GSC_PAGES =
  "Top pages,Impressions\nhttps://custom.mpillow.com/en-US/blog/unlocking-better-sleep-the-benefits-of-a-frequency-bed,6\nhttps://custom.mpillow.com/en-US/blog/bolster-pillow-vs-regular-pillow-which-offers-better-support,3\n";
const GSC_DEVICES = "Device,Impressions\nMobile,17\nDesktop,14";
const GSC_FILTERS = "Filter,Value\nSearch type,Web\nDate,Last 3 months\n";
const BING =
  '﻿"Date","Citations","Cited Pages"\r\n"4/2/2026 12:00:00 AM","1","1"\r\n"4/9/2026 12:00:00 AM","4","2"\r\n"4/29/2026 12:00:00 AM","16","1"\r\n';

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF, a BOM and blank lines", () => {
    expect(parseCsv('﻿"a","b ""x"", y"\r\n\r\n1,2')).toEqual([
      ["a", 'b "x", y'],
      ["1", "2"],
    ]);
  });
});

describe("detectReport", () => {
  it("recognises each export by its header", () => {
    expect(detectReport(["Date", "Impressions"])).toBe("gsc_genai_chart");
    expect(detectReport(["Top pages", "Impressions"])).toBe("gsc_genai_pages");
    expect(detectReport(["Date", "Citations", "Cited Pages"])).toBe("bing_ai_daily");
    expect(detectReport(["Query", "Clicks"])).toBeNull();
  });
});

describe("parseReportDate", () => {
  it("reads ISO and Bing's US month/day format, and rejects impossible dates", () => {
    expect(parseReportDate("2026-07-10")).toBe("2026-07-10");
    expect(parseReportDate("4/2/2026 12:00:00 AM")).toBe("2026-04-02");
    expect(parseReportDate("12/31/2026 12:00:00 AM")).toBe("2026-12-31");
    expect(parseReportDate("2/30/2026 12:00:00 AM")).toBeNull();
    expect(parseReportDate("yesterday")).toBeNull();
  });
});

describe("parseReport", () => {
  const opts = { importDate: "2026-10-02", period: "Last 3 months" };

  it("maps the Google chart to daily gsc_genai totals", () => {
    const r = parseReport(GSC_CHART, opts);
    expect(r).toMatchObject({ ok: true, kind: "gsc_genai_chart", skipped: 0 });
    if (!r.ok) return;
    expect(r.rows[1]).toEqual({
      date: "2026-07-10", source: "gsc_genai", dimension: "total", key: "", clicks: 0, impressions: 1, position_sum: 0,
    });
  });

  it("maps Bing citations to bing_ai totals with cited pages in extra", () => {
    const r = parseReport(BING, opts);
    expect(r.ok && r.rows.map((x) => [x.date, x.impressions, x.extra])).toEqual([
      ["2026-04-02", 1, { cited_pages: 1 }],
      ["2026-04-09", 4, { cited_pages: 2 }],
      ["2026-04-29", 16, { cited_pages: 1 }],
    ]);
  });

  it("stores page and device totals as period snapshots on the import date", () => {
    const pages = parseReport(GSC_PAGES, opts);
    expect(pages.ok && pages.rows[0]).toMatchObject({
      date: "2026-10-02",
      dimension: "page_period",
      key: "https://custom.mpillow.com/en-US/blog/unlocking-better-sleep-the-benefits-of-a-frequency-bed",
      impressions: 6,
      extra: { period: "Last 3 months" },
    });
    const devices = parseReport(GSC_DEVICES, opts);
    expect(devices.ok && devices.rows.map((x) => [x.key, x.impressions])).toEqual([["Mobile", 17], ["Desktop", 14]]);
  });

  it("merges a repeated key within one file instead of failing the save", () => {
    const r = parseReport("Top pages,Impressions\nhttps://x/a,2\nhttps://x/a,3\n", opts);
    expect(r.ok && r.rows.map((x) => [x.key, x.impressions])).toEqual([["https://x/a", 5]]);
  });

  it("reads the period label from Filters.csv", () => {
    expect(parseReport(GSC_FILTERS, opts)).toMatchObject({ ok: true, kind: "gsc_genai_filters", period: "Last 3 months", rows: [] });
  });

  it("skips malformed rows and rejects unknown files with a clear message", () => {
    expect(parseReport("Date,Impressions\nnot-a-date,3\n2026-07-10,abc\n2026-07-11,2\n", opts)).toMatchObject({ ok: true, skipped: 2 });
    const bad = parseReport("Query,Clicks\nx,1\n", opts);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain("Generative AI");
  });
});

describe("siteMismatchWarning", () => {
  it("flags a Bing export for another host and ignores files without a host", () => {
    expect(siteMismatchWarning("www.mpillow.com_AIPerformanceOverviewStats_10_2_2026.csv", "custom.mpillow.com")).toContain("www.mpillow.com");
    expect(siteMismatchWarning("custom.mpillow.com_AIPerformanceOverviewStats_10_2_2026.csv", "custom.mpillow.com")).toBeNull();
    expect(siteMismatchWarning("Chart.csv", "custom.mpillow.com")).toBeNull();
  });
});

describe("Search Console Links exports", () => {
  const opts = { importDate: "2026-12-05" };
  const LATEST =
    "﻿Linking page,Last crawled\r\n" +
    "https://www.sleepreview.sg/best-pillows,2026-11-28\r\n" +
    "https://blog.example.com/neck,2026-12-09\r\n" +
    "https://www.mpillow.com/en-US/shop,2026-11-28\r\n" +
    "https://checkout.stripe.com/c/pay,2026-11-28\r\n" +
    "not a url,2026-11-28\r\n" +
    "https://www.sleepreview.sg/best-pillows,2026-10-02\r\n";

  it("recognises Latest links, More sample links and Top linking sites by their headers", () => {
    expect(detectReport(["Linking page", "Last crawled"])).toBe("gsc_links_pages");
    expect(detectReport(["Linking page"])).toBe("gsc_links_pages");
    expect(detectReport(["Site", "Linking pages", "Target pages"])).toBe("gsc_links_sites");
  });

  it("stores each linking page as a gsc_csv link seen on the import date, back-dated to its crawl when earlier", () => {
    const r = parseReport(LATEST, opts);
    expect(r).toMatchObject({ ok: true, kind: "gsc_links_pages", rows: [], skipped: 3 });
    expect(r.ok && r.backlinks).toEqual([
      {
        via: "gsc_csv",
        source_url: "https://www.sleepreview.sg/best-pillows",
        target_url: "",
        source_host: "www.sleepreview.sg",
        anchor: "",
        first_seen: "2026-10-02",
        last_seen: "2026-12-05",
      },
      {
        via: "gsc_csv",
        source_url: "https://blog.example.com/neck",
        target_url: "",
        source_host: "blog.example.com",
        anchor: "",
        first_seen: "2026-12-05",
        last_seen: "2026-12-05",
      },
    ]);
  });

  it("stores each top linking site as its home page, leaving out our own and excluded hosts", () => {
    const r = parseReport("Site,Linking pages,Target pages\nsleepreview.sg,12,3\nchatgpt.com,4,1\nmpillow.com,90,40\n", opts);
    expect(r).toMatchObject({ ok: true, kind: "gsc_links_sites", skipped: 2 });
    expect(r.ok && r.backlinks?.map((b) => [b.source_url, b.source_host, b.first_seen])).toEqual([
      ["https://sleepreview.sg/", "sleepreview.sg", "2026-12-05"],
    ]);
  });

  it("explains the Top linked pages export instead of importing it, and names the Links exports for anything unknown", () => {
    const linked = parseReport("Target page,Incoming links,Linking sites\nhttps://www.mpillow.com/en-US,10,4\n", opts);
    expect(!linked.ok && linked.error).toMatch(/Top linked pages.*Latest links/);
    const unknown = parseReport("Linking site,Links\nexample.com,3\n", opts);
    expect(!unknown.ok && unknown.error).toMatch(/Linking page, Last crawled.*Site, Linking pages, Target pages/);
  });
});
