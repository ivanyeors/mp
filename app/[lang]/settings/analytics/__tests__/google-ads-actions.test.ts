import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { permissionsForRole, type Permission } from "@/lib/auth/permissions";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ permissions: new Set<string>(), db: {} as FakeDb, clients: 0 }));

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async (permission: string) => {
    if (!h.permissions.has(permission)) throw new Error("You don't have permission to change this");
    return { userId: "u1", email: "ops@example.com", permissions: h.permissions };
  }),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      h.clients++;
      return fakeSupabaseAdmin(h.db);
    },
  };
});

const { getGoogleAdsReport } = await import("../google-ads-actions");

const OCTOBER = { from: "2026-09-30T16:00:00.000Z", to: "2026-10-31T15:59:59.999Z" };
const COST_KEYS = /grossMargin|uncostedRevenue|marginAfterAdSpend|cogs/;

const signInWith = (permissions: Iterable<Permission>) => {
  h.permissions = new Set(permissions);
};

const configure = () => {
  vi.stubEnv("GA4_PROPERTY_ID", "123456");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "reader@project.iam.gserviceaccount.com");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----");
};

beforeEach(() => {
  h.clients = 0;
  h.db = {
    ad_spend_daily: [
      { platform: "google", spend_date: "2026-10-10", campaign_id: "111", campaign_name: "Pillows SG", cost: "40.00", currency: "SGD", clicks: 12, impressions: 300, fetched_at: "2026-11-01T01:00:00.000Z" },
      { platform: "google", spend_date: "2026-09-20", campaign_id: "222", campaign_name: "Spring", cost: "9.00", currency: "SGD", clicks: 3, impressions: 90, fetched_at: "2026-11-02T01:00:00.000Z" },
    ],
    orders: [
      { id: "o-ad", paid_at: "2026-10-10T04:00:00.000Z" },
      { id: "o-spring", paid_at: "2026-10-12T04:00:00.000Z" },
      { id: "o-social", paid_at: "2026-10-11T04:00:00.000Z" },
      { id: "o-unpaid", paid_at: null },
      { id: "o-zero", paid_at: "2026-10-13T04:00:00.000Z" },
    ],
    order_payments: [
      { id: "p1", order_id: "o-ad", type: "charge", occurred_at: "2026-10-10T04:00:00.000Z", stripe_object_id: "pi_ad", metadata: {} },
      { id: "p2", order_id: "o-spring", type: "charge", occurred_at: "2026-10-12T04:00:00.000Z", stripe_object_id: "pi_spring", metadata: {} },
      { id: "p3", order_id: "o-social", type: "charge", occurred_at: "2026-10-11T04:00:00.000Z", stripe_object_id: "pi_social", metadata: {} },
    ],
    analytics_visits: [
      { id: "v1", visitor_id: "p1", started_at: "2026-10-10T03:00:00.000Z", converted_order_id: "o-ad", entry_click_id_kind: "gclid", entry_campaign: "111" },
      { id: "v2", visitor_id: "p2", started_at: "2026-10-12T03:00:00.000Z", converted_order_id: "o-spring", entry_click_id_kind: "gbraid", entry_campaign: "222" },
      { id: "v3", visitor_id: "p3", started_at: "2026-10-11T03:00:00.000Z", converted_order_id: "o-social", entry_click_id_kind: "fbclid", entry_campaign: null },
      { id: "v4", visitor_id: "p4", started_at: "2026-10-09T03:00:00.000Z", converted_order_id: "o-unpaid", entry_click_id_kind: "gclid", entry_campaign: "111" },
      { id: "v5", visitor_id: "p5", started_at: "2026-10-13T03:00:00.000Z", converted_order_id: "o-zero", entry_click_id_kind: "gclid", entry_campaign: "111" },
    ],
    order_margins: [
      { order_id: "o-ad", cogs: "30.00", gross_margin: "70.00" },
      { order_id: "o-spring", cogs: "20.00", gross_margin: "30.00" },
      { order_id: "o-social", cogs: "10.00", gross_margin: "110.00" },
      { order_id: "o-zero", cogs: "25.00", gross_margin: "-25.00" },
    ],
    order_items: [
      { id: "i1", order_id: "o-ad", kind: "product", total_price: "100.00", unit_cost: "30.00", total_cost: "30.00", returned_quantity: 0, quantity: 1, product_title: "Silk cover", variant_id: null },
      { id: "i2", order_id: "o-spring", kind: "product", total_price: "50.00", unit_cost: "20.00", total_cost: "20.00", returned_quantity: 0, quantity: 1, product_title: "Silk cover", variant_id: null },
      { id: "i3", order_id: "o-social", kind: "product", total_price: "100.00", unit_cost: "10.00", total_cost: "10.00", returned_quantity: 0, quantity: 1, product_title: "Silk cover", variant_id: null },
      { id: "i4", order_id: "o-zero", kind: "product", total_price: "0.00", unit_cost: "25.00", total_cost: "25.00", returned_quantity: 0, quantity: 1, product_title: "Gifted pillow", variant_id: null },
    ],
    product_variants: [],
    pillow_products: [],
    items: [],
    analytics_visitors: [],
  };
});

afterEach(() => vi.unstubAllEnvs());

