import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { resetRateLimits } from "@/lib/rate-limit";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  staff: null as null | Record<string, unknown>,
  cookie: undefined as string | undefined,
  emails: [] as Array<{ to: string; subject: string; text: string }>,
  user: null as null | { id: string },
  emailDown: false,
}));

vi.mock("next/headers", async (orig) => ({
  ...(await orig<typeof import("next/headers")>()),
  cookies: async () => ({ get: (name: string) => (name === "mp_working_as" && h.cookie ? { value: h.cookie } : undefined) }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const f = await import("./paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});
vi.mock("@/lib/stripe/client", async () => {
  const f = await import("./paired-build.fakes");
  return { getStripe: () => f.fakeStripeClient };
});
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => h.user }));
vi.mock("@/lib/auth/admin", () => {
  const denied = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return {
    getAdminContext: async () => h.staff,
    requireAdminContext: async () => {
      if (!h.staff) throw denied();
      return h.staff;
    },
    requireAdmin: async () => (h.staff ? null : denied()),
    requireAnyAdmin: async () => (h.staff ? null : denied()),
  };
});
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  getEmailTransport: () => ({
    send: async (m: { to: string; subject: string; text: string }) => {
      if (h.emailDown) throw new Error("email transport down");
      h.emails.push(m);
    },
  }),
}));
vi.mock("@/lib/email/transport", () => ({ getDefaultFromAddress: () => "shop@x.test" }));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: async () => "sent" }));
vi.mock("@/lib/discovery-source", () => ({
  getDiscoverySourceCatalog: async () => [],
  validateDiscoverySource: () => null,
  normalizeDiscoverySourceOther: () => null,
}));
vi.mock("@/lib/referrals", () => ({ getPartnerByReferralCode: async () => null, isSelfReferral: async () => false }));
vi.mock("@/lib/configurator/pre-order-persist", async (orig) => ({
  ...(await orig<typeof import("@/lib/configurator/pre-order-persist")>()),
  loadPreOrderTriggerAtHold: async () => ({ preferenceStocks: [100], composedBuildable: 100 }),
}));
vi.mock("@/lib/config-upload", () => ({ listConfigUploads: async () => [] }));
vi.mock("@/lib/results/composed-sellable", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/composed-sellable")>()),
  loadComposedSellable: async (_admin: unknown, key: { productType: string }) =>
    key.productType === "pillow"
      ? {
          ok: true,
          sellable: {
            bomLines: [
              { item_id: 50, quantity: 1, category: "packaging" },
              { item_id: 1, quantity: 1, category: "cover" },
              { item_id: 2, quantity: 1, category: "pillow_case" },
            ],
            msrp: 300,
            priceFault: null,
            msrpByFamily: { linen: 300 },
            defaultCover: { item_id: 1, msrp: 20 },
            defaultCase: { item_id: 2, msrp: 30, family: "linen" },
            caseOptions: [{ item_id: 2, msrp: 30, family: "linen" }],
            coverOptions: [{ item_id: 1, msrp: 20 }],
            currency: "SGD",
          },
        }
      : {
          ok: true,
          sellable: {
            bomLines: [
              { item_id: 51, quantity: 1, category: "packaging" },
              { item_id: 3, quantity: 1, category: "bolster_case" },
            ],
            msrp: 150,
            priceFault: null,
            msrpByFamily: { "": 150 },
            defaultCover: null,
            defaultCase: { item_id: 3, msrp: 25 },
            caseOptions: [{ item_id: 3, msrp: 25 }],
            coverOptions: [],
            currency: "SGD",
          },
        },
}));
vi.mock("@/lib/pricing/service-prices", async (orig) => ({
  ...(await orig<typeof import("@/lib/pricing/service-prices")>()),
  loadServicePrices: async () => ({
    measurement_basic: { msrp: 20, costPrice: 5 },
    measurement_premium: { msrp: 40, costPrice: 10 },
  }),
}));
vi.mock("@/lib/ecommerce/tax", async (orig) => ({
  ...(await orig<typeof import("@/lib/ecommerce/tax")>()),
  resolveTaxRuleForRegion: async () => ({ region: "SG", name: "GST", rate: 0.09, mode: "exclusive", appliesToShipping: false }),
}));

