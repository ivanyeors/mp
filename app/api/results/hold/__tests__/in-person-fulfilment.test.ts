import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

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
  shippingRow: { slug: "standard" } as Record<string, unknown>,
  createOrder: vi.fn(),
  sendPaymentRequest: vi.fn(),
  bolsterMix: [] as Array<Record<string, unknown>>,
  onUpdate: null as null | ((patch: Record<string, unknown>) => void),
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
        if (table === "result_bolster_filling_placements") {
          const hit = h.bolsterMix.filter((r) => filters.every((f) => f(r)));
          if (op === "delete") h.bolsterMix = h.bolsterMix.filter((r) => !hit.includes(r));
          if (op === "insert") h.bolsterMix.push(...(Array.isArray(payload) ? payload : [payload]));
          return hit;
        }
        if (table !== "mp_config_responses") return [];
        if (op === "insert") {
          h.rows.set(payload.id as string, { ...payload });
          return [{ ...payload }];
        }
        if (op === "update") h.onUpdate?.(payload);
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
          if (table === "shipping_methods") return { data: h.shippingRow, error: null };
          const [row] = run();
          return { data: row ?? null, error: null };
        },
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve(
            failed()
              ? { data: null, error: { message: "connection reset" } }
              : { data: run(), error: null },
          ).then(resolve),
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: h.getAuthUser }));
vi.mock("@/lib/auth/admin", () => ({
  requireAnyAdmin: h.requireAnyAdmin,
  requireAdmin: vi.fn(async () => null),
  getAdminContext: vi.fn(async () => (h.adminCtx ? { ...h.adminCtx, userId: "staff-user", email: "staff@mpillow.test" } : null)),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: vi.fn() }));
