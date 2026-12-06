import type { AdSpendRow } from "@/lib/analytics/ad-spend/ingest";
import { singaporeDate } from "@/lib/analytics/channel-mix";
import { addDays } from "@/lib/seo-metrics/dates";

export const GOOGLE_CLICK_ID_KINDS = ["gclid", "gbraid", "wbraid"] as const;
export const CAMPAIGN_NOT_TAGGED = "Campaign not tagged";
export const REPORT_CURRENCY = "SGD";
export const NO_FIGURE = "—";

export type AdsAttribution = "last" | "first";

export function parseAdsAttribution(value: unknown): AdsAttribution {
  return value === "first" ? "first" : "last";
}

export type AdsSpendInput = Pick<AdSpendRow, "spend_date" | "campaign_id" | "campaign_name" | "cost" | "currency" | "clicks">;

export type AdsTouch = { entry_click_id_kind?: string | null; entry_campaign: string | null };

export type AdsVisit = AdsTouch & { id: string; visitor_id: string; converted_order_id: string | null };

export type AdsOrder = { id: string; paid_at: string | null };

export type AdsOrderLine = { gross: number; cost: number | null };

export type AdsOrderMoney = { productRevenue: number; lines: AdsOrderLine[] };

export type AdsFigures = {
  spend: number;
  clicks: number;
  orders: number;
  revenue: number;
  roas: number | null;
  costPerOrder: number | null;
};

export type AdsCostFigures = AdsFigures & {
  grossMargin: number;
  uncostedRevenue: number;
  marginAfterAdSpend: number | null;
};

export type AdsCampaign<F extends AdsFigures> = F & { campaignId: string | null; name: string };

export type AdsDay = { date: string; spend: number; revenue: number };

export type AdsReport<F extends AdsFigures> = {
  from: string;
  to: string;
  attribution: AdsAttribution;
  currency: string | null;
  comparable: boolean;
  totals: F;
  campaigns: AdsCampaign<F>[];
  days: AdsDay[];
};

export type GoogleAdsReport = AdsReport<AdsCostFigures>;
export type GoogleAdsReportWithoutCost = AdsReport<AdsFigures>;

export type GoogleAdsResponse =
  | { ok: true; state: "not_configured" }
  | {
      ok: true;
      state: "no_spend" | "spend";
      canSeeCost: true;
      lastSyncedAt: string | null;
      report: GoogleAdsReport;
    }
  | {
      ok: true;
      state: "no_spend" | "spend";
      canSeeCost: false;
      lastSyncedAt: string | null;
      report: GoogleAdsReportWithoutCost;
    };