const f = await import("./paired-build.fakes");
const { pairedHoldBody } = await import("@/lib/configurator/paired-mbolster");
const holdRoute = await import("@/app/api/results/hold/route");
const assignRoute = await import("@/app/api/results/[id]/assign/route");
const requestPaymentRoute = await import("@/app/api/results/[id]/request-payment/route");
const cardRequestRoute = await import("@/app/api/results/[id]/card-request/route");
const finishRoute = await import("@/app/api/results/[id]/finish/route");
const cancelRoute = await import("@/app/api/results/[id]/cancel/route");
const responseRoute = await import("@/app/api/mp-config/responses/[id]/route");
const { staffWorkResults, staffWorkSummary } = await import("@/lib/staff/work");

const ANCHOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMP = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TOKEN = "11111111-1111-4111-8111-111111111111";
const SHIP = "5a5a5a5a-5a5a-4a5a-8a5a-5a5a5a5a5a5a";
const SOLO = "0a0a0a0a-0000-4000-8000-00000000000a";
const JESS = "0b0b0b0b-0000-4000-8000-00000000000b";
const KAI = "0c0c0c0c-0000-4000-8000-00000000000c";

const ctx = (memberId: string, userId: string, email: string) => ({
  memberId,
  userId,
  email,
  roleId: "r",
  roleKey: "admin",
  roleName: "Admin",
  isOwner: false,
  grantsAll: true,
  permissions: new Set(["results", "orders"]),
  isBootstrap: false,
});
const PERSONAL = ctx("member-solo", "user-solo", "solo@x.test");
const SHARED = ctx("member-studio", "user-studio", "studio@x.test");

const T0 = new Date("2026-12-21T02:00:00.000Z");

function seed() {
  f.resetDb({
    items: [
      { id: 1, name: "Tencel cover", subtype: null, category: "cover", price_family: null },
      { id: 2, name: "Linen case", subtype: null, category: "pillow_case", price_family: "linen" },
      { id: 3, name: "Bolster case", subtype: null, category: "bolster_case", price_family: null, size: "M" },
      { id: 10, name: "Latex chips", subtype: null, category: "filling", price_family: null },
      { id: 11, name: "Fibre", subtype: null, category: "filling", price_family: null },
      { id: 50, name: "Pillow box", subtype: null, category: "packaging", price_family: null },
      { id: 51, name: "Bolster bag", subtype: null, category: "packaging", price_family: null },
    ],
    item_prices: [
      { item_id: 1, msrp: 20, cost_price: 4 },
      { item_id: 2, msrp: 30, cost_price: 6 },
      { item_id: 3, msrp: 25, cost_price: 5 },
      { item_id: 10, msrp: null, cost_price: 1 },
      { item_id: 11, msrp: null, cost_price: 1 },
      { item_id: 50, msrp: null, cost_price: 2 },
      { item_id: 51, msrp: null, cost_price: 2 },
    ],
    inventory_balances: [1, 2, 3, 10, 11, 50, 51].map((item_id) => ({ item_id, on_hand: 100 })),
    bom_templates: [
      { id: 7, kind: "pillow", key: "M", role: "filling", is_active: true, name: "Soft M" },
      { id: 8, kind: "bolster", key: "medium", role: "filling", is_active: true, name: "Bolster medium" },
    ],
    bom_template_keys: [
      { template_id: 7, key: "M" },
      { template_id: 8, key: "medium" },
    ],
    bom_template_lines: [
      { template_id: 7, item_id: 10, quantity: 3 },
      { template_id: 8, item_id: 11, quantity: 2 },
    ],
    shipping_methods: [{ id: SHIP, slug: "standard", is_active: true, base_rate: 10, free_above: null, content: {} }],
    mp_staff: [
      { id: SOLO, name: "Solo", admin_user_id: "member-solo", created_at: "2026-10-04T00:00:00.000Z", archived_at: null },
      { id: JESS, name: "Jess", admin_user_id: "member-studio", created_at: "2026-10-04T00:00:00.000Z", archived_at: null },
      { id: KAI, name: "Kai Lin", admin_user_id: "member-studio", created_at: "2026-10-04T00:00:00.000Z", archived_at: null },
    ],
    mp_config_responses: [
      {
        id: ANCHOR,
        data: { name: "Ada" },
        is_final: false,
        status: null,
        source: "online_purchase",
        product_type: "pillow",
        access_token: TOKEN,
        customer_id: null,
        customer_email: null,
        measured_by_type: "by_user",
        measured_by_staff_id: null,
        payment_intent_id: null,
        paired_build_id: null,
        order_id: null,
        created_at: T0.toISOString(),
        payment_reminder_count: 0,
      },
    ],
  });
}

