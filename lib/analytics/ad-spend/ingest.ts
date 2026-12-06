import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createGa4Client,
  getGa4Config,
  type Ga4Client,
  type Ga4Report,
} from "@/lib/google/analytics-data";
import { sgDate } from "@/lib/analytics/sg-calendar";
import { addDays } from "@/lib/seo-metrics/dates";

export const AD_SPEND_TABLE = "ad_spend_daily";
export const AD_SPEND_KEY = ["platform", "spend_date", "campaign_id"] as const;
export const GOOGLE_PLATFORM = "google";
export const NOT_SET_CAMPAIGN = "(not set)";

export const REFETCH_DAYS = 7;
export const INITIAL_DAYS = 90;

export const AD_SPEND_DIMENSIONS = [
  "date",
  "sessionGoogleAdsCampaignId",
  "sessionGoogleAdsCampaignName",
] as const;
export const AD_SPEND_METRICS = ["advertiserAdCost", "advertiserAdClicks", "advertiserAdImpressions"] as const;

export type AdPlatform = typeof GOOGLE_PLATFORM;

export type AdSpendRow = {
  platform: AdPlatform;
  spend_date: string;
  campaign_id: string;
  campaign_name: string;
  cost: number;
  currency: string;
  clicks: number;
  impressions: number;
  fetched_at: string;
};

export type AdSpendStore = {
  latestDate(platform: AdPlatform): Promise<string | null>;
  upsert(rows: AdSpendRow[]): Promise<void>;
  removeStale(platform: AdPlatform, kept: Pick<AdSpendRow, "spend_date" | "campaign_id">[]): Promise<void>;
};

export const SG_TIME_ZONE = "Asia/Singapore";

export type AdSpendIngestSummary = {
  ok: true;
  startDate: string;
  endDate: string;
  rows: number;
  currency: string;
  timeZone: string | null;
};

const GA4_DATE = /^(\d{4})(\d{2})(\d{2})$/;
const CURRENCY = /^[A-Z]{3}$/;

