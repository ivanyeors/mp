import { describe, expect, it } from "vitest";
import {
  BING_WEBMASTER_JSON,
  bingDate,
  crawlIssueNames,
  createBingWebmaster,
  type BingWebmaster,
} from "@/lib/bing/webmaster";
import {
  backlinkKey,
  runBingIngest,
  statsToMetricRows,
  type BacklinkRow,
  type BingIngestStore,
  type CrawlIssueRow,
  type KeywordMetricRow,
} from "@/lib/seo-metrics/ingest-bing";
import type { SeoMetricRow } from "@/lib/seo-metrics/ingest-gsc";
import type { SourceRun } from "@/lib/seo-metrics/source-runs";

const MONDAY = "2026-12-07T02:00:00.000Z";
const NEXT_MONDAY = "2026-12-14T02:00:00.000Z";
const day = (iso: string) => `/Date(${Date.parse(`${iso}T07:00:00Z`)}-0700)/`;

describe("Bing JSON details", () => {
  it("reads Bing's dates in the offset they were written in", () => {
    expect(bingDate("/Date(1316156400000-0700)/")).toBe("2011-09-16");
    expect(bingDate("/Date(1764950400000+0800)/")).toBe("2025-12-06");
    expect(bingDate("/Date(1764979200000)/")).toBe("2025-12-06");
    expect(() => bingDate("2025-12-06")).toThrow(/not understood/);
  });

  it("names every crawl issue flag that is set, and only those", () => {
    expect(crawlIssueNames(0)).toEqual([]);
    expect(crawlIssueNames(1 + 4 + 32)).toEqual(["Code301", "Code4xx", "ContainsMalware"]);
    expect(crawlIssueNames(256)).toEqual(["TimeOutErrors"]);
  });

  it("calls the JSON endpoint with the site and key, unwraps d, and surfaces Bing's own error message", async () => {
    const asked: string[] = [];
    const client = createBingWebmaster({ apiKey: "KEY", siteUrl: "https://www.mpillow.com/" }, (async (url: string) => {
      asked.push(url);
      if (url.includes("GetCrawlIssues")) {
        return new Response('{"ErrorCode":3,"Message":"ERROR!!! InvalidApiKey"}', { status: 400 });
      }
      return Response.json({ d: [{ Query: "pillow", Date: day("2026-12-01"), Impressions: 3, Clicks: 1, AvgImpressionPosition: 4, AvgClickPosition: 2 }] });
    }) as unknown as typeof fetch);

    expect(await client.queryStats()).toHaveLength(1);
    const url = new URL(asked[0]!);
    expect(`${url.origin}${url.pathname}`).toBe(`${BING_WEBMASTER_JSON}/GetQueryStats`);
    expect(url.searchParams.get("siteUrl")).toBe("https://www.mpillow.com/");
    expect(url.searchParams.get("apikey")).toBe("KEY");
    await expect(client.crawlIssues()).rejects.toThrow("Bing GetCrawlIssues 400: ERROR!!! InvalidApiKey");
  });

  it("keeps Bing's numbers apart from Search Console's and merges a repeated day and query", () => {
    const rows = statsToMetricRows(
      [
        { Query: "neck pillow", Date: day("2026-12-01"), Impressions: 10, Clicks: 2, AvgImpressionPosition: 3, AvgClickPosition: 2 },
        { Query: "neck pillow", Date: day("2026-12-01"), Impressions: 30, Clicks: 0, AvgImpressionPosition: 5, AvgClickPosition: 0 },
        { Query: "bolster", Date: day("2026-12-02"), Impressions: 4, Clicks: 1, AvgImpressionPosition: 8, AvgClickPosition: 6 },
      ],
      "query",
    );
    expect(rows).toEqual<SeoMetricRow[]>([
      { date: "2026-12-01", source: "bing_web", dimension: "query", key: "neck pillow", clicks: 2, impressions: 40, position_sum: 180, extra: { click_position_sum: 4 } },
      { date: "2026-12-02", source: "bing_web", dimension: "query", key: "bolster", clicks: 1, impressions: 4, position_sum: 32, extra: { click_position_sum: 6 } },
    ]);
  });
});

function memoryStore(run: SourceRun | null = null) {
  const state = {
    runs: run ? [run] : ([] as SourceRun[]),
    metrics: [] as SeoMetricRow[],
    backlinks: new Map<string, BacklinkRow>(),
    crawl: [] as CrawlIssueRow[],
    keywords: [] as KeywordMetricRow[],
  };
  const store: BingIngestStore = {
    async last() {
      return state.runs.at(-1) ?? null;
    },
    async record(r) {
      state.runs.push(r);
    },
    async upsertMetrics(rows) {
      state.metrics.push(...rows);
    },
    async backlinkFirstSeen() {
      return new Map([...state.backlinks.values()].map((b) => [backlinkKey(b.source_url, b.target_url), b.first_seen]));
    },
    async upsertBacklinks(rows) {
      for (const r of rows) state.backlinks.set(backlinkKey(r.source_url, r.target_url), r);
    },
    async upsertCrawlIssues(rows) {
      state.crawl.push(...rows);
    },
    async trackedQueries() {
      return ["custom pillow singapore"];
    },
    async upsertKeywordMetrics(rows) {
      state.keywords.push(...rows);
    },
  };
  return { store, state };
}