const pillowHold = (extra: Row = {}): Row => ({
  responseId: ANCHOR,
  token: TOKEN,
  email: "ada@x.test",
  phone: "91234567",
  discoverySource: "instagram",
  measurements: { name: "Ada", sleepPositionType: ["side"] },
  suggestedSize: "M",
  suggestedTier: "premium",
  preferenceLines: [
    { item_id: 1, quantity: 1, category: "cover" },
    { item_id: 2, quantity: 1, category: "case" },
  ],
  addonLines: [],
  shippingMethodId: SHIP,
  shippingAddress: { recipient: "Ada", line1: "1 Road", city: "Singapore", postal_code: "123456", country: "SG" },
  cancelPath: "/mp-config",
  recommendationRecord: {
    flow: "premium-mpillow",
    entryFlow: "premium-mpillow",
    finalFlow: "premium-mpillow",
    size: "M",
    flowRoute: { targetFlow: "mbolster", reason: "You already sleep with a bolster.", nodeId: "route-mbolster" },
    flowRouteDecision: "pending",
  },
  ...extra,
});
const bolster = {
  responseId: COMP,
  suggestedLength: "medium",
  measurements: { height_cm: 170, sleep_position: "side" as const },
  preferenceLines: [{ item_id: 3, quantity: 1, category: "case" as const }],
  addonLines: [] as Array<{ item_id: number; quantity: number }>,
  recommendationRecord: { flow: "mbolster", size: "medium" },
};

const BASE = "http://localhost:3000";
const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function call(res: Promise<Response> | Response) {
  const r = await res;
  return { status: r.status, body: (await r.json().catch(() => null)) as Row };
}

async function as<T>(who: Record<string, unknown> | null, fn: () => Promise<T>): Promise<T> {
  h.staff = who;
  try {
    return await fn();
  } finally {
    h.staff = null;
  }
}

const hold = (body: Row) => call(holdRoute.POST(new Request(`${BASE}/api/results/hold`, json(body))));
const holdPair = () => hold(pairedHoldBody(pillowHold(), bolster as never));
const holdSkip = (extra: Row = {}) => hold(pairedHoldBody(pillowHold(extra), null));
const assign = (id: string, body: Row, who = PERSONAL) =>
  as(who, () => call(assignRoute.POST(new Request(`${BASE}/api/results/${id}/assign`, json(body)), params(id))));
const assignPillow = (who = PERSONAL) => assign(ANCHOR, { assignedSize: "M", assignedTier: "premium", fillingTemplateId: 7 }, who);
const assignBolster = (who = PERSONAL) => assign(COMP, { assignedLength: "medium", fillingTemplateId: 8 }, who);
const requestPayment = (id: string, who = PERSONAL) =>
  as(who, () => call(requestPaymentRoute.POST(new Request(`${BASE}/api/results/${id}/request-payment`, { method: "POST" }), params(id))));
const cardRequest = (id: string) =>
  as(PERSONAL, () => call(cardRequestRoute.POST(new Request(`${BASE}/api/results/${id}/card-request`, { method: "POST" }), params(id))));
const copyCardLink = (id: string) =>
  as(PERSONAL, () => call(cardRequestRoute.GET(new Request(`${BASE}/api/results/${id}/card-request`), params(id))));
const cancelResult = (id: string) =>
  as(PERSONAL, () => call(cancelRoute.POST(new Request(`${BASE}/api/results/${id}/cancel`, json({})), params(id))));
const deleteResult = (id: string) =>
  as(PERSONAL, () =>
    call(responseRoute.DELETE(new Request(`${BASE}/api/mp-config/responses/${id}`, { method: "DELETE" }) as never, params(id))),
  );
