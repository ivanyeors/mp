import type { SupabaseClient } from "@supabase/supabase-js";
import { AD_SPEND_TABLE, GOOGLE_PLATFORM } from "@/lib/analytics/ad-spend/ingest";
import {
  attributeGoogleAdsOrders,
  buildGoogleAdsReport,
  type AdsAttribution,
  type AdsOrder,
  type AdsOrderLine,
  type AdsOrderMoney,
  type AdsSpendInput,
  type AdsTouch,
  type AdsVisit,
  type GoogleAdsReport,
} from "@/lib/analytics/google-ads-report";
import { loadFirstVisits } from "@/lib/analytics/journey/first-touch";
import { sgDate, type SgMonthRange } from "@/lib/analytics/sg-calendar";
import { selectAll, selectAllIn } from "@/lib/supabase/select-all";

type SpendRow = Omit<AdsSpendInput, "cost" | "clicks"> & { cost: unknown; clicks: unknown; fetched_at: string };

type ItemRow = {
  order_id: string;
  kind: string | null;
  total_price: unknown;
  unit_cost: unknown;
  total_cost: unknown;
  returned_quantity: unknown;
};

function money(n: unknown): number {
  const v = typeof n === "number" ? n : Number.parseFloat(String(n ?? ""));
  return Number.isFinite(v) ? v : 0;
}

function moneyOrNull(n: unknown): number | null {
  if (n == null || n === "") return null;
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}

export function lineOf(row: ItemRow): AdsOrderLine {
  const totalCost = moneyOrNull(row.total_cost);
  const restocked = (moneyOrNull(row.unit_cost) ?? 0) * Math.max(0, Number(row.returned_quantity ?? 0));
  const cost = totalCost == null ? null : Math.max(0, totalCost - restocked);
  return { gross: money(row.total_price), cost: row.kind === "service" ? (cost ?? 0) : cost };
}

export async function loadGoogleAdsReport(
  admin: SupabaseClient,
  range: SgMonthRange,
  attribution: AdsAttribution,
): Promise<{ report: GoogleAdsReport; hasSpend: boolean; lastSyncedAt: string | null }> {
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
      cost: money(r.cost),
      currency: r.currency,
      clicks: money(r.clicks),
    }));

  const orders = (await selectAll(() =>
    admin
      .from("orders")
      .select("id,paid_at")
      .not("paid_at", "is", null)
      .gte("paid_at", range.from.toISOString())
      .lt("paid_at", range.toExclusive.toISOString())
      .order("id", { ascending: true }),
  )) as unknown as AdsOrder[];

  const visits = (await selectAllIn(
    orders.map((o) => String(o.id)),
    (chunk) =>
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

  const attributed = attributeGoogleAdsOrders({ from, to, orders, visits, firstVisits, attribution });
  const ids = [...attributed.keys()];
  const [marginRows, itemRows] = await Promise.all([
    selectAllIn(ids, (chunk) =>
      admin.from("order_margins").select("order_id,cogs,gross_margin").in("order_id", chunk).order("order_id"),
    ) as unknown as Promise<Array<{ order_id: string; cogs: unknown; gross_margin: unknown }>>,
    selectAllIn(ids, (chunk) =>
      admin
        .from("order_items")
        .select("id,order_id,kind,total_price,unit_cost,total_cost,returned_quantity")
        .in("order_id", chunk)
        .order("id"),
    ) as unknown as Promise<ItemRow[]>,
  ]);

  const margins = new Map<string, AdsOrderMoney>();
  for (const m of marginRows) {
    margins.set(String(m.order_id), { productRevenue: money(m.gross_margin) + money(m.cogs), lines: [] });
  }
  for (const item of itemRows) {
    const id = String(item.order_id);
    const held = margins.get(id) ?? { productRevenue: 0, lines: [] };
    held.lines.push(lineOf(item));
    margins.set(id, held);
  }

  return {
    report: buildGoogleAdsReport({ from, to, spend, campaignNames, orders, visits, firstVisits, margins, attribution }),
    hasSpend: spend.length > 0,
    lastSyncedAt,
  };
}
