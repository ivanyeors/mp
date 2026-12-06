import { getSiteOrigin } from "@/lib/site-url";

export const BING_WEBMASTER_JSON = "https://ssl.bing.com/webmaster/api.svc/json";

export type BingConfig = { apiKey: string; siteUrl: string };

export function getBingConfig(): BingConfig | null {
  const apiKey = process.env.BING_WEBMASTER_API_KEY?.trim();
  return apiKey ? { apiKey, siteUrl: `${getSiteOrigin()}/` } : null;
}

export type BingStatsRow = {
  Query: string;
  Date: string;
  Impressions: number;
  Clicks: number;
  AvgImpressionPosition: number;
  AvgClickPosition: number;
};
export type BingLinkCounts = { Links: { Url: string; Count: number }[] | null; TotalPages: number };
export type BingLinkDetails = { Details: { Url: string; AnchorText: string | null }[] | null; TotalPages: number };
export type BingCrawlIssue = { Url: string; HttpCode: number | null; Issues: number; InLinks: number | null };
export type BingKeywordStats = { Query: string; Date: string; Impressions: number; BroadImpressions: number };

export type BingWebmaster = {
  queryStats(): Promise<BingStatsRow[]>;
  pageStats(): Promise<BingStatsRow[]>;
  linkCounts(page: number): Promise<BingLinkCounts>;
  urlLinks(link: string, page: number): Promise<BingLinkDetails>;
  crawlIssues(): Promise<BingCrawlIssue[]>;
  keywordStats(q: string, country: string, language: string): Promise<BingKeywordStats[]>;
};

export const CRAWL_ISSUE_FLAGS: [bit: number, name: string][] = [
  [1, "Code301"],
  [2, "Code302"],
  [4, "Code4xx"],
  [8, "Code5xx"],
  [16, "BlockedByRobotsTxt"],
  [32, "ContainsMalware"],
  [64, "ImportantUrlBlockedByRobotsTxt"],
  [128, "DnsErrors"],
  [256, "TimeOutErrors"],
];

export function crawlIssueNames(flags: number): string[] {
  return CRAWL_ISSUE_FLAGS.filter(([bit]) => (flags & bit) !== 0).map(([, name]) => name);
}

export function bingDate(value: string): string {
  const m = /\/Date\((-?\d+)(?:([+-])(\d{2})(\d{2}))?\)\//.exec(value);
  if (!m) throw new Error(`Bing date not understood: ${value}`);
  const offsetMinutes = m[2] ? (m[2] === "-" ? -1 : 1) * (Number(m[3]) * 60 + Number(m[4])) : 0;
  return new Date(Number(m[1]) + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

export function createBingWebmaster(config: BingConfig, fetchImpl: typeof fetch = fetch): BingWebmaster {
  async function call<T>(method: string, params: Record<string, string>): Promise<T> {
    const query = new URLSearchParams({ ...params, apikey: config.apiKey });
    const res = await fetchImpl(`${BING_WEBMASTER_JSON}/${method}?${query}`, {
      headers: { Accept: "application/json" },
    });
    const text = await res.text();
    let body: { d?: T; Message?: string } | null = null;
    try {
      body = JSON.parse(text) as { d?: T; Message?: string };
    } catch {
      body = null;
    }
    if (!res.ok || !body || !("d" in body)) {
      throw new Error(`Bing ${method} ${res.status}: ${body?.Message ?? text.slice(0, 200)}`);
    }
    return body.d as T;
  }
  const site = { siteUrl: config.siteUrl };
  return {
    queryStats: () => call("GetQueryStats", site),
    pageStats: () => call("GetPageStats", site),
    linkCounts: (page) => call("GetLinkCounts", { ...site, page: String(page) }),
    urlLinks: (link, page) => call("GetUrlLinks", { ...site, link, page: String(page) }),
    crawlIssues: () => call("GetCrawlIssues", site),
    keywordStats: (q, country, language) => call("GetKeywordStats", { q, country, language }),
  };
}