const finishBody = (extra: Row = {}) => ({
  preferenceLines: [
    { item_id: 1, quantity: 1, category: "cover" },
    { item_id: 2, quantity: 1, category: "case" },
  ],
  addonLines: [],
  shippingMethodId: SHIP,
  shippingAddress: { recipient: "Ada", line1: "1 Road", city: "Singapore", postal_code: "123456", country: "SG" },
  ...extra,
});
const finish = (who: Record<string, unknown> | null, body: Row) =>
  as(who, () => call(finishRoute.POST(new Request(`${BASE}/api/results/${ANCHOR}/finish`, json(body)), params(ANCHOR))));

const work = () =>
  f
    .rows("admin_audit_log")
    .filter((r) => String(r.action).startsWith("result."))
    .map((r) => ({
      action: r.action,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      actor_email: r.actor_email,
      actor_profile_id: r.actor_profile_id ?? null,
    }));
const row = (action: string, entityId: string, actor = "solo@x.test", profile: string | null = SOLO) => ({
  action,
  entity_type: "mp_config_response",
  entity_id: entityId,
  actor_email: actor,
  actor_profile_id: profile,
});
const R = (id: string) => f.row("mp_config_responses", id) as Row;

const errorSpy = vi.spyOn(console, "error");

beforeEach(() => {
  resetRateLimits();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  seed();
  f.resetStripe();
  h.staff = null;
  h.user = null;
  h.cookie = undefined;
  h.emails = [];
  h.emailDown = false;
  errorSpy.mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  errorSpy.mockReset();
});

describe("Save assignment and Request payment record who did them, on every Result they changed", () => {
  it("a guest's hold records nothing; each build's Save assignment records its own Result, naming the personal login's profile", async () => {
    expect((await holdPair()).status).toBe(200);
    expect(work()).toEqual([]);

    expect((await assignPillow()).status).toBe(200);
    expect((await assignBolster()).status).toBe(200);
    expect(work()).toEqual([row("result.assign", ANCHOR), row("result.assign", COMP)]);
    const assigned = f.rows("admin_audit_log").find((r) => r.entity_id === ANCHOR)!;
    expect(assigned.actor_id).toBe("user-solo");
    expect(assigned.after).toMatchObject({ status: "held", stays_dropped: true, filling_template_id: 7, paired_build_id: ANCHOR });
    const bolsterAssigned = f.rows("admin_audit_log").find((r) => r.entity_id === COMP)!;
    expect(bolsterAssigned.after).toMatchObject({ paired_build_id: ANCHOR });
  });

  it("Request payment on a Dropped Paired build records both builds it moved; again on the assigned pair, both builds it emailed", async () => {
    expect((await holdPair()).status).toBe(200);
    await assignPillow();
    await assignBolster();
    const before = work().length;

    const asked = await requestPayment(COMP);
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["assigned", "assigned"]);
    expect(work().slice(before)).toEqual(
      expect.arrayContaining([row("result.request_payment", COMP), row("result.request_payment", ANCHOR)]),
    );
    expect(work().slice(before)).toHaveLength(2);

    const again = await requestPayment(ANCHOR);
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(work().slice(before + 2)).toEqual(
      expect.arrayContaining([row("result.request_payment", ANCHOR), row("result.request_payment", COMP)]),
    );
    expect(work().slice(before + 2)).toHaveLength(2);
  });

  it("an unpaired Result records only itself", async () => {
    expect((await holdSkip()).status).toBe(200);
    await assignPillow();
    expect((await requestPayment(ANCHOR)).status).toBe(200);
    expect(work()).toEqual([row("result.assign", ANCHOR), row("result.request_payment", ANCHOR)]);
    for (const r of f.rows("admin_audit_log")) expect(r.after).not.toHaveProperty("paired_build_id");
  });

  it("a shared login names the profile picked on the device, or nobody when no one picked", async () => {
    expect((await holdSkip()).status).toBe(200);
    expect((await assignPillow(SHARED)).status).toBe(200);
    h.cookie = KAI;
    expect((await requestPayment(ANCHOR, SHARED)).status).toBe(200);
    expect(work()).toEqual([
      row("result.assign", ANCHOR, "studio@x.test", null),
      row("result.request_payment", ANCHOR, "studio@x.test", KAI),
    ]);
  });

  it("a refused Save assignment or Request payment records nothing", async () => {
    expect((await holdSkip()).status).toBe(200);
    expect((await requestPayment(ANCHOR)).status).toBe(400);
    expect((await assign(ANCHOR, { assignedSize: "M", assignedTier: "premium", fillingTemplateId: 999 })).status).toBe(400);
    expect(work()).toEqual([]);
  });
});