vi.mock("@/lib/staff-orders/from-result", () => ({ createOrderFromResult: h.createOrder }));
vi.mock("@/lib/staff-orders/send", () => ({ sendPaymentRequest: h.sendPaymentRequest }));
vi.mock("@/lib/locations", () => ({
  getLocation: vi.fn(async () => ({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", name: "Mpillow Studio", type: "own", address: "1 Studio Rd", postalCode: "111111" })),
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
const { InPersonSchema, HoldSchema, submitResult } = await import("@/app/api/results/hold/submit");
const { POST: payInPerson } = await import("@/app/api/staff-orders/from-result/route");
const { POST: holdRoute } = await import("@/app/api/results/hold/route");
const { counterPayBody } = await import("@/lib/configurator/counter-pay");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMPANION = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const STUDIO = { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", name: "Mpillow Studio", address: "1 Studio Rd", postal_code: "111111" };
const SHIP = {
  shippingMethodId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  shippingAddress: { recipient: "Ada", line1: "1 Road", city: "SG", postal_code: "123456" },
};

const base = {
  responseId: ID,
  email: "shopper@x.test",
  phone: "91234567",
  discoverySource: "instagram",
  suggestedSize: "M",
  suggestedTier: "premium",
  measurements: { name: "Ada Lim" },
  preferenceLines: [
    { item_id: 1, quantity: 1, category: "cover" },
    { item_id: 2, quantity: 1, category: "case" },
  ],
  recommendationRecord: {},
};

const parse = (extra: Record<string, unknown>) => InPersonSchema.safeParse({ ...base, ...extra });

beforeEach(() => {
  resetRateLimits();
  vi.clearAllMocks();
  h.rows.clear();
  h.loseRace = false;
  h.onUpdate = null;
  h.rows.set(ID, {
    id: ID,
    status: null,
    source: "online_purchase",
    attribution_source: null,
    customer_id: null,
    customer_email: null,
    payment_intent_id: null,
    order_id: null,
    paired_build_id: null,
    filling_template_id: 7,
    product_type: "pillow",
    suggested_size: "M",
    suggested_tier: "premium",
    suggested_length: null,
  });
  h.total = 200;
  h.bolsterMix = [];
  h.createOrder.mockResolvedValue({ ok: false, status: 500, error: "not under test" });
  h.adminCtx = { memberId: "m-1", permissions: new Set(["results"]) };
  h.getAuthUser.mockResolvedValue({ id: "staff-user", email: "staff@mpillow.test" });
  h.requireAnyAdmin.mockResolvedValue(null);
  h.customerForCustomisation.mockResolvedValue("c-typed");
  h.shippingRow = { slug: "standard" };
  h.telegramUpdates = JSON.stringify({ online_result_held: { enabled: false } });
  vi.stubGlobal("fetch", h.fetch.mockResolvedValue(new Response("{}")));
});

describe("the in-person fulfilment choice", () => {
  it("is Self-collect when Staff choose nothing, and needs no address or shipping option", () => {
    const parsed = parse({ collectLocationId: STUDIO.id });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.fulfilment).toBe("self_collect");
  });

  it.each([
    ["Self-collect with an address and shipping option", { fulfilment: "self_collect", collectLocationId: STUDIO.id, ...SHIP }],
    ["Self-collect with no studio", { fulfilment: "self_collect" }],
    ["Ship with no address", { fulfilment: "ship", shippingMethodId: SHIP.shippingMethodId }],
    ["Ship with no address or option", { fulfilment: "ship" }],
    ["Ship naming a studio", { fulfilment: "ship", collectLocationId: STUDIO.id, ...SHIP }],
    ["a third choice", { fulfilment: "collect_later", collectLocationId: STUDIO.id }],
  ])("refuses %s", (_why, extra) => {
    expect(parse(extra).success).toBe(false);
  });

  it("Ship with an address and option is accepted", () => {
    expect(parse({ fulfilment: "ship", ...SHIP }).success).toBe(true);
  });

  it("the guest and partner hold still needs an address and shipping option", () => {
    expect(HoldSchema.safeParse(base).success).toBe(false);
    expect(HoldSchema.safeParse({ ...base, ...SHIP }).success).toBe(true);
  });
});

describe("submitResult in person", () => {
  it("Self-collect saves the studio as the address, with the customer collecting, no shipping option and no shipping", async () => {
    const input = InPersonSchema.parse({ ...base, collectLocationId: STUDIO.id });
    const saved = await submitResult(new Request("https://x.test/api/staff-orders/from-result"), input, "in_person", STUDIO);
    expect(saved).not.toBeInstanceOf(Response);
    expect(h.rows.get(ID)).toMatchObject({
      status: "held",
      shipping_method: null,
      shipping_rate: null,
      authorized_amount: null,
      shipping_address: {
        recipient: "Ada Lim",
        line1: "1 Studio Rd",
        postal_code: "111111",
        country: "SG",
        collect_location: { id: STUDIO.id, name: STUDIO.name },
      },
    });
    expect(h.createHoldCheckout).not.toHaveBeenCalled();
  });

  it("a Paired build takes the one choice for both builds", async () => {
    h.rows.set(COMPANION, { id: COMPANION, status: "held", paired_build_id: ID, payment_intent_id: null, suggested_length: "medium" });
    h.bolsterMix = [{ result_id: COMPANION, slot: 1, item_id: 9 }];
    const input = InPersonSchema.parse({
      ...base,
      collectLocationId: STUDIO.id,
      pairedBolster: { responseId: COMPANION, suggestedLength: "medium", preferenceLines: [{ item_id: 2, quantity: 1, category: "case" }] },
    });
    const saved = await submitResult(new Request("https://x.test/api/staff-orders/from-result"), input, "in_person", STUDIO);
    expect(saved).not.toBeInstanceOf(Response);
    expect(h.rows.get(COMPANION)?.shipping_address).toEqual(h.rows.get(ID)?.shipping_address);
    expect(h.rows.get(COMPANION)?.shipping_method).toBeNull();
  });

  it("pressing Pay again without re-sending the Mbolster's mix keeps the mix it saved, and its template", async () => {
    h.rows.set(COMPANION, {
      id: COMPANION,
      status: "held",
      paired_build_id: ID,
      payment_intent_id: null,
      filling_fingerprint: "fp-bolster",
      filling_template_id: 12,
      suggested_length: "medium",
    });
    h.bolsterMix = [{ result_id: COMPANION, slot: 1, item_id: 9 }];
    const input = InPersonSchema.parse({
      ...base,
      collectLocationId: STUDIO.id,
      pairedBolster: { responseId: COMPANION, suggestedLength: "medium", preferenceLines: [{ item_id: 2, quantity: 1, category: "case" }] },
    });
    const saved = await submitResult(new Request("https://x.test/api/staff-orders/from-result"), input, "in_person", STUDIO);
    expect(saved).not.toBeInstanceOf(Response);
    expect(h.bolsterMix).toEqual([{ result_id: COMPANION, slot: 1, item_id: 9 }]);
    expect(h.rows.get(COMPANION)).toMatchObject({ filling_fingerprint: "fp-bolster", filling_template_id: 12 });
  });

  it("the guest hold still replaces the Mbolster's saved mix as before", async () => {
    h.rows.set(COMPANION, { id: COMPANION, status: "held", paired_build_id: ID, payment_intent_id: null });
    h.bolsterMix = [{ result_id: COMPANION, slot: 1, item_id: 9 }];
    const input = HoldSchema.parse({
      ...base,
      ...SHIP,
      pairedBolster: { responseId: COMPANION, suggestedLength: "medium", preferenceLines: [{ item_id: 2, quantity: 1, category: "case" }] },
    });
    const saved = await submitResult(new Request("https://x.test/api/results/hold"), input, "hold");
    expect(saved).not.toBeInstanceOf(Response);
    expect(h.bolsterMix).toEqual([]);
  });

  it("Ship cannot use the self-collect shipping option: Self-collect is its own choice", async () => {
    h.shippingRow = { slug: "self-collect", collect_location_id: STUDIO.id };
    const input = InPersonSchema.parse({ ...base, fulfilment: "ship", ...SHIP });
    const saved = await submitResult(new Request("https://x.test/api/staff-orders/from-result"), input, "in_person");
    expect(saved).toBeInstanceOf(Response);
    expect((saved as Response).status).toBe(400);
    expect(h.rows.get(ID)?.status).toBeNull();
    expect(h.customerForCustomisation).not.toHaveBeenCalled();
  });
});

describe("POST /api/staff-orders/from-result refuses before anything is written", () => {
  const pay = (extra: Record<string, unknown> = {}) =>
    payInPerson(
      new Request("https://x.test/api/staff-orders/from-result", {
        method: "POST",
        body: JSON.stringify({ ...base, collectLocationId: STUDIO.id, pay: "link", ...extra }),
      }),
    );
  const untouched = () => {
    expect(h.rows.get(ID)?.status).toBeNull();
    expect(h.customerForCustomisation).not.toHaveBeenCalled();
    expect(h.createOrder).not.toHaveBeenCalled();
  };

  it.each([
    ["an Assist-link draft", { source: "staff_assisted" }],
    ["a Partner-assisted customisation", { attribution_source: "assist" }],
  ])("%s keeps its own way of paying: no Order, source and attribution kept", async (_why, stored) => {
    h.rows.set(ID, { ...h.rows.get(ID)!, ...stored });
    const res = await pay();
    expect(res.status).toBe(409);
    expect(h.rows.get(ID)).toMatchObject(stored);
    untouched();
  });

  it("no fillings laid out and none saved", async () => {
    h.rows.set(ID, { ...h.rows.get(ID)!, filling_template_id: null });
    const res = await pay();
    expect(res.status).toBe(400);
    untouched();
  });

  it("a Paired build whose Mbolster has no fillings", async () => {
    const res = await pay({
      pairedBolster: { responseId: COMPANION, suggestedLength: "medium", preferenceLines: [{ item_id: 2, quantity: 1, category: "case" }] },
    });
    expect(res.status).toBe(400);
    expect(h.rows.has(COMPANION)).toBe(false);
    untouched();
  });

  it("a total below what Stripe can take", async () => {
    h.total = 0.2;
    const res = await pay();
    expect(res.status).toBe(409);
    untouched();
  });

  it("an ordinary Staff-device draft goes through to the Order", async () => {
    const res = await pay();
    expect(res.status).toBe(500);
    expect(h.rows.get(ID)?.status).toBe("held");
    expect(h.createOrder).toHaveBeenCalledTimes(1);
  });

  describe("a saved mix counts only for the build it was laid out for", () => {
    const paired = (length: string) => ({
      pairedBolster: { responseId: COMPANION, suggestedLength: length, preferenceLines: [{ item_id: 2, quantity: 1, category: "case" }] },
    });
    const savedCompanion = () => {
      h.rows.set(COMPANION, { id: COMPANION, status: "held", paired_build_id: ID, payment_intent_id: null, suggested_length: "medium", filling_template_id: null });
      h.bolsterMix = [{ result_id: COMPANION, slot: 1, item_id: 9 }];
    };

    it.each([
      ["tier", { suggested_tier: "basic" }],
      ["size", { suggested_size: "L" }],
      ["product", { product_type: "bolster", suggested_size: null, suggested_tier: null, suggested_length: "medium" }],
    ])("the Mpillow's %s changed since its mix was saved: refused, nothing written", async (_what, stored) => {
      h.rows.set(ID, { ...h.rows.get(ID)!, ...stored, status: "held" });
      const before = structuredClone(h.rows.get(ID));
      const res = await pay();
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "Lay out the fillings before paying." });
      expect(h.rows.get(ID)).toEqual(before);
      expect(h.customerForCustomisation).not.toHaveBeenCalled();
      expect(h.createOrder).not.toHaveBeenCalled();
    });

    it("the Mbolster's length changed since its mix was saved: refused, nothing written, its mix untouched", async () => {
      savedCompanion();
      const before = structuredClone(h.rows.get(COMPANION));
      const res = await pay(paired("long"));
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "Lay out the fillings before paying." });
      expect(h.rows.get(COMPANION)).toEqual(before);
      expect(h.bolsterMix).toEqual([{ result_id: COMPANION, slot: 1, item_id: 9 }]);
      expect(h.rows.get(ID)?.status).toBeNull();
      expect(h.customerForCustomisation).not.toHaveBeenCalled();
      expect(h.createOrder).not.toHaveBeenCalled();
    });

    const staffSaved = { status: "held", assigned_size: "L", assigned_tier: "premium", assigned_length: null, final_amount: 420 };

    it("MONEY: the Mpillow's mix was saved with Staff's build (L), so Pay for the customer's M is refused, nothing written", async () => {
      h.rows.set(ID, { ...h.rows.get(ID)!, ...staffSaved });
      const before = structuredClone(h.rows.get(ID));
      const res = await pay();
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "Lay out the fillings before paying." });
      expect(h.rows.get(ID)).toEqual(before);
      expect(h.createOrder).not.toHaveBeenCalled();
    });

    it("Pay for the build Staff saved, with no mix re-sent, uses the mix saved with it", async () => {
      h.rows.set(ID, { ...h.rows.get(ID)!, ...staffSaved });
      const res = await pay({ suggestedSize: "L" });
      expect(res.status).toBe(500);
      expect(h.createOrder).toHaveBeenCalledTimes(1);
      expect(h.rows.get(ID)).toMatchObject({ suggested_size: "L", suggested_tier: "premium", filling_template_id: 7 });
    });

    it("MONEY: the Mbolster's mix was saved with Staff's long, so Pay for medium is refused, its mix untouched", async () => {
      savedCompanion();
      h.rows.set(COMPANION, { ...h.rows.get(COMPANION)!, assigned_length: "long", final_amount: 180 });
      const res = await pay(paired("medium"));
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "Lay out the fillings before paying." });
      expect(h.bolsterMix).toEqual([{ result_id: COMPANION, slot: 1, item_id: 9 }]);
      expect(h.createOrder).not.toHaveBeenCalled();
    });

    it("MONEY: after its unpaid Order was cancelled, the mix belongs to the Order's build (L), so Pay for M is refused", async () => {
      h.rows.set(ID, { ...h.rows.get(ID)!, ...staffSaved, final_amount: null });
      const res = await pay();
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "Lay out the fillings before paying." });
      expect(h.createOrder).not.toHaveBeenCalled();
    });

    it("MONEY: a Save assignment on the Mbolster that lands while Pay runs is not written over", async () => {
      savedCompanion();
      h.rows.set(COMPANION, { ...h.rows.get(COMPANION)!, updated_at: "t1" });
      h.onUpdate = (patch) => {
        if (patch.product_type !== "bolster") return;
        Object.assign(h.rows.get(COMPANION)!, { assigned_length: "long", final_amount: 180, filling_template_id: 12, updated_at: "t2" });
      };
      const res = await pay(paired("medium"));
      expect(res.status).toBe(409);
      expect(h.rows.get(COMPANION)).toMatchObject({ assigned_length: "long", final_amount: 180, filling_template_id: 12 });
      expect(h.createOrder).not.toHaveBeenCalled();
    });

    it("Pay for the Mbolster length Staff saved uses the mix saved with it", async () => {
      savedCompanion();
      h.rows.set(COMPANION, { ...h.rows.get(COMPANION)!, assigned_length: "long", final_amount: 180 });
      const res = await pay(paired("long"));
      expect(res.status).toBe(500);
      expect(h.createOrder).toHaveBeenCalledTimes(1);
      expect(h.bolsterMix).toEqual([{ result_id: COMPANION, slot: 1, item_id: 9 }]);
    });

    it("the same build pressed again with no mix re-sent goes through and keeps both mixes", async () => {
      savedCompanion();
      const res = await pay(paired("medium"));
      expect(res.status).toBe(500);
      expect(h.createOrder).toHaveBeenCalledTimes(1);
      expect(h.rows.get(ID)?.status).toBe("held");
      expect(h.rows.get(COMPANION)?.suggested_length).toBe("medium");
      expect(h.bolsterMix).toEqual([{ result_id: COMPANION, slot: 1, item_id: 9 }]);
    });
  });
});

