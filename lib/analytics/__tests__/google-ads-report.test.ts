import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_NOT_TAGGED,
  NO_FIGURE,
  attributeGoogleAdsOrders,
  buildGoogleAdsReport,
  formatRoas,
  googleAdsReportWithoutCost,
  isGoogleClick,
  spendCurrencies,
  type AdsSpendInput,
  type AdsTouch,
  type AdsVisit,
} from "@/lib/analytics/google-ads-report";
import { sgBuckets } from "@/lib/analytics/sg-calendar";
import { buildSalesReport, type SoldLine, type SoldOrder } from "@/lib/analytics/sold-lines";

const OCT = { from: "2026-10-01", to: "2026-10-31" };
const AFTER_OCT = "2026-11-15";
const SOLD = "2026-10-10T04:00:00.000Z";

const spendRow = (over: Partial<AdsSpendInput> = {}): AdsSpendInput => ({
  spend_date: "2026-10-10",
  campaign_id: "111",
  campaign_name: "Pillows SG",
  cost: 50,
  currency: "SGD",
  clicks: 20,
  ...over,
});

const visit = (orderId: string, kind: string | null, campaign: string | null = "111", visitor = `v-${orderId}`): AdsVisit => ({
  id: `visit-${orderId}`,
  visitor_id: visitor,
  converted_order_id: orderId,
  entry_click_id_kind: kind,
  entry_campaign: campaign,
});

const line = (gross: number, cost: number | null): SoldLine => ({ group: "part", key: `k${gross}`, label: "Line", units: 1, gross, cost });

const sale = (productRevenue = 100, lines: SoldLine[] = [line(productRevenue, 40)], soldAt = SOLD): SoldOrder => ({
  soldAt,
  productRevenue,
  lines,
});

const salesOf = (ids: string[], at = SOLD) => new Map(ids.map((id) => [id, sale(100, [line(100, 40)], at)]));

function build(input: {
  spend?: AdsSpendInput[];
  sales: Map<string, SoldOrder>;
  visits: AdsVisit[];
  firstVisits?: Map<string, AdsTouch>;
  campaignNames?: Map<string, string>;
  attribution?: "last" | "first";
  today?: string;
}) {
  return buildGoogleAdsReport({
    ...OCT,
    today: input.today ?? AFTER_OCT,
    spend: input.spend ?? [spendRow()],
    sales: input.sales,
    visits: input.visits,
    firstVisits: input.firstVisits,
    campaignNames: input.campaignNames,
    attribution: input.attribution ?? "last",
  });
}

function everyNumber(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number") out.push(value);
  else if (value && typeof value === "object") for (const v of Object.values(value)) everyNumber(v, out);
  return out;
}

describe("which sold Orders are Google Ads Orders", () => {
  it("counts gclid, gbraid and wbraid, and not fbclid, another platform's click id or no click id", () => {
    const kinds = { a: "gclid", b: "gbraid", c: "wbraid", d: "fbclid", e: "ttclid", f: null, g: " GBRAID " };
    const sales = salesOf(Object.keys(kinds));
    const visits = Object.entries(kinds).map(([id, kind]) => visit(id, kind));
    expect([...attributeGoogleAdsOrders({ ...OCT, sales, visits, attribution: "last" }).keys()].sort()).toEqual(["a", "b", "c", "g"]);
    const report = build({ sales, visits });
    expect(report.totals.orders).toBe(4);
    expect(report.totals.revenue).toBe(400);
    expect(isGoogleClick("fbclid")).toBe(false);
    expect(isGoogleClick("wbraid")).toBe(true);
  });

  it("does not count a sold Order with no Visit that paid, or a Visit whose Order is not a Sale", () => {
    expect(build({ sales: salesOf(["lonely"]), visits: [] }).totals.orders).toBe(0);
    expect(build({ sales: new Map(), visits: [visit("zero-dollar", "gclid")] }).totals.orders).toBe(0);
  });

  it("uses the Visit that paid by default and the person's first Visit under the switch", () => {
    const sales = salesOf(["ad-first", "ad-last"]);
    const visits = [visit("ad-first", "fbclid", null, "p1"), visit("ad-last", "gclid", "111", "p2")];
    const firstVisits = new Map<string, AdsTouch>([
      ["p1", { entry_click_id_kind: "gclid", entry_campaign: "111" }],
      ["p2", { entry_click_id_kind: null, entry_campaign: null }],
    ]);
    expect([...attributeGoogleAdsOrders({ ...OCT, sales, visits, firstVisits, attribution: "last" }).keys()]).toEqual(["ad-last"]);
    expect([...attributeGoogleAdsOrders({ ...OCT, sales, visits, firstVisits, attribution: "first" }).keys()]).toEqual(["ad-first"]);
  });

  it("falls back to the Visit that paid under First visit when no earlier Visit is known", () => {
    expect(build({ sales: salesOf(["x"]), visits: [visit("x", "gclid")], firstVisits: new Map(), attribution: "first" }).totals.orders).toBe(1);
  });
});