describe("a failing Audit Log insert changes no response", () => {
  const flow = async () => {
    const held = await holdSkip();
    const assigned = await assignPillow();
    const asked = await requestPayment(ANCHOR);
    return {
      responses: [held.status, assigned, asked],
      result: { ...R(ANCHOR) },
      emails: h.emails.map((e) => e.subject),
    };
  };

  it("Save assignment and Request payment answer the same, and change the Result the same, when every audit insert fails", async () => {
    const recorded = await flow();
    expect(work()).toHaveLength(2);

    seed();
    f.resetStripe();
    h.emails = [];
    for (let i = 0; i < 20; i++) {
      f.db.faults.push({ table: "admin_audit_log", op: "insert", error: { code: "42501", message: "permission denied for table admin_audit_log" } });
    }
    const failing = await flow();

    expect(work()).toEqual([]);
    expect(f.db.faults.length).toBeLessThan(20);
    expect(failing.responses).toEqual(recorded.responses);
    expect(failing.result).toEqual(recorded.result);
    expect(failing.emails).toEqual(recorded.emails);
  });
});

describe("a hold from a Staff device", () => {
  it("a new Result records Measured by set for the device's profile, and a card request handed over records the card request", async () => {
    const res = await as(PERSONAL, () => holdSkip({ responseId: undefined, token: undefined, handover: true }));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const id = String(res.body.resultId);
    expect(R(id)).toMatchObject({ measured_by_type: "staff", measured_by_staff_id: SOLO, status: "held" });
    expect(work()).toEqual([row("result.measured_by_set", id), row("result.card_request", id)]);
    const set = f.rows("admin_audit_log").find((r) => r.action === "result.measured_by_set")!;
    expect(set.after).toEqual({ measured_by_type: "staff", measured_by_staff_id: SOLO });
  });

  it("an existing Draft keeps its own Measured by, so its hold records no Measured by set", async () => {
    const res = await as(PERSONAL, () => holdSkip({ handover: true }));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(work()).toEqual([row("result.card_request", ANCHOR)]);
  });

  it("re-sending the Card request records it on every build it asks a card for", async () => {
    const res = await as(PERSONAL, () => hold(pairedHoldBody(pillowHold({ handover: true }), bolster as never)));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const before = work().length;
    const resent = await cardRequest(COMP);
    expect(resent.status, JSON.stringify(resent.body)).toBe(200);
    expect(work().slice(before)).toEqual(
      expect.arrayContaining([row("result.card_request", ANCHOR), row("result.card_request", COMP)]),
    );
    expect(work().slice(before)).toHaveLength(2);
  });
});

describe("ending a Paired build records the end on both builds", () => {
  const pairAssigned = async () => {
    expect((await holdPair()).status).toBe(200);
    expect((await assignPillow()).status).toBe(200);
    expect((await assignBolster()).status).toBe(200);
    return work().length;
  };
  const ended = (from: number) => f.rows("admin_audit_log").filter((r) => String(r.action).startsWith("result.")).slice(from);

  it("cancelling the anchor writes result.cancel on the anchor and on the Mbolster it cancelled", async () => {
    const before = await pairAssigned();
    const compWas = R(COMP).status;
    const res = await cancelResult(ANCHOR);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(R(COMP).status).toBe("cancelled");
    expect(work().slice(before)).toEqual([row("result.cancel", ANCHOR), row("result.cancel", COMP)]);
    const [anchor, partner] = ended(before);
    expect(anchor!.after).toMatchObject({ status: "cancelled", pairedCancelled: COMP, paired_build_id: ANCHOR });
    expect(partner).toMatchObject({
      before: { status: compWas },
      after: { status: "cancelled", paired_with: ANCHOR, paired_build_id: ANCHOR },
    });
  });

  it("cancelling the Mbolster alone writes one row, on the Mbolster", async () => {
    const before = await pairAssigned();
    const anchorWas = R(ANCHOR).status;
    expect((await cancelResult(COMP)).status).toBe(200);
    expect(R(ANCHOR).status).toBe(anchorWas);
    expect(work().slice(before)).toEqual([row("result.cancel", COMP)]);
  });

  it("deleting the anchor writes result.delete on the anchor and result.cancel on the Mbolster it cancelled", async () => {
    const before = await pairAssigned();
    const compWas = R(COMP).status;
    const res = await deleteResult(ANCHOR);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(R(COMP).status).toBe("cancelled");
    expect(work().slice(before)).toEqual([row("result.delete", ANCHOR), row("result.cancel", COMP)]);
    expect(ended(before)[0]!.after).toEqual({ paired_build_id: ANCHOR });
    expect(ended(before)[1]).toMatchObject({
      before: { status: compWas },
      after: { status: "cancelled", paired_with: ANCHOR, because: "result.delete", paired_build_id: ANCHOR },
    });
  });

  it("deleting the Mbolster alone writes one row, on the Mbolster", async () => {
    const before = await pairAssigned();
    expect((await deleteResult(COMP)).status).toBe(200);
    expect(work().slice(before)).toEqual([row("result.delete", COMP)]);
    expect(ended(before)[0]!.after).toEqual({ paired_build_id: ANCHOR });
  });
});