describe("what the review step sends: Staff pay at the counter, guests take the hold", () => {
  const reviewStepBody = { ...base, ...SHIP, cancelPath: "/mp-config" };
  const staffBody = { ...reviewStepBody, handover: true };
  const post = (route: (req: Request) => Promise<Response>, body: Record<string, unknown>) =>
    route(new Request("https://x.test/api", { method: "POST", body: JSON.stringify(body) }));

  const madeOrder = (handOverOnPayment: boolean) => {
    h.createOrder.mockResolvedValue({
      ok: true,
      orderId: "order-1",
      orderNumber: "MP-1001",
      token: "tok-1",
      expiresAt: "2026-12-23T00:00:00.000Z",
      total: 200,
      locale: "en-US",
      resultIds: [ID],
      handOverOnPayment,
    });
    h.sendPaymentRequest.mockResolvedValue({ ok: true, sentTo: "shopper@x.test" });
  };

  it.each([
    ["Self-collect", "self_collect", true],
    ["Ship", "ship", false],
  ] as const)("Pay on a Staff device, %s: no hold checkout, the Order and its Payment link come back", async (_label, fulfilment, handOver) => {
    madeOrder(handOver);
    const res = await post(payInPerson, counterPayBody(staffBody, { fulfilment, studioId: STUDIO.id }, "link"));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      resultId: ID,
      fulfilment,
      handOverOnPayment: handOver,
      order: { id: "order-1", order_number: "MP-1001", total: 200 },
      emailed: { ok: true, sentTo: "shopper@x.test" },
    });
    expect(body.link.url).toContain("tok-1");
    expect(h.createHoldCheckout).not.toHaveBeenCalled();
    expect(h.createOrder).toHaveBeenCalledWith(expect.anything(), ID, expect.anything());
    expect(h.sendPaymentRequest).toHaveBeenCalledWith(expect.anything(), "order-1", expect.anything());
    expect(h.rows.get(ID)).toMatchObject({ authorized_amount: null, payment_intent_id: null });
  });

  it.each([
    ["Self-collect", "self_collect", true],
    ["Ship", "ship", false],
  ] as const)("Pay in-store on a Staff device, %s: no hold checkout, no Payment request, no link", async (_label, fulfilment, handOver) => {
    madeOrder(handOver);
    const res = await post(payInPerson, counterPayBody(staffBody, { fulfilment, studioId: STUDIO.id }, "in_store"));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ ok: true, resultId: ID, fulfilment, handOverOnPayment: handOver, link: null, emailed: null });
    expect(h.createHoldCheckout).not.toHaveBeenCalled();
    expect(h.createOrder).toHaveBeenCalledWith(expect.anything(), ID, expect.anything());
    expect(h.sendPaymentRequest).not.toHaveBeenCalled();
    expect(h.rows.get(ID)).toMatchObject({ authorized_amount: null, payment_intent_id: null });
  });

  it.each([
    ["the other press saved the draft first", () => (h.loseRace = true)],
  ])("a press that loses the save to a concurrent one (%s) is a 409 and makes no Order", async (_why, lose) => {
    madeOrder(true);
    lose();
    const res = await post(payInPerson, counterPayBody(staffBody, { fulfilment: "self_collect", studioId: STUDIO.id }, "in_store"));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This Result changed while it was being submitted. Please refresh and try again.");
    expect(h.createOrder).not.toHaveBeenCalled();
  });

  it("Pay on a Result still waiting for its card hold is refused before anything is overwritten", async () => {
    madeOrder(true);
    h.rows.set(ID, { ...h.rows.get(ID)!, status: "held", authorized_amount: 200, payment_intent_id: null });
    const before = structuredClone(h.rows.get(ID));
    const res = await post(payInPerson, counterPayBody(staffBody, { fulfilment: "self_collect", studioId: STUDIO.id }, "link"));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "A card hold was started for this customisation. Wait for it, or cancel it first." });
    expect(h.rows.get(ID)).toEqual(before);
    expect(h.createOrder).not.toHaveBeenCalled();
    expect(h.sendPaymentRequest).not.toHaveBeenCalled();
  });

  it("the same review step for a guest still takes the card hold", async () => {
    h.adminCtx = null;
    h.getAuthUser.mockResolvedValue(null);
    h.createHoldCheckout.mockResolvedValue({ sessionId: "cs_1", url: "https://stripe.test/cs_1" });
    const res = await post(holdRoute, reviewStepBody);
    expect(res.status).toBe(200);
    expect(h.createHoldCheckout).toHaveBeenCalledTimes(1);
    expect(h.createOrder).not.toHaveBeenCalled();
  });
});
