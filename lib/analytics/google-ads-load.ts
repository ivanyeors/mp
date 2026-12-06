import type { SupabaseClient } from "@supabase/supabase-js";
import { AD_SPEND_TABLE, GOOGLE_PLATFORM } from "@/lib/analytics/ad-spend/ingest";
import {
  buildGoogleAdsReport,
  spendCurrencies,
  type AdsAttribution,
  type AdsSpendInput,
  type AdsTouch,
  type AdsVisit,
  type GoogleAdsReport,
} from "@/lib/analytics/google-ads-report";
import { loadFirstVisits } from "@/lib/analytics/journey/first-touch";
import { loadSoldOrdersById } from "@/lib/analytics/sales-report";
import { sgDate, type SgMonthRange } from "@/lib/analytics/sg-calendar";
import { selectAll, selectAllIn } from "@/lib/supabase/select-all";

type SpendRow = Omit<AdsSpendInput, "cost" | "clicks"> & { cost: unknown; clicks: unknown; fetched_at: string };

const toNumber = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
};

export type GoogleAdsLoad =
  | { kind: "report"; report: GoogleAdsReport; hasSpend: boolean; lastSyncedAt: string | null }
  | { kind: "mixed_currency"; currencies: string[]; lastSyncedAt: string | null };

export async function loadGoogleAdsReport(
  admin: SupabaseClient,
  range: SgMonthRange,
  attribution: AdsAttribution,
  now: Date = new Date(),
): Promise<GoogleAdsLoad> {
  const from = sgDate(range.from);
  const to = sgDate(new Date(range.toExclusive.getTime() - 1));

  // ponytail: reads every Google spend row for campaign names and last sync; fine for years of daily rows per campaign.
  // Upgrade: a view of distinct campaign ids and max(fetched_at) once this reads slowly.
  const stored = (await selectAll(() =>
    admin
      .from(AD_SPEND_TABLE)
      .select("spend_date,campaign_id,campaign_name,cost,currency,clicks,fetched_at")
      .eq("platform", GOOGLE_PLATFORM)
      .order("spend_date", { ascending: true })
      .order("campaign_id", { ascending: true }),
  )) as unknown as SpendRow[];

  const campaignNames = new Map<string, string>();
  let lastSyncedAt: string | null = null;
  for (const r of stored) {
    if (r.campaign_name) campaignNames.set(r.campaign_id, r.campaign_name);
    if (!lastSyncedAt || Date.parse(r.fetched_at) > Date.parse(lastSyncedAt)) lastSyncedAt = r.fetched_at;
  }
  const spend: AdsSpendInput[] = stored
    .filter((r) => r.spend_date >= from && r.spend_date <= to)
    .map((r) => ({
      spend_date: r.spend_date,
      campaign_id: r.campaign_id,
      campaign_name: r.campaign_name,
      cost: toNumber(r.cost),
      currency: r.currency,
      clicks: toNumber(r.clicks),
    }));

  const currencies = spendCurrencies(spend, from, to);
  if (currencies.length > 1) return { kind: "mixed_currency", currencies, lastSyncedAt };

  const sales = await loadSoldOrdersById(admin, range);
  const visits = (await selectAllIn([...sales.keys()], (chunk) =>
    admin
      .from("analytics_visits")
      .select("id,visitor_id,converted_order_id,entry_click_id_kind,entry_campaign,started_at")
      .in("converted_order_id", chunk)
      .order("started_at", { ascending: true }),
  )) as unknown as AdsVisit[];

  let firstVisits: Map<string, AdsTouch> | undefined;
  if (attribution === "first" && visits.length) {
    firstVisits = await loadFirstVisits(admin, visits.map((v) => v.visitor_id));
  }

  return {
    kind: "report",
    report: buildGoogleAdsReport({ from, to, today: sgDate(now), spend, campaignNames, sales, visits, firstVisits, attribution }),
    hasSpend: spend.length > 0,
    lastSyncedAt,
  };
}
