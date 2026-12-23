import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";
import { NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  requireAnyAdmin: vi.fn(),
  createHoldCheckout: vi.fn(),
  adminCtx: null as null | { userId: string; email: string; memberId: string; permissions: Set<string> },
  method: {} as Record<string, unknown>,
  resolveCheckoutCode: vi.fn(),
  checkCoupon: vi.fn(),
  base: 200,
}));

const PAD = 3;
const SPARE = 4;
const ITEMS = [
  { id: 1, category: "cover", name: "Cover" },
  { id: 2, category: "case", name: "Case" },
  { id: PAD, category: "accessories", name: "Cervical Neck Support" },
  { id: SPARE, category: "pillow_case", name: "Fibrecool" },
];
const PRICES = [
  { item_id: 1, msrp: 0 },
  { item_id: 2, msrp: 0 },
  { item_id: PAD, msrp: 50 },
  { item_id: SPARE, msrp: 30 },
];

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      let op: "select" | "update" | "insert" | "delete" = "select";
      let payload: Record<string, unknown> = {};
      const run = () => {
        if (table === "items") return ITEMS;
        if (table === "item_prices") return PRICES;
        if (table !== "mp_config_responses") return [];
        if (op === "insert") {
          h.rows.set(payload.id as string, { ...payload });
          return [{ ...payload }];
        }
        const hit = [...h.rows.values()].filter((r) => filters.every(([c, v]) => (r[c] ?? null) === v));
        for (const r of hit) {
          if (op === "delete") h.rows.delete(r.id as string);
          if (op === "update") h.rows.set(r.id as string, { ...r, ...payload });
        }
        return hit.map((r) => ({ ...r }));
      };
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => (filters.push([c, v]), b),
        is: (c: string, v: unknown) => (filters.push([c, v]), b),
        in: () => b,
        delete: () => ((op = "delete"), b),
        update: (p: Record<string, unknown>) => ((op = "update"), (payload = p), b),
        insert: (p: Record<string, unknown>) => ((op = "insert"), (payload = p), b),
        upsert: async (row: Record<string, unknown>) => {
          h.rows.set(row.id as string, { ...h.rows.get(row.id as string), ...row });
          return { error: null };
        },
        maybeSingle: async () =>
          table === "shipping_methods" ? { data: h.method, error: null } : { data: run()[0] ?? null, error: null },
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => null }));
vi.mock("@/lib/auth/admin", () => ({ requireAnyAdmin: h.requireAnyAdmin, getAdminContext: async () => h.adminCtx }));
vi.mock("@/lib/staff/working-as", () => ({ getWorkingAs: async () => null, actingProfile: async () => null }));
vi.mock("@/lib/authorization-hold", () => ({ createHoldCheckout: h.createHoldCheckout }));
vi.mock("@/lib/email", () => ({ getEmailTransport: () => ({ send: async () => undefined }) }));
vi.mock("@/lib/email/transport", () => ({ getDefaultFromAddress: () => "from@x.test" }));
vi.mock("@/lib/discovery-source", () => ({
  getDiscoverySourceCatalog: async () => [],
  validateDiscoverySource: () => null,
  normalizeDiscoverySourceOther: () => null,
}));
vi.mock("@/lib/results/composed-sellable", () => ({
  BOLSTER_LENGTHS: ["short", "medium", "long"],
  loadComposedSellable: async () => ({
    ok: true,
    sellable: { currency: "SGD", msrpByFamily: { "": h.base }, defaultCover: null, defaultCase: { item_id: 2, msrp: 0 }, caseOptions: [], coverOptions: [] },
  }),
}));
vi.mock("@/lib/shop/customization-inventory", () => ({
  isCaseInventoryCategory: () => false,
  isProtectorInventoryCategory: () => false,
  itemMatchesPreferenceRole: () => true,
}));
vi.mock("@/lib/ecommerce/tax", () => ({
  resolveTaxRuleForRegion: async () => null,
  computeTax: () => ({ taxAmount: 0 }),
}));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/sla-reminders", () => ({ SLA_SETTING_KEYS: [], parseSlaSettings: () => ({ authHoldEnabled: true }) }));
vi.mock("@/lib/configurator/pre-order-persist", () => ({
  loadPreOrderTriggerAtHold: async () => null,
  preOrderFlagForResult: () => false,
}));
vi.mock("@/lib/referrals", () => ({ getPartnerByReferralCode: async () => null, isSelfReferral: async () => false }));
vi.mock("@/lib/checkout-code", () => ({
  CHECKOUT_CODE_MAX_LENGTH: 64,
  CHECKOUT_CODE_RATE_LIMITED_MESSAGE: "Too many code attempts.",
  checkoutCodeRateLimited: () => false,
  couponAccount: async () => null,
  resolveCheckoutCode: h.resolveCheckoutCode,
}));
vi.mock("@/lib/ecommerce/discounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/ecommerce/discounts")>()),
  checkCoupon: h.checkCoupon,
}));
vi.mock("@/lib/rules-engine", () => ({
  assertPreStripeRouteResolved: () => ({ ok: true }),
  inputsFromBolsterHeight: vi.fn(),
  inputsFromMpConfigData: vi.fn(),
  parseRecommendationRecord: () => ({}),
  recommendWithEngine: vi.fn(),
  toPersistedRecommendationRecord: vi.fn(),
}));