describe("which Orders fall in the period", () => {
  it("leaves out a Sale dated outside the period, by Singapore day", () => {
    const at = {
      "sg-30-sep": "2026-09-30T15:59:59.000Z",
      "sg-1-oct": "2026-09-30T16:00:00.000Z",
      "sg-31-oct": "2026-10-31T15:59:59.000Z",
      "sg-1-nov": "2026-10-31T16:00:00.000Z",
    };
    const sales = new Map(Object.entries(at).map(([id, soldAt]) => [id, sale(100, [line(100, 40)], soldAt)]));
    const visits = Object.keys(at).map((id) => visit(id, "gclid"));
    expect([...attributeGoogleAdsOrders({ ...OCT, sales, visits, attribution: "last" }).keys()]).toEqual(["sg-1-oct", "sg-31-oct"]);
    const report = build({ sales, visits });
    expect(report.totals.orders).toBe(2);
    expect(report.days.find((d) => d.date === "2026-10-01")!.revenue).toBe(100);
    expect(report.days.find((d) => d.date === "2026-10-31")!.revenue).toBe(100);
    expect(report.days.find((d) => d.date === "2026-09-30")).toBeUndefined();
  });
});

describe("the daily series", () => {
  it("stops at today in Singapore when the period runs past it", () => {
    const report = build({ sales: salesOf(["a"]), visits: [visit("a", "gclid")], today: "2026-10-12" });
    expect(report.days.map((d) => d.date)).toEqual(Array.from({ length: 12 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")}`));
    expect(report.days[report.days.length - 1]).toEqual({ date: "2026-10-12", spend: 0, revenue: 0 });
  });

  it("runs to the period's end once the period is over, and is empty before it starts", () => {
    expect(build({ sales: new Map(), visits: [] }).days).toHaveLength(31);
    expect(build({ sales: new Map(), visits: [], today: "2026-09-30" }).days).toEqual([]);
  });
});

describe("refunds follow the Sales tab", () => {
  it("keeps a refunded Order as an Order, at the revenue and margin the Sales tab gives it", () => {
    const sales = new Map<string, SoldOrder>([
      ["full", sale(200, [line(150, 60), line(50, null)])],
      ["partly", sale(120, [line(240, 90)])],
      ["refunded", sale(0, [line(180, 0)])],
    ]);
    const report = build({ sales, visits: [...sales.keys()].map((id) => visit(id, "gclid")) });
    const summary = buildSalesReport({ orders: [...sales.values()], buckets: sgBuckets("2026-10-01", "2026-10-31") }).summary;

    expect(report.totals.orders).toBe(summary.orderCount);
    expect(report.totals.revenue).toBe(summary.revenue);
    expect(report.totals.grossMargin).toBe(summary.grossMargin);
    expect(report.totals.uncostedRevenue).toBe(summary.uncostedRevenue);
    expect(report.totals).toMatchObject({ orders: 3, revenue: 320, grossMargin: 120, uncostedRevenue: 50 });
  });
});

describe("ratios and campaigns", () => {
  it("shows ROAS and cost per Order as — when there is no spend, never Infinity or NaN", () => {
    const report = build({ spend: [], sales: salesOf(["a"]), visits: [visit("a", "gclid", "111")], campaignNames: new Map([["111", "Pillows SG"]]) });
    expect(report.totals.roas).toBeNull();
    expect(report.totals.costPerOrder).toBeNull();
    expect(formatRoas(report.totals.roas)).toBe(NO_FIGURE);
    expect(formatRoas(Number.POSITIVE_INFINITY)).toBe(NO_FIGURE);
    expect(formatRoas(Number.NaN)).toBe(NO_FIGURE);
    for (const n of everyNumber(report)) expect(Number.isFinite(n)).toBe(true);
  });

  it("gives cost per Order as — when spend bought no Orders", () => {
    const report = build({ sales: new Map(), visits: [] });
    expect(report.totals).toMatchObject({ spend: 50, orders: 0, roas: 0, costPerOrder: null });
    for (const n of everyNumber(report)) expect(Number.isFinite(n)).toBe(true);
  });

  it("works out totals and per campaign figures", () => {
    const spend = [
      spendRow({ spend_date: "2026-10-09", cost: 30, clicks: 10 }),
      spendRow({ spend_date: "2026-10-10", cost: 20.5, clicks: 5 }),
      spendRow({ campaign_id: "222", campaign_name: "Bolsters", cost: 10, clicks: 4 }),
    ];
    const report = build({ spend, sales: salesOf(["a", "b"]), visits: [visit("a", "gclid", "111"), visit("b", "gbraid", "111")] });
    expect(report.totals).toMatchObject({ spend: 60.5, clicks: 19, orders: 2, revenue: 200, grossMargin: 120, marginAfterAdSpend: 59.5 });
    expect(report.totals.roas).toBeCloseTo(200 / 60.5, 10);
    expect(report.totals.costPerOrder).toBeCloseTo(30.25, 10);
    expect(report.campaigns.map((c) => [c.name, c.spend, c.orders, c.roas])).toEqual([
      ["Pillows SG", 50.5, 2, 200 / 50.5],
      ["Bolsters", 10, 0, 0],
    ]);
    expect(report.days.find((d) => d.date === "2026-10-09")).toEqual({ date: "2026-10-09", spend: 30, revenue: 0 });
    expect(report.days.find((d) => d.date === "2026-10-10")).toEqual({ date: "2026-10-10", spend: 30.5, revenue: 200 });
  });

  it("counts an Order whose campaign matches no spend row under Campaign not tagged, last", () => {
    const visits = [visit("tagged", "gclid", "111"), visit("other-campaign", "gclid", "summer-sale"), visit("no-campaign", "wbraid", null)];
    const report = build({
      spend: [spendRow({ cost: 0, clicks: 0 }), spendRow({ campaign_id: "222", cost: 5 })],
      sales: salesOf(["tagged", "other-campaign", "no-campaign"]),
      visits,
    });
    const last = report.campaigns[report.campaigns.length - 1];
    expect(last).toMatchObject({ campaignId: null, name: CAMPAIGN_NOT_TAGGED, orders: 2, revenue: 200, spend: 0 });
    expect(last.roas).toBeNull();
    expect(last.costPerOrder).toBeNull();
    expect(last.marginAfterAdSpend).toBeNull();
    const pillows = report.campaigns.find((c) => c.campaignId === "111")!;
    expect(pillows).toMatchObject({ orders: 1, spend: 0, roas: null });
    expect(formatRoas(pillows.roas)).toBe(NO_FIGURE);
    expect(report.totals.orders).toBe(3);
  });

  it("matches a campaign that only had spend before the period, rather than calling it not tagged", () => {
    const report = build({ spend: [], sales: salesOf(["a"]), visits: [visit("a", "gclid", "333")], campaignNames: new Map([["333", "Spring"]]) });
    expect(report.campaigns.map((c) => [c.campaignId, c.name, c.orders])).toEqual([["333", "Spring", 1]]);
  });

  it("labels spend in another currency and does not divide or subtract across currencies", () => {
    const report = build({ spend: [spendRow({ currency: "USD" })], sales: salesOf(["a"]), visits: [visit("a", "gclid")] });
    expect(report).toMatchObject({ currency: "USD", comparable: false });
    expect(report.totals).toMatchObject({ spend: 50, revenue: 100, roas: null, costPerOrder: null, marginAfterAdSpend: null });
  });

  it("lists the period's spend currencies, so two can be reported rather than added up", () => {
    const spend = [spendRow({ currency: "USD" }), spendRow({ campaign_id: "222" }), spendRow({ spend_date: "2026-09-30", currency: "EUR" })];
    expect(spendCurrencies(spend, OCT.from, OCT.to)).toEqual(["SGD", "USD"]);
    expect(() => build({ spend, sales: new Map(), visits: [] })).toThrow(/more than one currency \(SGD, USD\)/);
  });

  it("leaves margin out entirely in the report for Staff who cannot see cost", () => {
    const plain = googleAdsReportWithoutCost(build({ sales: salesOf(["a"]), visits: [visit("a", "gclid")] }));
    expect(JSON.stringify(plain)).not.toMatch(/grossMargin|uncostedRevenue|marginAfterAdSpend/);
    expect(plain.totals).toEqual({ spend: 50, clicks: 20, orders: 1, revenue: 100, roas: 2, costPerOrder: 50 });
  });
});