const TODAY = { from: "2026-12-21", to: "2026-12-21" };
const read = async (who = { memberId: "member-solo", profileId: SOLO }) => {
  f.rows("admin_roles").push({ id: "r", key: "admin", name: "Admin" });
  f.rows("admin_users").push(
    { id: "member-solo", email: "solo@x.test", auth_user_id: "user-solo", is_active: true, role_id: "r" },
    { id: "member-studio", email: "studio@x.test", auth_user_id: "user-studio", is_active: true, role_id: "r" },
  );
  const summary = await staffWorkSummary({ range: TODAY, scope: "all" });
  const drill = await staffWorkResults({ range: TODAY, who, kind: "all", cursor: null });
  return { summary, solo: summary.logins.find((l) => l.email === "solo@x.test")!.profiles, drill };
};

describe("Staff work reads Measured from the Result's own Measured by", () => {
  it("a Staff device's hold is Measured for its profile at the Result's time, and follows Measured by when it is changed", async () => {
    const res = await as(PERSONAL, () => holdSkip({ responseId: undefined, token: undefined, handover: true }));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const id = String(res.body.resultId);
    const made = String(R(id).created_at);

    const first = await read();
    expect(first.solo).toEqual([expect.objectContaining({ profileId: SOLO, results: 1, counts: { measured: 1, built: 0, payment: 1, other: 0 } })]);
    expect(first.summary.totals).toMatchObject({ results: 1, measuredByStaff: 1, measuredByCustomer: 0 });
    expect(first.drill.rows[0]!.actions).toEqual([
      { label: "Sent a card request", at: expect.any(String) },
      { label: "Measured", at: new Date(made).toISOString() },
    ]);

    Object.assign(R(id), { measured_by_type: "staff", measured_by_staff_id: JESS });
    const changed = await read({ memberId: "member-studio", profileId: JESS });
    expect(changed.solo).toEqual([expect.objectContaining({ profileId: SOLO, results: 1, counts: { measured: 0, built: 0, payment: 1, other: 0 } })]);
    const studio = changed.summary.logins.find((l) => l.email === "studio@x.test")!.profiles;
    expect(studio.find((p) => p.profileId === JESS)).toMatchObject({ results: 1, counts: { measured: 1, built: 0, payment: 0, other: 0 } });
    expect(changed.summary.totals).toMatchObject({ results: 1, measuredByStaff: 1 });
    expect(changed.drill.rows[0]!.actions).toEqual([{ label: "Measured", at: new Date(made).toISOString() }]);
  });
});