export function isGoogleClick(kind: string | null | undefined): boolean {
  const k = kind?.trim().toLowerCase() ?? "";
  return (GOOGLE_CLICK_ID_KINDS as readonly string[]).includes(k);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function ratio(numerator: number, denominator: number): number | null {
  if (!(denominator > 0) || !Number.isFinite(numerator)) return null;
  const r = numerator / denominator;
  return Number.isFinite(r) ? r : null;
}

export function formatRoas(roas: number | null): string {
  return roas === null || !Number.isFinite(roas) ? NO_FIGURE : `${roas.toFixed(roas >= 10 ? 1 : 2)}×`;
}

export function inPeriod(paidAt: string | null, from: string, to: string): boolean {
  if (!paidAt || Number.isNaN(Date.parse(paidAt))) return false;
  const day = singaporeDate(paidAt);
  return day >= from && day <= to;
}

export function orderMoney(money: AdsOrderMoney | undefined): { revenue: number; costedRevenue: number; cogs: number; uncostedRevenue: number } {
  const out = { revenue: 0, costedRevenue: 0, cogs: 0, uncostedRevenue: 0 };
  if (!money) return out;
  const gross = money.lines.reduce((sum, l) => sum + Math.max(0, l.gross), 0);
  const revenue = Math.max(0, money.productRevenue);
  for (const l of money.lines) {
    const share = gross > 0 ? (revenue * Math.max(0, l.gross)) / gross : revenue / money.lines.length;
    out.revenue += share;
    if (l.cost == null) out.uncostedRevenue += share;
    else {
      out.costedRevenue += share;
      out.cogs += l.cost;
    }
  }
  return out;
}

export function attributeGoogleAdsOrders(input: {
  from: string;
  to: string;
  orders: AdsOrder[];
  visits: AdsVisit[];
  firstVisits?: Map<string, AdsTouch>;
  attribution: AdsAttribution;
}): Map<string, AdsTouch> {
  const payingVisit = new Map<string, AdsVisit>();
  for (const v of input.visits) {
    if (v.converted_order_id && !payingVisit.has(v.converted_order_id)) payingVisit.set(v.converted_order_id, v);
  }
  const out = new Map<string, AdsTouch>();
  for (const o of input.orders) {
    if (!inPeriod(o.paid_at, input.from, input.to)) continue;
    const paid = payingVisit.get(o.id);
    if (!paid) continue;
    const touch = input.attribution === "first" ? (input.firstVisits?.get(paid.visitor_id) ?? paid) : paid;
    if (isGoogleClick(touch.entry_click_id_kind)) out.set(o.id, touch);
  }
  return out;
}

type Tally = { spend: number; clicks: number; orders: number; revenue: number; costedRevenue: number; cogs: number; uncostedRevenue: number };

const emptyTally = (): Tally => ({ spend: 0, clicks: 0, orders: 0, revenue: 0, costedRevenue: 0, cogs: 0, uncostedRevenue: 0 });

function figures(t: Tally, comparable: boolean, splitSpend: boolean): AdsCostFigures {
  const spend = round2(t.spend);
  const revenue = round2(t.revenue);
  const grossMargin = round2(t.costedRevenue - t.cogs);
  const usable = comparable && splitSpend;
  return {
    spend,
    clicks: t.clicks,
    orders: t.orders,
    revenue,
    roas: usable ? ratio(revenue, spend) : null,
    costPerOrder: usable && spend > 0 ? ratio(spend, t.orders) : null,
    grossMargin,
    uncostedRevenue: round2(t.uncostedRevenue),
    marginAfterAdSpend: usable ? round2(grossMargin - spend) : null,
  };
}

function spendCurrency(spend: AdsSpendInput[]): string | null {
  const codes = [...new Set(spend.map((s) => s.currency))].sort();
  if (codes.length > 1) {
    throw new Error(`Google Ads spend in this period is in more than one currency (${codes.join(", ")}), so it cannot be added up.`);
  }
  return codes[0] ?? null;
}

export function buildGoogleAdsReport(input: {
  from: string;
  to: string;
  spend: AdsSpendInput[];
  campaignNames?: Map<string, string>;
  orders: AdsOrder[];
  visits: AdsVisit[];
  firstVisits?: Map<string, AdsTouch>;
  margins: Map<string, AdsOrderMoney>;
  attribution: AdsAttribution;
}): GoogleAdsReport {
  const { from, to } = input;
  const spend = input.spend.filter((s) => s.spend_date >= from && s.spend_date <= to);
  const currency = spendCurrency(spend);
  const comparable = currency === null || currency === REPORT_CURRENCY;

  const names = new Map(input.campaignNames ?? []);
  for (const s of spend) if (!names.has(s.campaign_id)) names.set(s.campaign_id, s.campaign_name);

  const days = new Map<string, AdsDay>();
  for (let d = from; d <= to; d = addDays(d, 1)) days.set(d, { date: d, spend: 0, revenue: 0 });

  const total = emptyTally();
  const byCampaign = new Map<string, Tally>();
  const untagged = emptyTally();
  const tallyFor = (id: string): Tally => {
    const held = byCampaign.get(id);
    if (held) return held;
    const fresh = emptyTally();
    byCampaign.set(id, fresh);
    return fresh;
  };

  for (const s of spend) {
    const cost = Number(s.cost);
    const clicks = Number(s.clicks);
    for (const t of [total, tallyFor(s.campaign_id)]) {
      t.spend += cost;
      t.clicks += clicks;
    }
    const day = days.get(s.spend_date);
    if (day) day.spend += cost;
  }

  const attributed = attributeGoogleAdsOrders(input);
  const paidAt = new Map(input.orders.map((o) => [o.id, o.paid_at]));
  for (const [orderId, touch] of attributed) {
    const money = orderMoney(input.margins.get(orderId));
    const campaign = touch.entry_campaign?.trim() ?? "";
    const row = campaign && names.has(campaign) ? tallyFor(campaign) : untagged;
    for (const t of [total, row]) {
      t.orders += 1;
      t.revenue += money.revenue;
      t.costedRevenue += money.costedRevenue;
      t.cogs += money.cogs;
      t.uncostedRevenue += money.uncostedRevenue;
    }
    const day = days.get(singaporeDate(paidAt.get(orderId)!));
    if (day) day.revenue += money.revenue;
  }

  const campaigns: AdsCampaign<AdsCostFigures>[] = [...byCampaign.entries()]
    .map(([id, t]) => {
      const name = names.get(id)?.trim();
      return { campaignId: id, name: name && name !== id ? name : id, ...figures(t, comparable, true) };
    })
    .sort((a, b) => b.spend - a.spend || b.revenue - a.revenue || a.name.localeCompare(b.name));
  if (untagged.orders > 0) {
    campaigns.push({ campaignId: null, name: CAMPAIGN_NOT_TAGGED, ...figures(untagged, comparable, false) });
  }

  return {
    from,
    to,
    attribution: input.attribution,
    currency,
    comparable,
    totals: figures(total, comparable, true),
    campaigns,
    days: [...days.values()].map((d) => ({ date: d.date, spend: round2(d.spend), revenue: round2(d.revenue) })),
  };
}

function plain(f: AdsFigures): AdsFigures {
  return { spend: f.spend, clicks: f.clicks, orders: f.orders, revenue: f.revenue, roas: f.roas, costPerOrder: f.costPerOrder };
}

export function googleAdsReportWithoutCost(report: GoogleAdsReport): GoogleAdsReportWithoutCost {
  return {
    from: report.from,
    to: report.to,
    attribution: report.attribution,
    currency: report.currency,
    comparable: report.comparable,
    totals: plain(report.totals),
    campaigns: report.campaigns.map((c) => ({ campaignId: c.campaignId, name: c.name, ...plain(c) })),
    days: report.days,
  };
}