const { POST } = await import("@/app/api/results/hold/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN = "11111111-1111-4111-8111-111111111111";
const STAFF = { userId: "u", email: "s@x.test", memberId: "m", permissions: new Set(["results-edit"]) };
const half = { kind: "percent", value: 50 };

const post = (addonLines: unknown[], extra: Record<string, unknown> = {}) =>
  POST(
    new Request("https://x.test/api/results/hold", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        responseId: ID,
        token: TOKEN,
        email: "owner@x.test",
        phone: "91234567",
        discoverySource: "instagram",
        suggestedSize: "M",
        suggestedTier: "premium",
        preferenceLines: [
          { item_id: 1, quantity: 1, category: "cover" },
          { item_id: 2, quantity: 1, category: "case" },
        ],
        addonLines,
        shippingMethodId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        shippingAddress: { recipient: "Ada", line1: "1 Road", city: "Singapore", postal_code: "123456", country: "SG" },
        recommendationRecord: {},
        ...extra,
      }),
    }),
  );
const row = () => h.rows.get(ID)!;
const authorised = () => h.createHoldCheckout.mock.calls[0][0].amount;

beforeEach(() => {
  resetRateLimits();
  vi.clearAllMocks();
  h.base = 200;
  h.adminCtx = null;
  h.rows.clear();
  h.rows.set(ID, { id: ID, status: null, access_token: TOKEN, measured_by_type: "by_user" });
  h.method = { id: "m", slug: "standard", rate_source: "flat", base_rate: 10, free_above: null, currency: "SGD", countries: ["SG"] };
  h.requireAnyAdmin.mockResolvedValue(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  h.createHoldCheckout.mockResolvedValue({ sessionId: "cs_1", url: "https://stripe.test/cs_1" });
  h.resolveCheckoutCode.mockResolvedValue(null);
  h.checkCoupon.mockImplementation(async (c: unknown, goods: number) => ({ valid: true, coupon: c, discount_amount: goods / 10 }));
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
});

describe("POST /api/results/hold: a discount on an add-on line", () => {
  it("from Staff is saved on the line and the card authorises the discounted total", async () => {
    h.adminCtx = STAFF;
    const lines = [{ item_id: PAD, quantity: 1, discount: half }, { item_id: SPARE, quantity: 2, discount: { kind: "amount", value: 10 } }];
    expect((await post(lines)).status).toBe(200);
    expect(row().addon_lines).toEqual(lines);
    expect(row().authorized_amount).toBe(200 + 25 + 50 + 10);
    expect(authorised()).toBe(285);
  });

  it("from anyone else changes nothing: list price is charged and nothing is stored", async () => {
    expect((await post([{ item_id: PAD, quantity: 1, discount: half }])).status).toBe(200);
    expect(row().addon_lines).toEqual([{ item_id: PAD, quantity: 1 }]);
    expect(authorised()).toBe(260);
  });

  it("from Staff who may not sell changes nothing", async () => {
    h.adminCtx = { ...STAFF, permissions: new Set(["orders"]) };
    await post([{ item_id: PAD, quantity: 1, discount: half }]);
    expect(authorised()).toBe(260);
  });

  it("a customer sending the Result again keeps what Staff gave, and cannot raise it", async () => {
    h.rows.set(ID, { ...row(), addon_lines: [{ item_id: PAD, quantity: 1, discount: half }] });
    await post([{ item_id: PAD, quantity: 1, discount: { kind: "percent", value: 100 } }]);
    expect(row().addon_lines).toEqual([{ item_id: PAD, quantity: 1, discount: half }]);
    expect(authorised()).toBe(235);
  });

  it("more than its line is refused before any Checkout exists", async () => {
    h.adminCtx = STAFF;
    const res = await post([{ item_id: PAD, quantity: 1, discount: { kind: "amount", value: 51 } }]);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("Cervical Neck Support comes to S$50.00, so S$51.00 can't come off it.");
    expect(h.createHoldCheckout).not.toHaveBeenCalled();
    expect(row().status).toBeNull();
  });

  it("comes off before a discount code is judged and taken", async () => {
    h.adminCtx = STAFF;
    h.resolveCheckoutCode.mockResolvedValue({
      kind: "coupon",
      coupon: { id: "c", code: "TEN", discount_type: "percentage", discount_value: 10, max_discount: null },
    });
    await post([{ item_id: PAD, quantity: 1, discount: half }], { code: "TEN" });
    expect(h.checkCoupon.mock.calls[0][1]).toBe(225);
    expect(authorised()).toBe(225 - 22.5 + 10);
  });

  it("comes off before the free-shipping threshold is judged", async () => {
    h.adminCtx = STAFF;
    h.method.free_above = 250;
    await post([{ item_id: PAD, quantity: 1 }]);
    expect(authorised()).toBe(250);
    h.createHoldCheckout.mockClear();
    h.rows.set(ID, { id: ID, status: null, access_token: TOKEN, measured_by_type: "by_user" });
    await post([{ item_id: PAD, quantity: 1, discount: half }]);
    expect(authorised()).toBe(235);
  });

  it("a total under what Stripe can take is refused, with no Checkout", async () => {
    h.adminCtx = STAFF;
    h.base = 0;
    h.method.base_rate = 0;
    const res = await post([{ item_id: PAD, quantity: 1, discount: { kind: "percent", value: 100 } }]);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("below the S$0.50");
    expect(h.createHoldCheckout).not.toHaveBeenCalled();
  });

  it("on the Mbolster of a Paired build is priced into the one authorised total, from Staff only", async () => {
    const COMPANION = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const pairedBolster = {
      responseId: COMPANION,
      suggestedLength: "medium",
      measurements: { height_cm: 170, sleep_position: "side" },
      preferenceLines: [{ item_id: 2, quantity: 1, category: "case" }],
      addonLines: [{ item_id: PAD, quantity: 1, discount: half }],
    };
    await post([], { pairedBolster });
    expect(authorised()).toBe(460);
    h.createHoldCheckout.mockClear();
    h.rows.clear();
    h.rows.set(ID, { id: ID, status: null, access_token: TOKEN, measured_by_type: "by_user" });
    h.adminCtx = STAFF;
    await post([], { pairedBolster });
    expect(authorised()).toBe(435);
    expect(h.rows.get(COMPANION)!.addon_lines).toEqual([{ item_id: PAD, quantity: 1, discount: half }]);
  });
});