describe("Staff work reads a Paired build as one Result after one of its builds is deleted", () => {
  const pairAssigned = async () => {
    expect((await holdPair()).status).toBe(200);
    expect((await assignPillow()).status).toBe(200);
    expect((await assignBolster()).status).toBe(200);
  };
  const pairOf = (id: string) =>
    f
      .rows("admin_audit_log")
      .filter((r) => r.entity_id === id)
      .map((r) => [r.action, (r.after as Row | null)?.paired_build_id]);

  it("deleting the unpaid Mbolster leaves one Result, built once, on one paired drill row for the anchor", async () => {
    await pairAssigned();
    expect((await deleteResult(COMP)).status).toBe(200);
    expect(R(COMP)).toBeUndefined();
    expect(pairOf(COMP)).toEqual([
      ["result.assign", ANCHOR],
      ["result.delete", ANCHOR],
    ]);

    const { summary, solo, drill } = await read();
    expect(solo).toEqual([expect.objectContaining({ profileId: SOLO, results: 1, counts: { measured: 0, built: 1, payment: 0, other: 1 } })]);
    expect(summary.totals).toMatchObject({ results: 1, built: 1, nobodyChosen: 0, measuredByStaff: 0, measuredByCustomer: 1 });
    expect(drill.total).toBe(1);
    expect(drill.rows).toEqual([expect.objectContaining({ resultId: ANCHOR, exists: true, paired: true, customerName: "Ada" })]);
  });

  it("deleting the anchor, which cancels the Mbolster and clears its link, still leaves one Result", async () => {
    await pairAssigned();
    expect((await deleteResult(ANCHOR)).status).toBe(200);
    expect(R(COMP)).toMatchObject({ status: "cancelled", paired_build_id: null });
    expect(pairOf(COMP)).toEqual([
      ["result.assign", ANCHOR],
      ["result.cancel", ANCHOR],
    ]);

    const { summary, solo, drill } = await read();
    expect(solo).toEqual([expect.objectContaining({ profileId: SOLO, results: 1, counts: { measured: 0, built: 1, payment: 0, other: 1 } })]);
    expect(summary.totals).toMatchObject({ results: 1, built: 1 });
    expect(drill.rows).toEqual([
      expect.objectContaining({ resultId: ANCHOR, exists: false, status: "Deleted", paired: true, customerEmail: "ada@x.test" }),
    ]);
  });

  it("Jess saves only the Mbolster and Kai deletes the anchor: Jess's row is the anchor, paired, from the surviving Mbolster", async () => {
    expect((await holdPair()).status).toBe(200);
    h.cookie = JESS;
    expect((await assignBolster(SHARED)).status).toBe(200);
    h.cookie = KAI;
    const deleted = await as(SHARED, () =>
      call(responseRoute.DELETE(new Request(`${BASE}/api/mp-config/responses/${ANCHOR}`, { method: "DELETE" }) as never, params(ANCHOR))),
    );
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200);
    expect(R(COMP)).toMatchObject({ status: "cancelled", paired_build_id: null });
    expect(work()).toEqual([
      row("result.assign", COMP, "studio@x.test", JESS),
      row("result.delete", ANCHOR, "studio@x.test", KAI),
      row("result.cancel", COMP, "studio@x.test", KAI),
    ]);

    const { summary, drill } = await read({ memberId: "member-studio", profileId: JESS });
    const studio = summary.logins.find((l) => l.email === "studio@x.test")!.profiles;
    expect(studio.find((p) => p.profileId === JESS)).toMatchObject({ results: 1, counts: { measured: 0, built: 1, payment: 0, other: 0 } });
    expect(drill.rows).toEqual([
      expect.objectContaining({ resultId: ANCHOR, exists: false, status: "Deleted", paired: true, customerEmail: "ada@x.test" }),
    ]);
  });
});

