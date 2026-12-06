"use server";

import { assertAdmin } from "@/lib/auth/admin";
import { supabaseAdmin } from "@/lib/supabase/server";
import { selectAll } from "@/lib/supabase/select-all";
import { singaporeDate } from "@/lib/analytics/channel-mix";
import { parseSearchHealthRange } from "@/lib/seo-metrics/search-health-range";
import {
  buildSiteHealth,
  siteHealthAsText,
  type BingCrawlIssueReportRow,
  type SiteAuditReportRow,
} from "@/lib/seo-metrics/site-health";
import { buildPageSpeedReport, type PageSpeedReportRow } from "@/lib/seo-metrics/page-speed-report";
import {
  BING_KEYWORD_SOURCE,
  loadBingVisibility,
  type KeywordMetricReportRow,
  type MetricRollup,
} from "@/lib/seo-metrics/bing-visibility";
import { BING_SOURCE, KEYWORD_MARKET } from "@/lib/seo-metrics/ingest-bing";
import { loadStrikingDistance } from "@/lib/seo-metrics/striking-distance";
import type { SourceRun, WeeklySource } from "@/lib/seo-metrics/source-runs";

const rollup: MetricRollup = async ({ source, dimension, from, to }) => {
  const rows = await selectAll<{ key: string; clicks: number; impressions: number; position_sum: number }>(() =>
    supabaseAdmin()
      .rpc("seo_metric_rollup", { p_source: source, p_dimension: dimension, p_from: from, p_to: to })
      .order("key", { ascending: true }),
  );
  return rows.map((r) => ({
    key: r.key,
    clicks: Number(r.clicks),
    impressions: Number(r.impressions),
    position_sum: Number(r.position_sum),
  }));
};

async function newestDate({ source, dimension }: { source: string; dimension: string }): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("seo_daily_metrics")
    .select("date")
    .eq("source", source)
    .eq("dimension", dimension)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`seo_daily_metrics: ${error.message}`);
  return (data?.date as string | undefined) ?? null;
}

async function trackedSearches(): Promise<string[]> {
  const { data, error } = await supabaseAdmin().from("seo_target_queries").select("query").order("query", { ascending: true });
  if (error) throw new Error(`seo_target_queries: ${error.message}`);
  return (data ?? []).map((t) => t.query as string);
}

async function sourceRun(source: WeeklySource): Promise<Omit<SourceRun, "source"> | null> {
  const { data, error } = await supabaseAdmin()
    .from("seo_source_runs")
    .select("ran_at, ok_at, note")
    .eq("source", source)
    .maybeSingle();
  if (error) throw new Error(`seo_source_runs: ${error.message}`);
  return data as Omit<SourceRun, "source"> | null;
}

export async function getSiteHealth() {
  await assertAdmin("analytics");
  const admin = supabaseAdmin();
  const audits = await selectAll<SiteAuditReportRow>(() =>
    admin
      .from("seo_site_audits")
      .select("url, status_code, title, issues, audited_at, attempted_at, error")
      .eq("in_sitemap", true)
      .order("url", { ascending: true }),
  );
  const { data: newest, error } = await admin
    .from("seo_bing_crawl_issues")
    .select("seen_on")
    .order("seen_on", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`seo_bing_crawl_issues: ${error.message}`);
  const crawl = newest
    ? await selectAll<BingCrawlIssueReportRow>(() =>
        admin
          .from("seo_bing_crawl_issues")
          .select("seen_on, url, http_code, issues, in_links")
          .eq("seen_on", newest.seen_on)
          .order("url", { ascending: true }),
      )
    : [];
  const bingRun = await sourceRun("bing");
  const report = buildSiteHealth(audits, crawl, bingRun?.ok_at ?? null);
  return { ...report, text: siteHealthAsText(report) };
}

export async function getPageSpeed() {
  await assertAdmin("analytics");
  const admin = supabaseAdmin();
  const rows = await selectAll<PageSpeedReportRow>(() =>
    admin
      .from("seo_page_speed")
      .select("date, url, strategy, lab_score, lab_lcp_ms, lab_cls, field_lcp_ms, field_inp_ms, field_cls")
      .eq("strategy", "mobile")
      .order("date", { ascending: true })
      .order("url", { ascending: true }),
  );
  return { ...buildPageSpeedReport(rows), run: await sourceRun("pagespeed") };
}

export async function getBingVisibility(input: { range: string }) {
  await assertAdmin("analytics");
  const range = parseSearchHealthRange(input?.range);
  const today = singaporeDate(new Date().toISOString());
  const admin = supabaseAdmin();

  const keywords = await selectAll<KeywordMetricReportRow>(() =>
    admin
      .from("seo_keyword_metrics")
      .select("date, keyword, source, impressions")
      .eq("source", BING_KEYWORD_SOURCE)
      .eq("country", KEYWORD_MARKET.country)
      .eq("language", KEYWORD_MARKET.language)
      .order("date", { ascending: true })
      .order("keyword", { ascending: true }),
  );

  const visibility = await loadBingVisibility(rollup, { range, today, tracked: await trackedSearches(), keywords });
  return {
    ...visibility,
    lastDate: await newestDate({ source: BING_SOURCE, dimension: "query" }),
    run: await sourceRun("bing"),
  };
}

export async function getStrikingDistance() {
  await assertAdmin("analytics");
  return loadStrikingDistance({ newestDate, rollup }, await trackedSearches());
}
