import type { SupabaseClient } from "@supabase/supabase-js";
import {
  bingDate,
  crawlIssueNames,
  createBingWebmaster,
  getBingConfig,
  type BingStatsRow,
  type BingWebmaster,
} from "@/lib/bing/webmaster";
import { createSupabaseSeoMetricsStore, type SeoMetricRow } from "@/lib/seo-metrics/ingest-gsc";
import { backlinkKey, isExcludedHost } from "@/lib/seo-metrics/referring-domains";
import {
  createSupabaseSourceRunStore,
  recordSourceRun,
  weeklyRunDue,
  type SourceRunStore,
} from "@/lib/seo-metrics/source-runs";

export const BING_SOURCE = "bing_web";
export const KEYWORD_MARKET = { country: "sg", language: "en-SG" } as const;
// ponytail: 200 linked pages × 20 result pages bounds one weekly pull for a small site; a site with
// more inbound links raises these or spreads the pull over several days.
export const MAX_LINKED_PAGES = 200;
export const MAX_LINK_RESULT_PAGES = 20;

export type BacklinkRow = {
  via: "bing";
  source_url: string;
  target_url: string;
  source_host: string;
  anchor: string;
  first_seen: string;
  last_seen: string;
};

export type CrawlIssueRow = {
  seen_on: string;
  url: string;
  http_code: number | null;
  issues: string[];
  in_links: number | null;
};

export type KeywordMetricRow = {
  date: string;
  keyword: string;
  source: "bing";
  country: string;
  language: string;
  impressions: number;
  broad_impressions: number;
};

export type BingIngestStore = SourceRunStore & {
  upsertMetrics(rows: SeoMetricRow[]): Promise<void>;
  backlinkFirstSeen(): Promise<Map<string, string>>;
  upsertBacklinks(rows: BacklinkRow[]): Promise<void>;
  upsertCrawlIssues(rows: CrawlIssueRow[]): Promise<void>;
  trackedQueries(): Promise<string[]>;
  upsertKeywordMetrics(rows: KeywordMetricRow[]): Promise<void>;
};

export type BingIngestSummary =
  | { ok: true; skipped: string }
  | {
      ok: boolean;
      queries: number;
      pages: number;
      backlinks: number;
      crawlIssues: number;
      keywords: number;
      errors: string[];
    };

export { backlinkKey };

