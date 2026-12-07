import { describe, expect, it } from "vitest";
import { CRAWL_ISSUE_FLAGS } from "@/lib/bing/webmaster";
import { AUDIT_ISSUE_CODES } from "@/lib/seo-metrics/site-audit";
import {
  AUDIT_ISSUE_LABELS,
  BING_CRAWL_ISSUE_LABELS,
  buildSiteHealth,
  duplicateTitles,
  openIssues,
  siteHealthAsText,
  type BingCrawlIssueReportRow,
  type SiteAuditReportRow,
} from "@/lib/seo-metrics/site-health";

const SITE = "https://www.mpillow.com";
const AUDITED = "2026-12-03T02:00:00.000Z";

function audit(path: string, over: Partial<SiteAuditReportRow> = {}): SiteAuditReportRow {
  return {
    url: `${SITE}${path}`,
    status_code: 200,
    title: `Page ${path} | Mpillow`,
    issues: [],
    audited_at: AUDITED,
    attempted_at: AUDITED,
    error: null,
    ...over,
  };
}

const issue = (code: string, since: string, detail = "") => ({ code, detail, since });

describe("duplicate titles", () => {
  it("groups the same title on 200 pages, ignoring case, spaces at the ends, redirects and errors", () => {
    const groups = duplicateTitles([
      audit("/en-sg/shop", { title: "Shop pillows | Mpillow" }),
      audit("/zh-sg/shop", { title: "  shop PILLOWS | mpillow " }),
      audit("/shop", { status_code: 301, title: "Shop pillows | Mpillow" }),
      audit("/en-sg/old-shop", { status_code: 404, title: "Shop pillows | Mpillow" }),
      audit("/en-sg/shop-down", { status_code: 500, title: "Shop pillows | Mpillow" }),
      audit("/en-sg/never-answered", { status_code: null, title: "Shop pillows | Mpillow" }),
      audit("/en-sg/faq", { title: "FAQ | Mpillow" }),
      audit("/en-sg/a", { title: "" }),
      audit("/en-sg/b", { title: "   " }),
      audit("/en-sg/c", { title: null }),
      audit("/en-sg/d", { title: null }),
    ]);
    expect(groups).toEqual([
      { title: "Shop pillows | Mpillow", urls: [`${SITE}/en-sg/shop`, `${SITE}/zh-sg/shop`] },
    ]);
  });

  it("lists the biggest group first", () => {
    const groups = duplicateTitles([
      audit("/a", { title: "Two" }),
      audit("/b", { title: "Two" }),
      audit("/c", { title: "Three" }),
      audit("/d", { title: "Three" }),
      audit("/e", { title: "three" }),
    ]);
    expect(groups.map((g) => [g.title, g.urls.length])).toEqual([
      ["Three", 3],
      ["Two", 2],
    ]);
  });
});

describe("site health report", () => {
  it("shows a page whose fetch failed as could-not-check, never as an issue", () => {
    const report = buildSiteHealth(
      [
        audit("/en-sg/guides/neck-pain", {
          status_code: null,
          title: null,
          audited_at: null,
          attempted_at: "2026-12-04T02:00:00.000Z",
          error: "fetch failed",
        }),
      ],
      [],
      null,
    );
    expect(report.groups).toEqual([]);
    expect(report.pagesWithIssues).toBe(0);
    expect(report.pagesChecked).toBe(0);
    expect(report.lastCrawled).toBeNull();
    expect(report.couldNotCheck).toEqual([
      { url: `${SITE}/en-sg/guides/neck-pain`, error: "fetch failed", attemptedAt: "2026-12-04T02:00:00.000Z" },
    ]);
  });

  it("keeps the issues a page last had when this week's fetch failed", () => {
    const report = buildSiteHealth(
      [audit("/en-sg/faq", { issues: [issue("h1_missing", "2026-11-20T02:00:00.000Z")], error: "timeout" })],
      [],
      null,
    );
    expect(report.groups.map((g) => [g.code, g.pages.length])).toEqual([["h1_missing", 1]]);
    expect(report.couldNotCheck.map((r) => r.error)).toEqual(["timeout"]);
  });

  it("groups open issues by code with their pages, counts and first-seen date", () => {
    const report = buildSiteHealth(
      [
        audit("/en-sg/shop", {
          issues: [issue("img_alt_missing", "2026-11-27T02:00:00.000Z", "3 image(s)"), issue("h1_missing", "2026-12-03T02:00:00.000Z")],
        }),
        audit("/en-sg/faq", { issues: [issue("img_alt_missing", "2026-11-13T02:00:00.000Z", "1 image(s)")] }),
        audit("/en-sg/old", { status_code: 301, title: null, issues: [issue("redirect", "2026-12-03T02:00:00.000Z", "301 → /en-sg")] }),
        audit("/en-sg", { audited_at: "2026-12-04T02:00:00.000Z" }),
      ],
      [],
      null,
    );
    expect(report.pagesChecked).toBe(4);
    expect(report.pagesWithIssues).toBe(3);
    expect(report.lastCrawled).toBe("2026-12-04T02:00:00.000Z");
    expect(report.groups.map((g) => ({ code: g.code, count: g.pages.length, since: g.since }))).toEqual([
      { code: "redirect", count: 1, since: "2026-12-03T02:00:00.000Z" },
      { code: "h1_missing", count: 1, since: "2026-12-03T02:00:00.000Z" },
      { code: "img_alt_missing", count: 2, since: "2026-11-13T02:00:00.000Z" },
    ]);
    const alt = report.groups.find((g) => g.code === "img_alt_missing")!;
    expect(alt.label).toBe("Images without alt text");
    expect(alt.pages).toEqual([
      { url: `${SITE}/en-sg/faq`, detail: "1 image(s)", since: "2026-11-13T02:00:00.000Z" },
      { url: `${SITE}/en-sg/shop`, detail: "3 image(s)", since: "2026-11-27T02:00:00.000Z" },
    ]);
  });

  it("names every issue code in plain words", () => {
    for (const code of AUDIT_ISSUE_CODES) {
      expect(AUDIT_ISSUE_LABELS[code]).toMatch(/^[A-Z]/);
      expect(AUDIT_ISSUE_LABELS[code]).not.toContain("_");
    }
    for (const [, name] of CRAWL_ISSUE_FLAGS) expect(BING_CRAWL_ISSUE_LABELS[name]).toBeTruthy();
  });

  it("reads stored issues defensively", () => {
    expect(openIssues(null)).toEqual([]);
    expect(openIssues({ code: "noindex" })).toEqual([]);
    expect(openIssues([null, 3, { detail: "no code" }, { code: "noindex" }])).toEqual([
      { code: "noindex", detail: "", since: null },
    ]);
  });
});

