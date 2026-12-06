import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_NOT_TAGGED,
  NO_FIGURE,
  attributeGoogleAdsOrders,
  buildGoogleAdsReport,
  formatRoas,
  googleAdsReportWithoutCost,
  isGoogleClick,
  type AdsOrder,
  type AdsOrderMoney,
  type AdsSpendInput,
  type AdsTouch,
  type AdsVisit,
} from "@/lib/analytics/google-ads-report";
import { buildSalesReport, type SoldOrder } from "@/lib/analytics/sold-lines";

const OCT = { from: "2026-10-01", to: "2026-10-31" };
const PAID = "2026-10-10T04:00:00.000Z";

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

const order = (id: string, paid_at: string | null = PAID): AdsOrder => ({ id, paid_at });

const costed = (revenue: number, cost: number): AdsOrderMoney => ({ productRevenue: revenue, lines: [{ gross: revenue, cost }] });

function build(input: {
  spend?: AdsSpendInput[];
  orders: AdsOrder[];
  visits: AdsVisit[];
  margins?: Map<string, AdsOrderMoney>;
  firstVisits?: Map<string, AdsTouch>;
  campaignNames?: Map<string, string>;
  attribution?: "last" | "first";
}) {
  return buildGoogleAdsReport({
    ...OCT,
    spend: input.spend ?? [spendRow()],
    orders: input.orders,
    visits: input.visits,
    margins: input.margins ?? new Map(input.orders.map((o) => [o.id, costed(100, 40)])),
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

describe("which paid Orders are Google Ads Orders", () => {
  it("counts gclid, gbraid and wbraid, and not fbclid, another platform's click id or no click id", () => {
    const kinds = { a: "gclid", b: "gbraid", c: "wbraid", d: "fbclid", e: "ttclid", f: null, g: " GBRAID " };
    const orders = Object.keys(kinds).map((id) => order(id));
    const visits = Object.entries(kinds).map(([id, kind]) => visit(id, kind));
    const report = build({ orders, visits });
    expect([...attributeGoogleAdsOrders({ ...OCT, orders, visits, attribution: "last" }).keys()].sort()).toEqual([
      "a",
      "b",
      "c",
      "g",
    ]);
    expect(report.totals.orders).toBe(4);
    expect(report.totals.revenue).toBe(400);
    expect(isGoogleClick("fbclid")).toBe(false);
    expect(isGoogleClick("wbraid")).toBe(true);
  });

  it("does not count a paid Order with no Visit that paid", () => {
    expect(build({ orders: [order("lonely")], visits: [] }).totals.orders).toBe(0);
  });

  it("uses the Visit that paid by default and the person's first Visit under the switch", () => {
    const orders = [order("ad-first"), order("ad-last")];
    const visits = [visit("ad-first", "fbclid", null, "p1"), visit("ad-last", "gclid", "111", "p2")];
    const firstVisits = new Map<string, AdsTouch>([
      ["p1", { entry_click_id_kind: "gclid", entry_campaign: "111" }],
      ["p2", { entry_click_id_kind: null, entry_campaign: null }],
    ]);
    expect([...attributeGoogleAdsOrders({ ...OCT, orders, visits, firstVisits, attribution: "last" }).keys()]).toEqual([
      "ad-last",
    ]);
    expect([...attributeGoogleAdsOrders({ ...OCT, orders, visits, firstVisits, attribution: "first" }).keys()]).toEqual([
      "ad-first",
    ]);
  });

  it("falls back to the Visit that paid under First visit when no earlier Visit is known", () => {
    const orders = [order("x")];
    const visits = [visit("x", "gclid")];
    expect(build({ orders, visits, firstVisits: new Map(), attribution: "first" }).totals.orders).toBe(1);
  });
});

describe("which Orders fall in the period", () => {
  it("leaves out an unpaid Order and one paid outside the period, by Singapore day", () => {
    const orders = [
      order("unpaid", null),
      order("sg-30-sep", "2026-09-30T15:59:59.000Z"),
      order("sg-1-oct", "2026-09-30T16:00:00.000Z"),
      order("sg-31-oct", "2026-10-31T15:59:59.000Z"),
      order("sg-1-nov", "2026-10-31T16:00:00.000Z"),
    ];
    const visits = orders.map((o) => visit(o.id, "gclid"));
    const report = build({ orders, visits });
    expect([...attributeGoogleAdsOrders({ ...OCT, orders, visits, attribution: "last" }).keys()]).toEqual([
      "sg-1-oct",
      "sg-31-oct",
    ]);
    expect(report.totals.orders).toBe(2);
    expect(report.days.find((d) => d.date === "2026-10-01")!.revenue).toBe(100);
    expect(report.days.find((d) => d.date === "2026-10-31")!.revenue).toBe(100);
    expect(report.days.find((d) => d.date === "2026-09-30")).toBeUndefined();
  });
});

describe("refunds follow the Sales tab", () => {
  it("keeps a refunded Order as an Order, at the revenue and margin the Sales tab gives it", () => {
    const money: Record<string, AdsOrderMoney> = {
      full: { productRevenue: 200, lines: [{ gross: 150, cost: 60 }, { gross: 50, cost: null }] },
      partly: { productRevenue: 120, lines: [{ gross: 240, cost: 90 }] },
      refunded: { productRevenue: 0, lines: [{ gross: 180, cost: 0 }] },
    };
    const orders = Object.keys(money).map((id) => order(id));
    const report = build({ orders, visits: orders.map((o) => visit(o.id, "gclid")), margins: new Map(Object.entries(money)) });

    const sold: SoldOrder[] = Object.values(money).map((m) => ({
      soldAt: PAID,
      productRevenue: m.productRevenue,
      lines: m.lines.map((l, i) => ({ group: "part" as const, key: `k${i}`, label: "Line", units: 1, gross: l.gross, cost: l.cost })),
    }));
    const sales = buildSalesReport({ orders: sold, months: ["2026-10"] }).summary;

    expect(report.totals.orders).toBe(sales.orderCount);
    expect(report.totals.revenue).toBe(sales.revenue);
    expect(report.totals.grossMargin).toBe(sales.grossMargin);
    expect(report.totals.uncostedRevenue).toBe(sales.uncostedRevenue);
    expect(report.totals).toMatchObject({ orders: 3, revenue: 320, grossMargin: 120, uncostedRevenue: 50 });
  });
});

describe("ratios and campaigns", () => {
  it("shows ROAS and cost per Order as — when there is no spend, never Infinity or NaN", () => {
    const orders = [order("a")];
    const report = build({ spend: [], orders, visits: [visit("a", "gclid", "111")], campaignNames: new Map([["111", "Pillows SG"]]) });
    expect(report.totals.roas).toBeNull();
    expect(report.totals.costPerOrder).toBeNull();
    expect(formatRoas(report.totals.roas)).toBe(NO_FIGURE);
    expect(formatRoas(Number.POSITIVE_INFINITY)).toBe(NO_FIGURE);
    expect(formatRoas(Number.NaN)).toBe(NO_FIGURE);
    for (const n of everyNumber(report)) expect(Number.isFinite(n)).toBe(true);
  });

  it("gives cost per Order as — when spend bought no Orders", () => {
    const report = build({ orders: [], visits: [] });
    expect(report.totals).toMatchObject({ spend: 50, orders: 0, roas: 0, costPerOrder: null });
    for (const n of everyNumber(report)) expect(Number.isFinite(n)).toBe(true);
  });

  it("works out totals and per campaign figures", () => {
    const spend = [
      spendRow({ spend_date: "2026-10-09", cost: 30, clicks: 10 }),
      spendRow({ spend_date: "2026-10-10", cost: 20.5, clicks: 5 }),
      spendRow({ campaign_id: "222", campaign_name: "Bolsters", cost: 10, clicks: 4 }),
    ];
    const orders = [order("a"), order("b")];
    const report = build({ spend, orders, visits: [visit("a", "gclid", "111"), visit("b", "gbraid", "111")] });
    expect(report.totals).toMatchObject({ spend: 60.5, clicks: 19, orders: 2, revenue: 200, grossMargin: 120, marginAfterAdSpend: 59.5 });
    expect(report.totals.roas).toBeCloseTo(200 / 60.5, 10);
    expect(report.totals.costPerOrder).toBeCloseTo(30.25, 10);
    expect(report.campaigns.map((c) => [c.name, c.spend, c.orders, c.roas])).toEqual([
      ["Pillows SG", 50.5, 2, 200 / 50.5],
      ["Bolsters", 10, 0, 0],
    ]);
    expect(report.days.find((d) => d.date === "2026-10-09")).toEqual({ date: "2026-10-09", spend: 30, revenue: 0 });
    expect(report.days.find((d) => d.date === "2026-10-10")).toEqual({ date: "2026-10-10", spend: 30.5, revenue: 200 });
    expect(report.days).toHaveLength(31);
  });

  it("counts an Order whose campaign matches no spend row under Campaign not tagged, last", () => {
    const orders = [order("tagged"), order("other-campaign"), order("no-campaign")];
    const visits = [visit("tagged", "gclid", "111"), visit("other-campaign", "gclid", "summer-sale"), visit("no-campaign", "wbraid", null)];
    const report = build({ spend: [spendRow({ cost: 0, clicks: 0 }), spendRow({ campaign_id: "222", cost: 5 })], orders, visits });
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
    const report = build({
      spend: [],
      orders: [order("a")],
      visits: [visit("a", "gclid", "333")],
      campaignNames: new Map([["333", "Spring"]]),
    });
    expect(report.campaigns.map((c) => [c.campaignId, c.name, c.orders])).toEqual([["333", "Spring", 1]]);
  });

  it("labels spend in another currency and does not divide or subtract across currencies", () => {
    const report = build({ spend: [spendRow({ currency: "USD" })], orders: [order("a")], visits: [visit("a", "gclid")] });
    expect(report).toMatchObject({ currency: "USD", comparable: false });
    expect(report.totals).toMatchObject({ spend: 50, revenue: 100, roas: null, costPerOrder: null, marginAfterAdSpend: null });
  });

  it("refuses to add up spend in two currencies", () => {
    expect(() => build({ spend: [spendRow(), spendRow({ campaign_id: "222", currency: "USD" })], orders: [], visits: [] })).toThrow(
      /more than one currency \(SGD, USD\)/,
    );
  });

  it("leaves margin out entirely in the report for Staff who cannot see cost", () => {
    const report = build({ orders: [order("a")], visits: [visit("a", "gclid")] });
    const plain = googleAdsReportWithoutCost(report);
    expect(JSON.stringify(plain)).not.toMatch(/grossMargin|uncostedRevenue|marginAfterAdSpend/);
    expect(plain.totals).toEqual({ spend: 50, clicks: 20, orders: 1, revenue: 100, roas: 2, costPerOrder: 50 });
  });
});