export function statsToMetricRows(rows: BingStatsRow[], dimension: "query" | "page"): SeoMetricRow[] {
  const merged = new Map<string, SeoMetricRow & { extra: { click_position_sum: number } }>();
  for (const r of rows) {
    const date = bingDate(r.Date);
    const id = `${date}\t${r.Query}`;
    const row = merged.get(id) ?? {
      date,
      source: BING_SOURCE,
      dimension,
      key: r.Query,
      clicks: 0,
      impressions: 0,
      position_sum: 0,
      extra: { click_position_sum: 0 },
    };
    row.clicks += r.Clicks;
    row.impressions += r.Impressions;
    row.position_sum += r.AvgImpressionPosition * r.Impressions;
    row.extra.click_position_sum += r.AvgClickPosition * r.Clicks;
    merged.set(id, row);
  }
  return [...merged.values()];
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export async function pullBacklinks(client: BingWebmaster): Promise<{ source: string; target: string; anchor: string }[]> {
  const targets: string[] = [];
  for (let page = 0; targets.length < MAX_LINKED_PAGES; page++) {
    const counts = await client.linkCounts(page);
    targets.push(...(counts.Links ?? []).filter((l) => l.Count > 0).map((l) => l.Url));
    if (page + 1 >= counts.TotalPages) break;
  }
  const found: { source: string; target: string; anchor: string }[] = [];
  for (const target of targets.slice(0, MAX_LINKED_PAGES)) {
    for (let page = 0; page < MAX_LINK_RESULT_PAGES; page++) {
      const details = await client.urlLinks(target, page);
      found.push(...(details.Details ?? []).map((d) => ({ source: d.Url, target, anchor: d.AnchorText ?? "" })));
      if (page + 1 >= details.TotalPages) break;
    }
  }
  return found;
}

export function toBacklinkRows(
  found: { source: string; target: string; anchor: string }[],
  firstSeen: Map<string, string>,
  today: string,
): BacklinkRow[] {
  const rows = new Map<string, BacklinkRow>();
  for (const link of found) {
    const source_host = hostOf(link.source);
    if (!source_host || isExcludedHost(source_host)) continue;
    const key = backlinkKey(link.source, link.target);
    const seen = rows.get(key);
    if (seen && seen.anchor) continue;
    rows.set(key, {
      via: "bing",
      source_url: link.source,
      target_url: link.target,
      source_host,
      anchor: link.anchor.trim(),
      first_seen: firstSeen.get(key) ?? today,
      last_seen: today,
    });
  }
  return [...rows.values()];
}

export async function runBingIngest(
  store: BingIngestStore,
  client: BingWebmaster,
  opts: { now: string },
): Promise<BingIngestSummary> {
  const last = await store.last("bing");
  if (!weeklyRunDue(last?.ok_at ?? null, opts.now)) return { ok: true, skipped: "ran this week" };
  const today = opts.now.slice(0, 10);
  const errors: string[] = [];
  const attempt = async (part: string, work: () => Promise<number>): Promise<number> => {
    try {
      return await work();
    } catch (e) {
      errors.push(`${part}: ${e instanceof Error ? e.message : "failed"}`);
      return 0;
    }
  };

  const queries = await attempt("query stats", async () => {
    const rows = statsToMetricRows(await client.queryStats(), "query");
    await store.upsertMetrics(rows);
    return rows.length;
  });
  const pages = await attempt("page stats", async () => {
    const rows = statsToMetricRows(await client.pageStats(), "page");
    await store.upsertMetrics(rows);
    return rows.length;
  });
  const backlinks = await attempt("backlinks", async () => {
    const rows = toBacklinkRows(await pullBacklinks(client), await store.backlinkFirstSeen(), today);
    await store.upsertBacklinks(rows);
    return rows.length;
  });
  const crawlIssues = await attempt("crawl issues", async () => {
    const rows = new Map<string, CrawlIssueRow>();
    for (const i of await client.crawlIssues()) {
      rows.set(i.Url, {
        seen_on: today,
        url: i.Url,
        http_code: i.HttpCode ?? null,
        issues: crawlIssueNames(i.Issues),
        in_links: i.InLinks ?? null,
      });
    }
    await store.upsertCrawlIssues([...rows.values()]);
    return rows.size;
  });
  const keywords = await attempt("keyword stats", async () => {
    const rows = new Map<string, KeywordMetricRow>();
    for (const keyword of await store.trackedQueries()) {
      for (const s of await client.keywordStats(keyword, KEYWORD_MARKET.country, KEYWORD_MARKET.language)) {
        const date = bingDate(s.Date);
        rows.set(`${date}\t${keyword}`, {
          date,
          keyword,
          source: "bing",
          ...KEYWORD_MARKET,
          impressions: s.Impressions,
          broad_impressions: s.BroadImpressions,
        });
      }
    }
    await store.upsertKeywordMetrics([...rows.values()]);
    return rows.size;
  });

  await recordSourceRun(store, "bing", opts.now, last?.ok_at ?? null, errors.length ? errors.join("; ") : null);
  return { ok: errors.length === 0, queries, pages, backlinks, crawlIssues, keywords, errors };
}

const PAGE = 1000;

async function upsertAll(admin: SupabaseClient, table: string, rows: object[], onConflict: string) {
  for (let i = 0; i < rows.length; i += PAGE) {
    const { error } = await admin.from(table).upsert(rows.slice(i, i + PAGE), { onConflict });
    if (error) throw new Error(`${table} upsert: ${error.message}`);
  }
}

export function createSupabaseBingIngestStore(admin: SupabaseClient): BingIngestStore {
  const metrics = createSupabaseSeoMetricsStore(admin);
  return {
    ...createSupabaseSourceRunStore(admin),
    upsertMetrics: (rows) => metrics.upsert(rows),
    async backlinkFirstSeen() {
      const out = new Map<string, string>();
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await admin
          .from("seo_backlinks")
          .select("source_url, target_url, first_seen")
          .eq("via", "bing")
          .order("source_url", { ascending: true })
          .order("target_url", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw new Error(`seo_backlinks read: ${error.message}`);
        for (const r of (data ?? []) as { source_url: string; target_url: string; first_seen: string }[]) {
          out.set(backlinkKey(r.source_url, r.target_url), r.first_seen);
        }
        if (!data || data.length < PAGE) return out;
      }
    },
    upsertBacklinks: (rows) => upsertAll(admin, "seo_backlinks", rows, "via,source_url,target_url"),
    upsertCrawlIssues: (rows) => upsertAll(admin, "seo_bing_crawl_issues", rows, "seen_on,url"),
    async trackedQueries() {
      const { data, error } = await admin.from("seo_target_queries").select("query").order("query");
      if (error) throw new Error(`seo_target_queries read: ${error.message}`);
      return (data ?? []).map((r: { query: string }) => r.query);
    },
    upsertKeywordMetrics: (rows) =>
      upsertAll(admin, "seo_keyword_metrics", rows, "date,keyword,source,country,language"),
  };
}

export async function runBingIngestFromEnv(admin: SupabaseClient, now: string): Promise<BingIngestSummary> {
  const config = getBingConfig();
  if (!config) return { ok: true, skipped: "BING_WEBMASTER_API_KEY not set" };
  return runBingIngest(createSupabaseBingIngestStore(admin), createBingWebmaster(config), { now });
}