describe("getGoogleAdsReport", () => {
  it("is refused without the Analytics permission", async () => {
    configure();
    signInWith(permissionsForRole("staff"));
    await expect(getGoogleAdsReport({ ...OCTOBER, attribution: "last" })).rejects.toThrow("You don't have permission to change this");
    expect(h.clients).toBe(0);
  });

  it("says not configured, without reading the database, when GA4 is not set up", async () => {
    vi.stubEnv("GA4_PROPERTY_ID", "");
    signInWith(permissionsForRole("manager"));
    expect(await getGoogleAdsReport({ ...OCTOBER, attribution: "last" })).toEqual({ ok: true, state: "not_configured" });
    expect(h.clients).toBe(0);
  });

  it("says no spend when nothing was spent in the period, with when spend last synced", async () => {
    configure();
    signInWith(permissionsForRole("manager"));
    const res = await getGoogleAdsReport({ from: "2026-07-31T16:00:00.000Z", to: "2026-08-31T15:59:59.999Z", attribution: "last" });
    if (res.state !== "spend" && res.state !== "no_spend") throw new Error("expected a configured response");
    expect(res.state).toBe("no_spend");
    expect(res.lastSyncedAt).toBe("2026-11-02T01:00:00.000Z");
  });

  it("counts only the Sales tab's sold Orders: a paid $0 Order with no sale charge is not a Google Ads Order", async () => {
    configure();
    signInWith(permissionsForRole("manager"));
    const res = await getGoogleAdsReport({ ...OCTOBER, attribution: "last" });
    if (res.state !== "spend") throw new Error("expected spend");
    expect(res.report.totals.orders).toBe(2);
    expect(res.report.days.find((d) => d.date === "2026-10-13")?.revenue).toBe(0);
    h.db.order_payments.push({ id: "p4", order_id: "o-zero", type: "charge", occurred_at: "2026-10-13T04:00:00.000Z", stripe_object_id: "pi_zero", metadata: {} });
    const charged = await getGoogleAdsReport({ ...OCTOBER, attribution: "last" });
    if (charged.state !== "spend") throw new Error("expected spend");
    expect(charged.report.totals.orders).toBe(3);
  });

  it("says spend is in two currencies as data, with the codes, instead of throwing", async () => {
    configure();
    signInWith(permissionsForRole("manager"));
    h.db.ad_spend_daily.push({ platform: "google", spend_date: "2026-10-20", campaign_id: "111", campaign_name: "Pillows SG", cost: "5.00", currency: "USD", clicks: 2, impressions: 10, fetched_at: "2026-11-01T01:00:00.000Z" });
    expect(await getGoogleAdsReport({ ...OCTOBER, attribution: "last" })).toEqual({
      ok: true,
      state: "mixed_currency",
      currencies: ["SGD", "USD"],
      lastSyncedAt: "2026-11-02T01:00:00.000Z",
    });
  });

  it("gives Staff who can see cost the margin after ad spend", async () => {
    configure();
    signInWith(permissionsForRole("manager"));
    const res = await getGoogleAdsReport({ ...OCTOBER, attribution: "last" });
    if (res.state !== "spend" || !res.canSeeCost) throw new Error("expected the costed response");
    expect(res.state).toBe("spend");
    expect(res.report.totals).toMatchObject({ spend: 40, clicks: 12, orders: 2, revenue: 150, grossMargin: 100, marginAfterAdSpend: 60 });
    expect(res.report.campaigns.map((c) => [c.name, c.orders, c.spend])).toEqual([
      ["Pillows SG", 1, 40],
      ["Spring", 1, 0],
    ]);
  });

  it("leaves margin after ad spend out of the response for Staff who cannot see cost", async () => {
    configure();
    signInWith(permissionsForRole("viewer"));
    const res = await getGoogleAdsReport({ ...OCTOBER, attribution: "last" });
    if (res.state !== "spend" && res.state !== "no_spend") throw new Error("expected a configured response");
    expect(res.canSeeCost).toBe(false);
    expect(JSON.stringify(res)).not.toMatch(COST_KEYS);
    expect(Object.keys(res).sort()).toEqual(["canSeeCost", "lastSyncedAt", "ok", "report", "state"]);
    expect(res.report.totals).toEqual({ spend: 40, clicks: 12, orders: 2, revenue: 150, roas: 3.75, costPerOrder: 20 });
  });

  it("credits the person's first Visit under the switch", async () => {
    configure();
    signInWith(permissionsForRole("manager"));
    h.db.analytics_visitors = [
      { id: "p1", email: "ad-clicker@example.com", customer_id: null },
      { id: "p1-old", email: "ad-clicker@example.com", customer_id: null },
      { id: "p3", email: "shopper@example.com", customer_id: null },
      { id: "p3-phone", email: "shopper@example.com", customer_id: null },
    ];
    h.db.analytics_visits.push(
      { id: "v-old", visitor_id: "p1-old", started_at: "2026-09-01T03:00:00.000Z", converted_order_id: null, entry_click_id_kind: null, entry_campaign: null },
      { id: "v0", visitor_id: "p3-phone", started_at: "2026-10-01T03:00:00.000Z", converted_order_id: null, entry_click_id_kind: "wbraid", entry_campaign: "111" },
    );
    const last = await getGoogleAdsReport({ ...OCTOBER, attribution: "last" });
    const first = await getGoogleAdsReport({ ...OCTOBER, attribution: "first" });
    if (last.state !== "spend" || first.state !== "spend") throw new Error("expected spend responses");
    expect(last.report).toMatchObject({ attribution: "last", totals: { orders: 2, revenue: 150 } });
    expect(first.report).toMatchObject({ attribution: "first", totals: { orders: 2, revenue: 170 } });
    expect(first.report.campaigns.map((c) => [c.campaignId, c.orders, c.revenue])).toEqual([
      ["111", 1, 120],
      ["222", 1, 50],
    ]);
  });
});
