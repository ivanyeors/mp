import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";
import { NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  telegramUpdates: null as string | null,
  settingsFail: false,
  requireAnyAdmin: vi.fn(),
  getAuthUser: vi.fn(),
  createHoldCheckout: vi.fn(),
  sendEmail: vi.fn(),
  total: 200,
  fetch: vi.fn(),
  customerForCustomisation: vi.fn(),
  adminCtx: null as { memberId: string; permissions: Set<string> } | null,
  loseRace: false,
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let op: "select" | "update" | "insert" | "delete" = "select";
      let payload: Record<string, unknown> = {};
      const run = () => {
        if (table === "items") {
          return [{ id: 1, category: "cover", name: "Cover" }, { id: 2, category: "case", name: "Case" }];
        }
        if (table === "site_settings") {
          const stored = h.telegramUpdates === null ? [] : [{ key: "crm_telegram_updates", value: h.telegramUpdates }];
          return stored.filter((r) => filters.every((f) => f(r)));
        }
        if (table === "customers") {
          return [
            { id: "c-staff", auth_user_id: "staff-user" },
            { id: "c-shopper-login", auth_user_id: "shopper-user" },
          ].filter((r) => filters.every((f) => f(r)));
        }
        if (table !== "mp_config_responses") return [];
        if (op === "insert") {
          h.rows.set(payload.id as string, { ...payload });
          return [{ ...payload }];
        }
        if (op === "update" && h.loseRace) return [];
        const hit = [...h.rows.values()].filter((r) => filters.every((f) => f(r)));
        for (const r of hit) {
          if (op === "delete") h.rows.delete(r.id as string);
          if (op === "update") h.rows.set(r.id as string, { ...r, ...payload });
        }
        return hit.map((r) => ({ ...r }));
      };
      const failed = () => table === "site_settings" && h.settingsFail;
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        neq: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) !== v), b),
        is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c] ?? null)), b),
        delete: () => ((op = "delete"), b),
        update: (p: Record<string, unknown>) => ((op = "update"), (payload = p), b),
        insert: (p: Record<string, unknown>) => ((op = "insert"), (payload = p), b),
        upsert: async (row: Record<string, unknown>) => {
          const id = row.id as string;
          h.rows.set(id, { ...h.rows.get(id), ...row });
          return { error: null };
        },
        maybeSingle: async () => {
          if (failed()) return { data: null, error: { message: "connection reset" } };
          if (table === "shipping_methods") return { data: { slug: "standard" }, error: null };
          const [row] = run();
          return { data: row ?? null, error: null };
        },
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve(
            failed() ? { data: null, error: { message: "connection reset" } } : { data: run(), error: null },
          ).then(resolve),
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: h.getAuthUser }));
vi.mock("@/lib/auth/admin", () => ({
  requireAnyAdmin: h.requireAnyAdmin,
  getAdminContext: vi.fn(async () => h.adminCtx),
}));
vi.mock("@/lib/staff/working-as", () => ({ actingProfile: vi.fn(async () => ({ id: "profile-1" })) }));
vi.mock("@/lib/authorization-hold", () => ({ createHoldCheckout: h.createHoldCheckout }));
vi.mock("@/lib/email", () => ({ getEmailTransport: () => ({ send: h.sendEmail }) }));
vi.mock("@/lib/email/transport", () => ({ getDefaultFromAddress: () => "from@x.test" }));
vi.mock("@/lib/email/results", async (orig) => ({
  RESULT_EMAIL_COPY: (await orig<typeof import("@/lib/email/results")>()).RESULT_EMAIL_COPY,
  renderResultHeldEmail: () => ({ subject: "held", html: "", text: "" }),
}));
vi.mock("@/lib/discovery-source", () => ({
  getDiscoverySourceCatalog: vi.fn().mockResolvedValue([]),
  validateDiscoverySource: () => null,
  normalizeDiscoverySourceOther: () => null,
}));
vi.mock("@/lib/results/composed-sellable", () => ({
  BOLSTER_LENGTHS: ["short", "medium", "long"],
  loadComposedSellable: vi.fn().mockResolvedValue({
    ok: true,
    sellable: { currency: "SGD", msrpByFamily: {}, defaultCover: null, defaultCase: null, caseOptions: [] },
  }),
}));
vi.mock("@/lib/pricing/composed-price", () => ({
  placedChargeLines: () => [],
  resolvePreferences: () => ({ chosenCover: null, chosenCase: null }),
  priceComposedBuild: () => ({ ok: true, subtotal: 200, lineDiscounts: 0, net: 200 }),
}));
vi.mock("@/lib/shop/customization-inventory", () => ({
  isCaseInventoryCategory: () => false,
  isProtectorInventoryCategory: () => false,
  itemMatchesPreferenceRole: () => true,
}));
vi.mock("@/lib/ecommerce/shipping", () => ({ calculateShippingRate: () => 0 }));
vi.mock("@/lib/ecommerce/tax", () => ({
  resolveTaxRuleForRegion: vi.fn().mockResolvedValue(null),
  computeTax: () => ({ taxAmount: 0 }),
}));
vi.mock("@/lib/result-pricing", () => ({ priceResult: () => ({ total: h.total }) }));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: vi.fn().mockResolvedValue({}) }));
vi.mock("@/lib/sla-reminders", () => ({
  SLA_SETTING_KEYS: [],
  parseSlaSettings: () => ({ authHoldEnabled: true }),
}));
vi.mock("@/lib/configurator/pre-order-persist", () => ({
  loadPreOrderTriggerAtHold: vi.fn().mockResolvedValue(null),
  preOrderFlagForResult: () => false,
}));
vi.mock("@/lib/referrals", () => ({
  getPartnerByReferralCode: vi.fn().mockResolvedValue(null),
  isSelfReferral: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/rules-engine", () => ({
  assertPreStripeRouteResolved: () => ({ ok: true }),
  inputsFromBolsterHeight: vi.fn(),
  inputsFromMpConfigData: vi.fn(),
  parseRecommendationRecord: () => ({}),
  recommendWithEngine: vi.fn(),
  toPersistedRecommendationRecord: vi.fn(),
}));