function fakeBing(links: Record<string, { Url: string; AnchorText: string }[][]>, overrides: Partial<BingWebmaster> = {}) {
  const calls: string[] = [];
  const targets = Object.keys(links);
  const client: BingWebmaster = {
    async queryStats() {
      calls.push("queryStats");
      return [{ Query: "custom pillow", Date: day("2026-12-01"), Impressions: 5, Clicks: 1, AvgImpressionPosition: 6, AvgClickPosition: 6 }];
    },
    async pageStats() {
      calls.push("pageStats");
      return [];
    },
    async linkCounts(page) {
      calls.push(`linkCounts:${page}`);
      return { Links: targets.slice(page, page + 1).map((Url) => ({ Url, Count: 1 })), TotalPages: targets.length };
    },
    async urlLinks(link, page) {
      calls.push(`urlLinks:${link}:${page}`);
      return { Details: links[link]![page] ?? [], TotalPages: links[link]!.length };
    },
    async crawlIssues() {
      calls.push("crawlIssues");
      return [{ Url: "https://www.mpillow.com/old", HttpCode: 404, Issues: 4, InLinks: 2 }];
    },
    async keywordStats(q, country, language) {
      calls.push(`keywordStats:${q}:${country}:${language}`);
      return [{ Query: q, Date: day("2026-11-30"), Impressions: 12, BroadImpressions: 40 }];
    },
    ...overrides,
  };
  return { client, calls };
}

const GUIDE = "https://www.mpillow.com/en-sg/guides/neck-pain";
const SHOP = "https://www.mpillow.com/en-sg/shop";

describe("the weekly Bing pull", () => {
  it("follows every page of linked pages and of each page's links, and stores each link once", async () => {
    const { store, state } = memoryStore();
    const { client, calls } = fakeBing({
      [GUIDE]: [[{ Url: "https://blog.example.sg/sleep", AnchorText: "Mpillow guide" }], [{ Url: "https://forum.sg/t/1", AnchorText: "" }]],
      [SHOP]: [[{ Url: "https://blog.example.sg/sleep", AnchorText: "shop" }]],
    });
    const result = await runBingIngest(store, client, { now: MONDAY });

    expect(calls.filter((c) => c.startsWith("linkCounts") || c.startsWith("urlLinks"))).toEqual([
      "linkCounts:0",
      "linkCounts:1",
      `urlLinks:${GUIDE}:0`,
      `urlLinks:${GUIDE}:1`,
      `urlLinks:${SHOP}:0`,
    ]);
    expect(result).toEqual({ ok: true, queries: 1, pages: 0, backlinks: 3, crawlIssues: 1, keywords: 1, errors: [] });
    expect([...state.backlinks.values()].map((b) => [b.source_host, b.target_url, b.anchor, b.first_seen])).toEqual([
      ["blog.example.sg", GUIDE, "Mpillow guide", "2026-12-07"],
      ["forum.sg", GUIDE, "", "2026-12-07"],
      ["blog.example.sg", SHOP, "shop", "2026-12-07"],
    ]);
    expect(state.crawl).toEqual([{ seen_on: "2026-12-07", url: "https://www.mpillow.com/old", http_code: 404, issues: ["Code4xx"], in_links: 2 }]);
    expect(state.keywords).toEqual([
      { date: "2026-11-30", keyword: "custom pillow singapore", source: "bing", country: "sg", language: "en-SG", impressions: 12, broad_impressions: 40 },
    ]);
    expect(calls).toContain("keywordStats:custom pillow singapore:sg:en-SG");
  });

  it("keeps a link's first-seen date on the next week's pull and moves its last-seen date", async () => {
    const { store, state } = memoryStore();
    const { client } = fakeBing({ [GUIDE]: [[{ Url: "https://blog.example.sg/sleep", AnchorText: "guide" }]] });
    await runBingIngest(store, client, { now: MONDAY });
    await runBingIngest(store, client, { now: NEXT_MONDAY });
    expect([...state.backlinks.values()]).toEqual([
      expect.objectContaining({ first_seen: "2026-12-07", last_seen: "2026-12-14" }),
    ]);
  });

  it("never stores a link from our own site, a payment page or an AI assistant", async () => {
    const { store, state } = memoryStore();
    const { client } = fakeBing({
      [GUIDE]: [
        [
          { Url: "https://www.mpillow.com/en-sg/shop", AnchorText: "shop" },
          { Url: "https://checkout.stripe.com/c/pay/x", AnchorText: "" },
          { Url: "https://chatgpt.com/share/abc", AnchorText: "" },
          { Url: "https://blog.example.sg/sleep", AnchorText: "guide" },
        ],
      ],
    });
    await runBingIngest(store, client, { now: MONDAY });
    expect([...state.backlinks.values()].map((row) => row.source_host)).toEqual(["blog.example.sg"]);
  });

  it("calls nothing again in the same week", async () => {
    const { store } = memoryStore({ source: "bing", ran_at: MONDAY, ok_at: MONDAY, note: null });
    const { client, calls } = fakeBing({});
    expect(await runBingIngest(store, client, { now: "2026-12-09T02:00:00.000Z" })).toEqual({ ok: true, skipped: "ran this week" });
    expect(calls).toEqual([]);
  });

  it("stores the parts that worked when one fails, and tries the week again tomorrow", async () => {
    const { store, state } = memoryStore();
    const { client } = fakeBing(
      { [GUIDE]: [[{ Url: "https://blog.example.sg/sleep", AnchorText: "guide" }]] },
      {
        async urlLinks() {
          throw new Error("Bing GetUrlLinks 400: bad link");
        },
      },
    );
    const result = await runBingIngest(store, client, { now: MONDAY });
    expect(result).toMatchObject({ ok: false, queries: 1, backlinks: 0, crawlIssues: 1, keywords: 1 });
    expect("errors" in result && result.errors).toEqual(["backlinks: Bing GetUrlLinks 400: bad link"]);
    expect(state.metrics).toHaveLength(1);
    expect(state.runs.at(-1)).toEqual({ source: "bing", ran_at: MONDAY, ok_at: null, note: "backlinks: Bing GetUrlLinks 400: bad link" });
  });
});
