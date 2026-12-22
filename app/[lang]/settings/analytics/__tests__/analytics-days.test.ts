import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { permissionsForRole } from "@/lib/auth/permissions";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { sgDayRangeIso } from "@/lib/analytics/sg-calendar";

const h = vi.hoisted(() => ({ db: {} as FakeDb }));

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async () => ({ userId: "u1", email: "owner@example.com", permissions: new Set(permissionsForRole("owner")) })),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("@/lib/analytics/journey/cached", () => ({ readJourneyFacets: async () => ({ entrySources: [], countries: [] }) }));

const { getInventoryMovementWaterfall, getMpConfigMetricsBreakdown, getProspectJourneyFlow, getProspectJourneyNodeDetails, getProspectJourneyTransitions, getSalesReport } =
  await import("../actions");
const { getAiChatFigures } = await import("../ai-chat-actions");
const { getGoogleAdsReport } = await import("../google-ads-actions");

const TIMES = {
  before: "2026-09-04T23:59:59+08:00",
  first: "2026-09-05T00:00:00+08:00",
  last: "2026-09-17T23:59:59.999500+08:00",
  after: "2026-09-18T00:00:00+08:00",
};
const ROWS = Object.entries(TIMES).map(([id, sg], i) => ({ id, sg, weight: 10 ** i }));
const utc = (sg: string) => {
  const [, fraction = "000"] = /\.(\d+)/.exec(sg) ?? [];
  return `${new Date(sg).toISOString().slice(0, 19)}.${fraction}Z`;
};

const DAYS = sgDayRangeIso("2026-09-05", "2026-09-17");
const MONTH = sgDayRangeIso("2026-09-01", "2026-09-30");

beforeEach(() => {
  vi.stubEnv("GA4_PROPERTY_ID", "123456");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "reader@project.iam.gserviceaccount.com");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----");
  h.db = {
    orders: ROWS.map((r) => ({ id: r.id, paid_at: utc(r.sg), total: r.weight })),
    order_margins: ROWS.map((r) => ({ order_id: r.id, cogs: 0, gross_margin: r.weight })),
    order_items: ROWS.map((r) => ({ id: `line-${r.id}`, order_id: r.id, kind: "service", service_key: "x", product_title: "Service", quantity: 1, total_price: r.weight, unit_cost: 0, total_cost: 0, returned_quantity: 0 })),
    order_payments: ROWS.map((r) => ({ id: `pay-${r.id}`, order_id: r.id, type: "charge", occurred_at: utc(r.sg), stripe_object_id: `pi_${r.id}`, metadata: {} })),
    product_variants: [],
    pillow_products: [],
    items: [{ id: 1, category: "cover", size: "M", subtype: null, name: "Cover", is_active: true }],
    inventory_transactions: ROWS.map((r, i) => ({ id: i + 1, item_id: 1, quantity_signed: r.weight, created_at: utc(r.sg) })),
    mp_config_responses: ROWS.map((r) => ({ id: r.id, is_final: true, created_at: utc(r.sg), data: { gender: "female" } })),
    ad_spend_daily: ROWS.map((r) => ({ platform: "google", spend_date: r.sg.slice(0, 10), campaign_id: "111", campaign_name: "Pillows", cost: String(r.weight), currency: "SGD", clicks: 1, fetched_at: "2026-10-01T00:00:00.000Z" })),
    analytics_visitors: [],
    analytics_visits: ROWS.map((r) => ({ id: `visit-${r.id}`, visitor_id: `person-${r.id}`, started_at: utc(r.sg), ended_at: utc(r.sg), drop_off_path: "/shop", drop_off_section: null, entry_source: "google", country: "SG", converted_order_id: null, entry_click_id_kind: null, entry_campaign: null })),
    analytics_events: ROWS.map((r) => ({ id: `event-${r.id}`, visit_id: `visit-${r.id}`, type: "page_view", path: "/shop", section_id: null, occurred_at: utc(r.sg) })),
    support_chat_messages: ROWS.map((r) => ({ id: r.id, chat_id: r.id, sender: "ai", ai_expert: "sizing", ai_note: null, ai_customer_mark: null, ai_staff_mark: null, ai_model: null, ai_input_tokens: null, ai_output_tokens: null, created_at: utc(r.sg) })),
    support_chats: ROWS.map((r) => ({ id: r.id, handoff_expert: "sizing", handoff_reason: "customer_asked", handoff_detail: null, handed_off_at: utc(r.sg), created_at: utc(r.sg) })),
  };
});
afterEach(() => vi.unstubAllEnvs());