describe.each([
  { name: "cancelling", end: cancelResult, action: "result.cancel", op: "update" },
  { name: "deleting", end: deleteResult, action: "result.delete", op: "delete" },
])("$name the anchor credits the Mbolster only when the cascade really ended it", ({ end, action, op }) => {
  const pairAssigned = async () => {
    expect((await holdPair()).status).toBe(200);
    expect((await assignPillow()).status).toBe(200);
    expect((await assignBolster()).status).toBe(200);
    return work().length;
  };
  const anchorRow = (from: number) => f.rows("admin_audit_log").filter((r) => String(r.action).startsWith("result.")).slice(from)[0]!;

  it("a normal cascade writes exactly one row on the Mbolster", async () => {
    const before = await pairAssigned();
    expect((await end(ANCHOR)).status).toBe(200);
    expect(R(COMP).status).toBe("cancelled");
    expect(work().slice(before).filter((r) => r.entity_id === COMP)).toEqual([row("result.cancel", COMP)]);
  });

  it("when the cascade update errors, nothing is written on the Mbolster and the anchor's row names no paired cancel", async () => {
    const before = await pairAssigned();
    const compWas = R(COMP).status;
    f.db.faults.push({
      table: "mp_config_responses",
      op: "update",
      error: { code: "55P03", message: "lock timeout" },
      when: (_patch, filters) => filters.includes("status=in.(held,assigned)"),
    });
    expect((await end(ANCHOR)).status).toBe(200);
    expect(R(COMP).status).toBe(compWas);
    expect(work().slice(before)).toEqual([row(action, ANCHOR)]);
    expect((anchorRow(before).after as Row | null)?.pairedCancelled).toBeUndefined();
  });

  it("when Staff already cancelled the Mbolster while this ran, the cascade matches no row and writes nothing on it", async () => {
    const before = await pairAssigned();
    f.db.interleave.push({
      table: "mp_config_responses",
      op,
      when: (_patch, filters) => filters.includes(`id=eq.${ANCHOR}`),
      run: () => {
        R(COMP).status = "cancelled";
      },
    });
    expect((await end(ANCHOR)).status).toBe(200);
    expect(R(COMP).status).toBe("cancelled");
    expect(work().slice(before)).toEqual([row(action, ANCHOR)]);
    expect((anchorRow(before).after as Row | null)?.pairedCancelled).toBeUndefined();
  });
});

describe("renewing a Card request without an email", () => {
  const pairAwaitingCard = async () => {
    const res = await as(PERSONAL, () => hold(pairedHoldBody(pillowHold({ handover: true }), bolster as never)));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return work().length;
  };
  const renewals = (from: number) => f.rows("admin_audit_log").filter((r) => r.action === "result.card_request").slice(from);

  it("Copy link renews the request and records it on every build it asks a card for", async () => {
    const before = await pairAwaitingCard();
    vi.setSystemTime(new Date(T0.getTime() + 60_000));
    const copied = await copyCardLink(COMP);
    expect(copied.status, JSON.stringify(copied.body)).toBe(200);
    expect(R(ANCHOR).updated_at).toBe(new Date(T0.getTime() + 60_000).toISOString());
    expect(work().slice(before)).toEqual(
      expect.arrayContaining([row("result.card_request", ANCHOR), row("result.card_request", COMP)]),
    );
    expect(work().slice(before)).toHaveLength(2);
    for (const r of renewals(before)) expect(r.after).toEqual({ sent_to: null, link_copied: true, paired_build_id: ANCHOR });
  });

  it("Copy link on a Result not waiting for a card records nothing", async () => {
    expect((await copyCardLink(ANCHOR)).status).toBe(409);
    expect(work()).toEqual([]);
  });

  it("when the email fails after the request was renewed, the renewal is still recorded, naming no recipient", async () => {
    const before = await pairAwaitingCard();
    h.emailDown = true;
    const resent = await cardRequest(ANCHOR);
    expect(resent.status).toBe(502);
    expect(resent.body).toEqual({ error: "The email could not be sent. Copy the link instead." });
    expect(work().slice(before)).toEqual(
      expect.arrayContaining([row("result.card_request", ANCHOR), row("result.card_request", COMP)]),
    );
    expect(work().slice(before)).toHaveLength(2);
    for (const r of renewals(before)) expect(r.after).toEqual({ sent_to: null, resent: true, paired_build_id: ANCHOR });
  });
});

describe("finishing an Assisted customisation", () => {
  const assisted = async () => {
    Object.assign(R(ANCHOR), { source: "staff_assisted" });
    const res = await holdSkip({ deferred: true, preferenceLines: [], shippingMethodId: undefined, shippingAddress: undefined });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ source: "staff_assisted", status: "held" });
    const assigned = await assignPillow();
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
    expect(R(ANCHOR).status).toBe("assigned");
    return work().length;
  };

  it("Staff finishing it for the customer records Finish for customer", async () => {
    const before = await assisted();
    const done = await finish(PERSONAL, finishBody());
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(work().slice(before)).toEqual([row("result.finish_for_customer", ANCHOR)]);
  });

  it("the customer finishing it themselves records nothing", async () => {
    const before = await assisted();
    const done = await finish(null, finishBody({ token: TOKEN }));
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(work().slice(before)).toEqual([]);
  });
});