describe("Bing crawl issues", () => {
  const crawl = (seen_on: string, path: string, issues: string[], http_code: number | null = null): BingCrawlIssueReportRow => ({
    seen_on,
    url: `${SITE}${path}`,
    http_code,
    issues,
    in_links: 2,
  });

  it("shows only the latest weekly snapshot, grouped by issue", () => {
    const { bing } = buildSiteHealth(
      [],
      [
        crawl("2026-11-23", "/en-sg/fixed-last-week", ["Code4xx"], 404),
        crawl("2026-11-30", "/products/old-pillow", ["Code4xx"], 404),
        crawl("2026-11-30", "/en-sg/shop/cart", ["BlockedByRobotsTxt", "Code301"], 301),
        crawl("2026-11-30", "/blogs/news", ["Code301"], 301),
      ],
      "2026-11-30T02:00:00.000Z",
    );
    expect(bing.seenOn).toBe("2026-11-30");
    expect(bing.pages).toBe(3);
    expect(bing.groups.map((g) => [g.issue, g.pages.map((p) => p.url.replace(SITE, ""))])).toEqual([
      ["Code4xx", ["/products/old-pillow"]],
      ["BlockedByRobotsTxt", ["/en-sg/shop/cart"]],
      ["Code301", ["/blogs/news", "/en-sg/shop/cart"]],
    ]);
    expect(bing.groups[0]!.label).toBe("Page not found or refused (4xx)");
  });

  it("clears once a later successful pull wrote no crawl issues, dated that pull", () => {
    const rows = [crawl("2026-11-23", "/products/old-pillow", ["Code4xx"], 404)];
    const { bing } = buildSiteHealth([], rows, "2026-11-30T02:00:05.000Z");
    expect(bing).toEqual({ seenOn: "2026-11-30", pages: 0, groups: [] });
    expect(siteHealthAsText(buildSiteHealth([], rows, "2026-11-30T02:00:05.000Z"))).toBe("");
  });

  it("keeps the snapshot written by the latest successful pull, or by a pull after it that partly failed", () => {
    const rows = [crawl("2026-11-30", "/products/old-pillow", ["Code4xx"], 404)];
    expect(buildSiteHealth([], rows, "2026-11-30T02:00:05.000Z").bing.pages).toBe(1);
    expect(buildSiteHealth([], rows, "2026-11-23T02:00:05.000Z").bing.pages).toBe(1);
    expect(buildSiteHealth([], rows, null).bing.seenOn).toBe("2026-11-30");
  });

  it("shows zero issues, not 'no report yet', when Bing has pulled cleanly but never reported an issue", () => {
    expect(buildSiteHealth([], [], "2026-11-30T02:00:05.000Z").bing).toEqual({ seenOn: "2026-11-30", pages: 0, groups: [] });
    expect(buildSiteHealth([], [], null).bing).toEqual({ seenOn: null, pages: 0, groups: [] });
  });
});

describe("copy all", () => {
  it("writes one tab-separated line per page and issue", () => {
    const report = buildSiteHealth(
      [
        audit("/en-sg/shop", { title: "Mpillow", issues: [issue("title_too_long", "2026-12-01", "70 characters")] }),
        audit("/zh-sg/shop", { title: "mpillow" }),
        audit("/en-sg/x", { status_code: null, audited_at: null, error: "fetch\nfailed" }),
      ],
      [{ seen_on: "2026-11-30", url: `${SITE}/old`, http_code: 404, issues: ["Code4xx"], in_links: 1 }],
      null,
    );
    expect(siteHealthAsText(report).split("\n")).toEqual([
      `Title longer than 65 characters\t${SITE}/en-sg/shop\t70 characters`,
      `Same title as other pages\t${SITE}/en-sg/shop\tMpillow`,
      `Same title as other pages\t${SITE}/zh-sg/shop\tMpillow`,
      `Bing: Page not found or refused (4xx)\t${SITE}/old`,
      `Could not check\t${SITE}/en-sg/x\tfetch failed`,
    ]);
  });
});