describe("a period of 5 to 17 September counts those days alone, to the second", () => {
  it("in the Sales report: orders of 4, 5, 17 and 18 Sep leave the two inside", async () => {
    const report = await getSalesReport(DAYS);
    expect(report).toMatchObject({ fromDay: "2026-09-05", toDay: "2026-09-17", summary: { orderCount: 2, revenue: 110 } });
    const [services] = report.timeline.parts;
    expect(services!.data).toHaveLength(13);
    expect(services!.data.map((p) => p.revenue)).toEqual([10, ...Array(11).fill(0), 100]);
    expect((await getSalesReport(MONTH)).summary).toMatchObject({ orderCount: 4, revenue: 1111 });
  });

  it("in a part month of a longer Sales timeline", async () => {
    const report = await getSalesReport(sgDayRangeIso("2026-07-10", "2026-09-17"));
    expect(report.timeline.parts[0]!.data.map((p) => p.revenue)).toEqual([0, 0, 111]);
  });

  it("in Inventory movement: opening as the 5th starts, closing as the 17th ends", async () => {
    const run = async (period: { from: string; to: string }) => {
      const { rows } = await getInventoryMovementWaterfall({ ...period, group: "category" });
      return rows.map((r) => [r.label, r.startQty, r.stockIn, r.endQty]);
    };
    expect(await run(DAYS)).toEqual([
      ["Opening 2026-09-05", 1, 0, 1],
      ["Covers", 1, 110, 111],
      ["Closing 2026-09-17", 111, 0, 111],
    ]);
    expect(await run(MONTH)).toEqual([
      ["Opening 2026-09-01", 0, 0, 0],
      ["Covers", 0, 1111, 1111],
      ["Closing 2026-09-30", 1111, 0, 1111],
    ]);
  });

  it("in Results answers", async () => {
    const total = async (period: { from: string; to: string }) => (await getMpConfigMetricsBreakdown(period)).metrics[0]!.total;
    expect(await total(DAYS)).toBe(2);
    expect(await total(MONTH)).toBe(4);
  });

  it("in Google Ads: spend by its date, sales by their instant", async () => {
    for (const v of h.db.analytics_visits!) Object.assign(v, { converted_order_id: String(v.id).slice(6), entry_click_id_kind: "gclid", entry_campaign: "111" });
    const totals = async (period: { from: string; to: string }) => {
      const res = await getGoogleAdsReport({ ...period, attribution: "last" });
      if (res.state !== "spend") throw new Error("expected spend");
      return { ...res.report.totals, days: res.report.days.length };
    };
    expect(await totals(DAYS)).toMatchObject({ spend: 110, clicks: 2, orders: 2, revenue: 110, days: 13 });
    expect(await totals(MONTH)).toMatchObject({ spend: 1111, clicks: 4, orders: 4, revenue: 1111, days: 30 });
  });

  it("in AI chat: replies, costs and Handoffs", async () => {
    const run = async (period: { from: string; to: string }) => {
      const f = await getAiChatFigures(period.from, period.to);
      return [f.replies, f.handoffs.reduce((n, x) => n + x.count, 0), f.topics[0]!.replies];
    };
    expect(await run(DAYS)).toEqual([2, 2, 2]);
    expect(await run(MONTH)).toEqual([4, 4, 4]);
  });

  it("in the Prospect journey: the flow, the map and a page's detail", async () => {
    const run = async (period: { from: string; to: string }) => {
      const flow = await getProspectJourneyFlow(period);
      const map = await getProspectJourneyTransitions(period);
      const detail = await getProspectJourneyNodeDetails({ ...period, paths: ["/shop"] });
      if (!flow.ok || !map.ok || !detail.ok) throw new Error("journey failed");
      return [flow.visits, map.nodes.find((n) => n.path === "/shop")!.views, detail.details[0]!.detail!.routes.reduce((n, s) => n + s.count, 0)];
    };
    expect(await run(DAYS)).toEqual([2, 2, 2]);
    expect(await run(MONTH)).toEqual([4, 4, 4]);
  });

  it("and refuses a reversed or unreadable period", async () => {
    const reversed = { from: DAYS.to, to: DAYS.from };
    await expect(getSalesReport(reversed)).rejects.toThrow("Invalid date range");
    await expect(getMpConfigMetricsBreakdown({ from: "x", to: "y" })).rejects.toThrow("Invalid date range");
    await expect(getAiChatFigures(reversed.from, reversed.to)).rejects.toThrow("Invalid date range");
    expect(await getProspectJourneyFlow(reversed)).toEqual({ ok: false, error: "Invalid date range" });
  });
});