vi.mock("@/lib/crm/customisation-customer", () => ({ customerForCustomisation: h.customerForCustomisation }));

const { POST } = await import("@/app/api/results/hold/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMPANION = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TOKEN = "11111111-1111-4111-8111-111111111111";

const heldRow = {
  id: ID,
  status: "held",
  source: "online_purchase",
  access_token: TOKEN,
  customer_id: null,
  customer_email: "owner@x.test",
  payment_intent_id: null,
  order_id: null,
  paired_build_id: null,
};

const pairedBolster = {
  responseId: COMPANION,
  suggestedLength: "medium",
  measurements: { height_cm: 170 },
  preferenceLines: [{ item_id: 2, quantity: 1, category: "case" }],
};

const post = (extra: Record<string, unknown> = {}) =>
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
        shippingMethodId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        shippingAddress: { recipient: "Ada", line1: "1 Road", city: "SG", postal_code: "123456" },
        recommendationRecord: {},
        ...extra,
      }),
    }),
  );

beforeEach(() => {
  resetRateLimits();
  vi.clearAllMocks();
  h.total = 200;
  h.rows.clear();
  h.rows.set(ID, { ...heldRow });
  h.telegramUpdates = JSON.stringify({ online_result_held: { enabled: false } });
  h.settingsFail = false;
  h.getAuthUser.mockResolvedValue(null);
  h.requireAnyAdmin.mockResolvedValue(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  h.createHoldCheckout.mockResolvedValue({ sessionId: "cs_1", url: "https://stripe.test/cs_1" });
  h.sendEmail.mockResolvedValue(undefined);
  h.adminCtx = null;
  h.loseRace = false;
  h.customerForCustomisation.mockImplementation(async (_admin: unknown, contact: { email: string }) =>
    contact.email === "staff@mpillow.test" ? "c-staff" : "c-typed",
  );
  h.fetch.mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", h.fetch);
});

const staffSignedIn = () => {
  h.adminCtx = { memberId: "m-1", permissions: new Set(["results"]) };
  h.getAuthUser.mockResolvedValue({ id: "staff-user", email: "staff@mpillow.test" });
};
const held = () => h.rows.get(ID)!;

describe("POST /api/results/hold — the buyer is the email typed", () => {
  it("on a Staff device, another email typed: the Result's Customer is that email's, never the Staff login's", async () => {
    staffSignedIn();
    const res = await post({ email: "shopper@x.test" });
    expect(res.status).toBe(200);
    expect(held().customer_id).toBe("c-typed");
    expect(held().customer_email).toBe("shopper@x.test");
    expect(h.customerForCustomisation).toHaveBeenCalledTimes(1);
  });

  it("on a Staff device, the Staff member's own email typed: theirs", async () => {
    staffSignedIn();
    const res = await post({ email: "staff@mpillow.test" });
    expect(res.status).toBe(200);
    expect(held().customer_id).toBe("c-staff");
  });

  it("on a Staff device, a Paired build's companion goes to the typed email's Customer too", async () => {
    staffSignedIn();
    const res = await post({ email: "shopper@x.test", pairedBolster });
    expect(res.status).toBe(200);
    expect(held().customer_id).toBe("c-typed");
    expect(h.rows.get(COMPANION)?.customer_id).toBe("c-typed");
  });

  it("a signed-in customer who is not Staff keeps the Customer of their login", async () => {
    h.getAuthUser.mockResolvedValue({ id: "shopper-user", email: "login@x.test" });
    const res = await post({ email: "typed@x.test" });
    expect(res.status).toBe(200);
    expect(held().customer_id).toBe("c-shopper-login");
    expect(h.customerForCustomisation).toHaveBeenCalledTimes(1);
  });

  it("a guest who is not Staff gets no Customer stamped, as before", async () => {
    const res = await post({ email: "typed@x.test" });
    expect(res.status).toBe(200);
    expect(held().customer_id).toBeNull();
  });

  it("on a Staff device, a hold refused at card checkout records no Customer and no consent", async () => {
    staffSignedIn();
    h.createHoldCheckout.mockRejectedValue(new Error("card network down"));
    const res = await post({ email: "new.shopper@x.test", marketingEmail: true });
    expect(res.status).toBe(500);
    expect(h.customerForCustomisation).not.toHaveBeenCalled();
    expect(held().customer_id).toBeNull();
  });

  it("on a Staff device, a hold that loses the race records no Customer and no consent", async () => {
    staffSignedIn();
    h.loseRace = true;
    const res = await post({ email: "new.shopper@x.test", marketingEmail: true });
    expect(res.status).toBe(409);
    expect(h.customerForCustomisation).not.toHaveBeenCalled();
    expect(held().customer_id).toBeNull();
  });

  it("on a Staff device, a deferred hold stays unlinked, as before", async () => {
    staffSignedIn();
    h.rows.set(ID, { ...heldRow, status: null, source: "staff_assisted", customer_email: null });
    const res = await post({
      deferred: true,
      email: "shopper@x.test",
      preferenceLines: [],
      shippingMethodId: undefined,
      shippingAddress: undefined,
    });
    expect(res.status).toBe(200);
    expect(held().customer_id).toBeNull();
    expect(h.customerForCustomisation).toHaveBeenCalledTimes(1);
  });
});