function toCents(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function parseNumber(raw: string | undefined, what: string): number {
  const n = Number(raw);
  if (raw === undefined || raw.trim() === "" || !Number.isFinite(n)) {
    throw new Error(`GA4 report: ${what} "${raw ?? ""}" is not a number`);
  }
  return n;
}

function columnIndex(headers: { name: string }[] | undefined, name: string): number {
  const i = (headers ?? []).findIndex((h) => h.name === name);
  if (i < 0) throw new Error(`GA4 report has no ${name} column`);
  return i;
}

export function parseAdSpendReport(report: Ga4Report, fetchedAt: string): AdSpendRow[] {
  if (!report.rows?.length) return [];
  const currency = report.metadata?.currencyCode ?? "";
  if (!CURRENCY.test(currency)) throw new Error(`GA4 report currency "${currency}" is not an ISO 4217 code`);

  const [date, campaignId, campaignName] = AD_SPEND_DIMENSIONS.map((d) => columnIndex(report.dimensionHeaders, d));
  const [cost, clicks, impressions] = AD_SPEND_METRICS.map((m) => columnIndex(report.metricHeaders, m));

  const merged = new Map<string, AdSpendRow>();
  for (const row of report.rows ?? []) {
    const dims = row.dimensionValues ?? [];
    const mets = row.metricValues ?? [];
    const rawDate = dims[date]?.value ?? "";
    const day = GA4_DATE.exec(rawDate);
    if (!day) throw new Error(`GA4 report date "${rawDate}" is not YYYYMMDD`);
    const spend_date = `${day[1]}-${day[2]}-${day[3]}`;
    const campaign_id = dims[campaignId]?.value || NOT_SET_CAMPAIGN;
    const campaign_name = dims[campaignName]?.value || NOT_SET_CAMPAIGN;
    const parsed = {
      cost: parseNumber(mets[cost]?.value, "advertiserAdCost"),
      clicks: parseNumber(mets[clicks]?.value, "advertiserAdClicks"),
      impressions: parseNumber(mets[impressions]?.value, "advertiserAdImpressions"),
    };

    const key = `${spend_date}|${campaign_id}`;
    const seen = merged.get(key);
    if (seen) {
      seen.cost += parsed.cost;
      seen.clicks += parsed.clicks;
      seen.impressions += parsed.impressions;
      if (campaign_name !== NOT_SET_CAMPAIGN) seen.campaign_name = campaign_name;
    } else {
      merged.set(key, {
        platform: GOOGLE_PLATFORM,
        spend_date,
        campaign_id,
        campaign_name,
        ...parsed,
        currency,
        fetched_at: fetchedAt,
      });
    }
  }

  return [...merged.values()]
    .map((r) => ({ ...r, cost: toCents(r.cost) }))
    .filter((r) => !(r.campaign_id === NOT_SET_CAMPAIGN && r.cost === 0))
    .sort((a, b) => a.spend_date.localeCompare(b.spend_date) || a.campaign_id.localeCompare(b.campaign_id));
}

export function planAdSpendWindow(latest: string | null, today: string): { startDate: string; endDate: string } {
  const earliest = addDays(today, -(INITIAL_DAYS - 1));
  if (!latest) return { startDate: earliest, endDate: today };
  const from = addDays(latest < today ? latest : today, -(REFETCH_DAYS - 1));
  return { startDate: from < earliest ? earliest : from, endDate: today };
}

export async function runAdSpendIngest(
  store: AdSpendStore,
  client: Ga4Client,
  opts: { today: string; now: string },
): Promise<AdSpendIngestSummary | { ok: false; error: string }> {
  const window = planAdSpendWindow(await store.latestDate(GOOGLE_PLATFORM), opts.today);
  const report = await client.runReport({
    ...window,
    dimensions: AD_SPEND_DIMENSIONS,
    metrics: AD_SPEND_METRICS,
  });
  const timeZone = report.metadata?.timeZone;
  if (timeZone !== undefined ? timeZone !== SG_TIME_ZONE : (report.rows?.length ?? 0) > 0) {
    return { ok: false, error: `GA4 property time zone is ${timeZone ?? "not reported"}; set it to ${SG_TIME_ZONE}` };
  }
  const rows = parseAdSpendReport(report, opts.now);
  await store.upsert(rows);
  await store.removeStale(GOOGLE_PLATFORM, rows);
  return {
    ok: true,
    ...window,
    rows: rows.length,
    currency: report.metadata?.currencyCode ?? "",
    timeZone: report.metadata?.timeZone ?? null,
  };
}

const UPSERT_BATCH = 1000;

function postgrestList(values: string[]): string {
  return `(${values.map((v) => `"${v.replace(/[\\"]/g, (c) => `\\${c}`)}"`).join(",")})`;
}

export function createSupabaseAdSpendStore(admin: SupabaseClient): AdSpendStore {
  return {
    async latestDate(platform) {
      const { data, error } = await admin
        .from(AD_SPEND_TABLE)
        .select("spend_date")
        .eq("platform", platform)
        .order("spend_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`${AD_SPEND_TABLE} latest: ${error.message}`);
      return (data?.spend_date as string | undefined) ?? null;
    },
    async upsert(rows) {
      for (let i = 0; i < rows.length; i += UPSERT_BATCH) {
        const { error } = await admin
          .from(AD_SPEND_TABLE)
          .upsert(rows.slice(i, i + UPSERT_BATCH), { onConflict: AD_SPEND_KEY.join(",") });
        if (error) throw new Error(`${AD_SPEND_TABLE} upsert: ${error.message}`);
      }
    },
    async removeStale(platform, kept) {
      const keptByDay = new Map<string, string[]>();
      for (const r of kept) keptByDay.set(r.spend_date, [...(keptByDay.get(r.spend_date) ?? []), r.campaign_id]);
      for (const [day, ids] of keptByDay) {
        const { error } = await admin
          .from(AD_SPEND_TABLE)
          .delete()
          .eq("platform", platform)
          .eq("spend_date", day)
          .not("campaign_id", "in", postgrestList(ids));
        if (error) throw new Error(`${AD_SPEND_TABLE} remove stale: ${error.message}`);
      }
    },
  };
}

export async function runAdSpendIngestFromEnv(
  admin: SupabaseClient,
  now: Date = new Date(),
): Promise<AdSpendIngestSummary | { ok: false; error: string } | { ok: true; skipped: "not configured" }> {
  const config = getGa4Config();
  if (!config) return { ok: true, skipped: "not configured" };
  return runAdSpendIngest(createSupabaseAdSpendStore(admin), createGa4Client(config), {
    today: sgDate(now),
    now: now.toISOString(),
  });
}
