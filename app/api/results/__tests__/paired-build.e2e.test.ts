import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";
import { NextResponse } from "next/server";
import type { TelegramMessage } from "@/lib/telegram/text";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  staff: null as null | Record<string, unknown>,
  emails: [] as Array<{ to: string; subject: string; text: string; html?: string }>,
  telegrams: [] as TelegramMessage[],
  pillowBase: 300,
  bolsterBase: 150,
  commissions: [] as unknown[],
  user: null as null | { id: string },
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
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: async () => {}, adminActionRecorded: async () => true }));
vi.mock("@/lib/staff/working-as", () => ({ getWorkingAs: async () => null, actingProfile: async () => null }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  getEmailTransport: () => ({
    send: async (m: { to: string; subject: string; text: string; html?: string }) => {
      h.emails.push(m);
    },
  }),
  sendOrderConfirmedEmails: vi.fn(),
  sendRefundEmail: vi.fn(),
}));
vi.mock("@/lib/email/transport", () => ({ getDefaultFromAddress: () => "shop@x.test" }));
vi.mock("@/lib/telegram/notify", () => ({
  sendTelegram: async (message: TelegramMessage) => {
    h.telegrams.push(message);
    return "sent";
  },
}));
vi.mock("@/lib/discovery-source", () => ({
  getDiscoverySourceCatalog: async () => [],
  validateDiscoverySource: () => null,
  normalizeDiscoverySourceOther: () => null,
  resolveDiscoverySourceLabel: () => null,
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
            msrp: h.pillowBase,
            priceFault: null,
            msrpByFamily: { linen: h.pillowBase },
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
            msrp: h.bolsterBase,
            priceFault: null,
            msrpByFamily: { "": h.bolsterBase },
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
  resolveTaxRuleForRegion: async () => ({
    region: "SG",
    name: "GST",
    rate: 0.09,
    mode: "exclusive",
    appliesToShipping: false,
  }),
}));
vi.mock("@/lib/commissions/ledger", () => ({
  createHeldCommissionsForOrder: async (_a: unknown, x: unknown) => {
    h.commissions.push(x);
  },
  voidCommissionsForOrder: vi.fn(),
}));
vi.mock("@/lib/milestones/ledger", () => ({ applyMilestoneProgress: vi.fn() }));
vi.mock("@/lib/email/partner", () => ({ sendReferralEarnedEmail: vi.fn() }));
vi.mock("@/lib/analytics/journey/ga-sync", () => ({ runGaSync: async () => ({ ok: true }) }));
vi.mock("@/lib/seo-metrics/ingest-gsc", () => ({ runGscIngestFromEnv: async () => ({ ok: true }) }));
vi.mock("@/lib/configurator/pre-order-restock", () => ({ runPreOrderRestockNotices: async () => ({ ok: true }) }));
vi.mock("@/lib/reviews/google-sync", () => ({ syncGoogleReviews: async () => ({ ok: true }) }));

const f = await import("./paired-build.fakes");
const { pairedHoldBody } = await import("@/lib/configurator/paired-mbolster");
const holdRoute = await import("@/app/api/results/hold/route");
const webhookRoute = await import("@/app/api/stripe/webhook/route");
const statusRoute = await import("@/app/api/results/[id]/route");
const assignRoute = await import("@/app/api/results/[id]/assign/route");
const acceptRoute = await import("@/app/api/results/[id]/accept/route");
const customerRoute = await import("@/app/api/results/[id]/customer/route");
const declineRoute = await import("@/app/api/results/[id]/decline/route");
const cancelRoute = await import("@/app/api/results/[id]/cancel/route");
const finishOrderRoute = await import("@/app/api/results/[id]/finish-order/route");
const responsesRoute = await import("@/app/api/mp-config/responses/[id]/route");
const cronRoute = await import("@/app/api/cron/results-sla/route");
const requestPaymentRoute = await import("@/app/api/results/[id]/request-payment/route");
const fillingMixRoute = await import("@/app/api/results/[id]/filling-mix/route");
const finishRoute = await import("@/app/api/results/[id]/finish/route");
const reconfigureRoute = await import("@/app/api/results/[id]/reconfigure/route");
const { reorderResult } = await import("@/lib/results/reorder");
const { rowDropReason } = await import("@/lib/results/drop-reason");
const { bucketFor, resultStage } = await import("@/lib/results/result-stage");
const { measuredByLock, resultFinished } = await import("@/lib/results/measured-by");

const ANCHOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMP = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const COMP2 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const STRANGER = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const BOLSTER_ALONE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TOKEN = "11111111-1111-4111-8111-111111111111";
const SHIP = "5a5a5a5a-5a5a-4a5a-8a5a-5a5a5a5a5a5a";

const PILLOW_QUOTE = 337;
const BOLSTER_QUOTE = 163.5;
const PAIR_QUOTE = 500.5;

const STAFF = {
  memberId: "member-1",
  userId: "user-1",
  email: "staff@x.test",
  roleId: "r",
  roleKey: "admin",
  roleName: "Admin",
  isOwner: false,
  grantsAll: true,
  permissions: new Set(["results", "results-edit", "orders", "orders-edit", "customers", "customers-edit"]),
  isBootstrap: false,
};

const T0 = new Date("2026-10-05T02:00:00.000Z");

function seed(extra: Record<string, Row[]> = {}) {
  f.resetDb({
    items: [
      { id: 1, name: "Tencel cover", subtype: null, category: "cover", price_family: null },
      { id: 2, name: "Linen case", subtype: null, category: "pillow_case", price_family: "linen" },
      { id: 3, name: "Bolster case", subtype: null, category: "bolster_case", price_family: null, size: "M" },
      { id: 10, name: "Latex chips", subtype: null, category: "filling", price_family: null },
      { id: 11, name: "Fibre", subtype: null, category: "filling", price_family: null },
      { id: 50, name: "Pillow box", subtype: null, category: "packaging", price_family: null },
      { id: 51, name: "Bolster bag", subtype: null, category: "packaging", price_family: null },
      { id: 60, name: "Eye mask", subtype: null, category: "accessory", price_family: null },
    ],
    item_prices: [
      { item_id: 1, msrp: 20, cost_price: 4 },
      { item_id: 2, msrp: 30, cost_price: 6 },
      { item_id: 3, msrp: 25, cost_price: 5 },
      { item_id: 10, msrp: null, cost_price: 1 },
      { item_id: 11, msrp: null, cost_price: 1 },
      { item_id: 50, msrp: null, cost_price: 2 },
      { item_id: 51, msrp: null, cost_price: 2 },
      { item_id: 60, msrp: 15, cost_price: 3 },
    ],
    inventory_balances: [1, 2, 3, 10, 11, 50, 51, 60].map((item_id) => ({ item_id, on_hand: 100 })),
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
    shipping_methods: [
      { id: SHIP, slug: "standard", is_active: true, base_rate: 10, free_above: null, content: {} },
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
    ...extra,
  });
}

const pendingRecord = {
  flow: "premium-mpillow",
  entryFlow: "premium-mpillow",
  finalFlow: "premium-mpillow",
  size: "M",
  flowRoute: { targetFlow: "mbolster", reason: "You already sleep with a bolster.", nodeId: "route-mbolster" },
  flowRouteDecision: "pending",
};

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
  recommendationRecord: pendingRecord,
  ...extra,
});

const bolster = (extra: Row = {}) => ({
  responseId: COMP,
  suggestedLength: "medium",
  measurements: { height_cm: 170, sleep_position: "side" as const },
  preferenceLines: [{ item_id: 3, quantity: 1, category: "case" as const }],
  addonLines: [] as Array<{ item_id: number; quantity: number }>,
  recommendationRecord: { flow: "mbolster", size: "medium" },
  ...extra,
});

const BASE = "http://localhost:3000";
const json = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const params = (id: string) => ({ params: Promise.resolve({ id }) });

type Body = { [key: string]: Body };

async function call(res: Promise<Response> | Response) {
  const r = await res;
  const body = await r.json().catch(() => null);
  return { status: r.status, body } as { status: number; body: Body };
}

async function asStaff<T>(fn: () => Promise<T>): Promise<T> {
  h.staff = STAFF;
  try {
    return await fn();
  } finally {
    h.staff = null;
  }
}

const hold = (body: Row) => call(holdRoute.POST(new Request(`${BASE}/api/results/hold`, json(body))));
const holdPair = (pillowExtra: Row = {}, bolsterExtra: Row = {}) =>
  hold(pairedHoldBody(pillowHold(pillowExtra), bolster(bolsterExtra) as never));
const holdSkip = (pillowExtra: Row = {}) => hold(pairedHoldBody(pillowHold(pillowExtra), null));

const webhook = (event: unknown) =>
  call(
    webhookRoute.POST(
      new Request(`${BASE}/api/stripe/webhook`, {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=fake" },
        body: JSON.stringify(event),
      }),
    ),
  );

const status = (id: string, extra = "") =>
  call(statusRoute.GET(new Request(`${BASE}/api/results/${id}?token=${TOKEN}${extra}`), params(id)));

const assign = (id: string, body: Row) =>
  asStaff(() => call(assignRoute.POST(new Request(`${BASE}/api/results/${id}/assign`, json(body)), params(id))));
const assignPillow = (extra: Row = {}) =>
  assign(ANCHOR, { assignedSize: "M", assignedTier: "premium", fillingTemplateId: 7, ...extra });
const assignBolster = (id = COMP, extra: Row = {}) =>
  assign(id, { assignedLength: "medium", fillingTemplateId: 8, ...extra });

const accept = (id = ANCHOR, extra: Row = {}) =>
  call(acceptRoute.POST(new Request(`${BASE}/api/results/${id}/accept`, json({ token: TOKEN, ...extra })), params(id)));
const decline = (id: string) =>
  call(declineRoute.POST(new Request(`${BASE}/api/results/${id}/decline`, json({ token: TOKEN })), params(id)));
const cancel = (id: string, body: Row = {}) =>
  asStaff(() => call(cancelRoute.POST(new Request(`${BASE}/api/results/${id}/cancel`, json(body)), params(id))));
const finishOrder = (id = ANCHOR) =>
  asStaff(() => call(finishOrderRoute.POST(new Request(`${BASE}/api/results/${id}/finish-order`, json({})), params(id))));
const deleteResult = (id: string) =>
  asStaff(() =>
    call(
      responsesRoute.DELETE(
        new Request(`${BASE}/api/mp-config/responses/${id}`, { method: "DELETE" }) as never,
        params(id),
      ),
    ),
  );
const cron = () => call(cronRoute.GET(new Request(`${BASE}/api/cron/results-sla`)));

const plain = (s: string) => s.replace(/\s+/g, " ");
const R = (id: string) => f.row("mp_config_responses", id) as Row;
const sessionsCreated = () => f.stripe.calls.sessionsCreate;
const lastSessionId = () => [...f.stripe.sessions.keys()].at(-1)!;
const intentOf = (id: string) => f.stripe.intents.get(String(R(id).payment_intent_id))!;
const orders = () => f.rows("orders");
const goodsLines = (orderId: unknown) =>
  f.rows("order_items").filter((i) => i.order_id === orderId && i.kind !== "service");

async function heldAndPaid(opts: { skip?: boolean } = {}) {
  const res = opts.skip ? await holdSkip() : await holdPair();
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const session = f.completeCheckout(lastSessionId());
  const wh = await webhook(f.sessionEvent(session));
  expect(wh.status).toBe(200);
  return { res, session };
}

async function fakeTopupFor(resultId: string, amount: number) {
  const s = await f.fakeStripeClient.checkout.sessions.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency: "sgd", unit_amount: Math.round(amount * 100), product_data: { name: "top-up" } } }],
    metadata: { result_id: resultId, purpose: "result_topup" },
    success_url: "x",
    cancel_url: "y",
  });
  return f.completeCheckout(s.id).id;
}

async function pairAssigned() {
  await heldAndPaid();
  const a = await assignPillow();
  expect(a.status, JSON.stringify(a.body)).toBe(200);
  const b = await assignBolster();
  expect(b.status, JSON.stringify(b.body)).toBe(200);
}

const errorSpy = vi.spyOn(console, "error");

beforeEach(() => {
  resetRateLimits();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  seed();
  f.resetStripe();
  h.staff = null;
  h.user = null;
  h.emails = [];
  h.telegrams = [];
  h.commissions = [];
  h.pillowBase = 300;
  h.bolsterBase = 150;
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_fake";
  delete process.env.CRON_SECRET;
  errorSpy.mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  errorSpy.mockReset();
});

describe("Paired build — happy path, end to end", () => {
  it("hold → webhook → assign both → status shows partner → accept: one capture, one Order, two goods lines", async () => {
    const res = await holdPair();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ resultId: ANCHOR, pairedResultId: COMP, authorizedAmount: PAIR_QUOTE });

    expect(sessionsCreated()).toHaveLength(1);
    const s = f.stripe.sessions.get(lastSessionId())!;
    expect(s.amount_total).toBe(50050);
    expect(s.capture_method).toBe("manual");
    expect(s.line_items).toEqual([
      { name: "Mpillow M premium hold", amount: 33700 },
      { name: "Mbolster medium hold", amount: 16350 },
    ]);
    expect(s.metadata).toMatchObject({ result_id: ANCHOR, paired_result_id: COMP });

    expect(R(ANCHOR)).toMatchObject({
      status: "held",
      paired_build_id: ANCHOR,
      authorized_amount: PILLOW_QUOTE,
      product_type: "pillow",
      is_final: true,
    });
    expect(R(COMP)).toMatchObject({
      status: "held",
      paired_build_id: ANCHOR,
      authorized_amount: BOLSTER_QUOTE,
      product_type: "bolster",
      suggested_length: "medium",
      access_token: TOKEN,
      customer_email: "ada@x.test",
      shipping_method: "standard",
      payment_intent_id: null,
    });
    expect((R(ANCHOR).recommendation_record as Row).flowRouteDecision).toBe("accepted");

    const session = f.completeCheckout(lastSessionId());
    const wh = await webhook(f.sessionEvent(session));
    expect(wh.status).toBe(200);
    expect(R(ANCHOR).payment_intent_id).toBe(session.payment_intent);
    expect(R(COMP).payment_intent_id).toBe(session.payment_intent);

    const a = await assignPillow();
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ status: "assigned", final_amount: PILLOW_QUOTE });
    expect(h.emails.filter((e) => /ready/i.test(e.subject))).toHaveLength(0);

    const b = await assignBolster();
    expect(b.status, JSON.stringify(b.body)).toBe(200);
    expect(R(COMP)).toMatchObject({ status: "assigned", final_amount: BOLSTER_QUOTE });
    const ready = h.emails.filter((e) => /ready/i.test(e.subject));
    expect(ready).toHaveLength(1);
    expect(plain(ready[0].text)).toContain(`/results/${ANCHOR}?token=${TOKEN}`);
    expect(plain(ready[0].text)).toContain("Total for both: SGD 500.50");
    expect(plain(ready[0].text)).toContain("Authorized hold: SGD 500.50");

    const st = await status(ANCHOR);
    expect(st.status).toBe(200);
    expect(st.body.result.paired).toMatchObject({ role: "anchor", partner: { id: COMP, status: "assigned" } });
    expect(st.body.result.paired.partner.build.pricing).toMatchObject({ shipping: 0, total: BOLSTER_QUOTE });
    expect(st.body.result.build.pricing).toMatchObject({ shipping: 10, total: PILLOW_QUOTE });
    expect(st.body.result.paired.partner.shipping_address).toBeUndefined();
    const stc = await status(COMP);
    expect(stc.body.result.paired).toMatchObject({ role: "companion", partner: { id: ANCHOR } });

    const pi = String(R(ANCHOR).payment_intent_id);
    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(acc.body).toMatchObject({ ok: true, status: "captured", finalAmount: PAIR_QUOTE, capturedHold: PAIR_QUOTE });

    expect(f.stripe.calls.capture).toEqual([{ id: pi, amount: 50050 }]);
    expect(f.stripe.intents.get(pi)).toMatchObject({ status: "succeeded", amount_received: 50050, released: 0 });
    expect(f.stripe.calls.cancel).toEqual([]);

    expect(orders()).toHaveLength(1);
    const order = orders()[0];
    expect(order).toMatchObject({
      total: PAIR_QUOTE,
      shipping_amount: 10,
      tax_amount: 40.5,
      subtotal: 450,
      payment_reference: pi,
      amount_captured: PAIR_QUOTE,
      status: "confirmed",
    });
    const lines = goodsLines(order.id);
    expect(lines.map((l) => l.sku).sort()).toEqual(["RESULT-BOLSTER-medium", "RESULT-M-premium"]);
    expect(lines.reduce((t, l) => t + Number(l.total_price), 0)).toBe(450);

    expect(R(ANCHOR)).toMatchObject({ status: "captured", order_id: order.id, final_amount: PILLOW_QUOTE });
    expect(R(COMP)).toMatchObject({ status: "captured", order_id: order.id, final_amount: BOLSTER_QUOTE });

    expect(f.rows("order_payments")).toEqual([
      expect.objectContaining({ order_id: order.id, type: "charge", amount: PAIR_QUOTE, stripe_object_id: pi }),
    ]);
    const deducted = f.rows("inventory_transactions");
    expect(new Set(deducted.map((t) => (t.metadata as Row).result_id))).toEqual(new Set([ANCHOR, COMP]));

    const again = await accept(COMP);
    expect(again.body).toMatchObject({ ok: true, status: "captured", orderId: order.id });
    expect(f.stripe.calls.capture).toHaveLength(1);
    expect(orders()).toHaveLength(1);
  });

  it("refund and dispute webhooks find exactly one Order for the pair's intent", async () => {
    await pairAssigned();
    expect((await accept()).status).toBe(200);
    const pi = String(R(ANCHOR).payment_intent_id);
    const matches = f.rows("orders").filter((o) => o.payment_reference === pi);
    expect(matches).toHaveLength(1);

    const refunded = await webhook({
      id: "evt_refund",
      type: "charge.refunded",
      data: {
        object: {
          id: "ch_1",
          payment_intent: pi,
          amount_refunded: 1000,
          refunds: { data: [{ id: "re_1", amount: 1000, status: "succeeded", currency: "sgd", metadata: {} }] },
        },
      },
    });
    expect(refunded.status).toBe(200);
    expect(f.rows("order_payments").filter((p) => p.type === "refund")).toHaveLength(1);
  });
});

describe("Paired build — accept", () => {
  it("refuses with 409 pair_pending while the bolster is still held; nothing moves; then works once assigned", async () => {
    await heldAndPaid();
    await assignPillow();
    const before = structuredClone(f.db.tables);

    const res = await accept();
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("pair_pending");
    expect(f.stripe.calls.capture).toEqual([]);
    expect(f.db.tables.mp_config_responses).toEqual(before.mp_config_responses);
    expect(orders()).toHaveLength(0);

    expect((await accept(COMP)).status).toBe(409);

    await assignBolster();
    const ok = await accept();
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(f.stripe.calls.capture).toHaveLength(1);
    expect(goodsLines(orders()[0].id)).toHaveLength(2);
  });

  it("accept called with the companion's id resolves to the anchor", async () => {
    await pairAssigned();
    const res = await accept(COMP);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(f.stripe.calls.capture).toEqual([{ id: String(R(ANCHOR).payment_intent_id), amount: 50050 }]);
    expect(R(ANCHOR).status).toBe("captured");
    expect(R(COMP).status).toBe("captured");
  });

  it("two concurrent accepts (anchor id and companion id) make one Order and one capture", async () => {
    await pairAssigned();
    const results = await Promise.all([accept(ANCHOR), accept(COMP), accept(ANCHOR)]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(f.stripe.calls.capture).toHaveLength(1);
    expect(orders()).toHaveLength(1);
    expect(f.rows("order_payments")).toHaveLength(1);
    expect(f.rows("inventory_transactions").length).toBeGreaterThan(0);
    const perResult = new Set(f.rows("inventory_transactions").map((t) => `${(t.metadata as Row).result_id}:${t.item_id}`));
    expect(perResult.size).toBe(f.rows("inventory_transactions").length);
  });

  it("STOCK: a failed stock write after capture is retried, and the builds are deducted once", async () => {
    await pairAssigned();
    f.db.faults.push({ table: "inventory_transactions", op: "insert", error: { code: "XX000", message: "connection reset" } });
    const res = await accept();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const order = orders()[0];
    expect(order.inventory_deducted_at).toBeTruthy();
    expect(order.needs_attention).toBeFalsy();
    const deducted = f.rows("inventory_transactions");
    expect(new Set(deducted.map((t) => (t.metadata as Row).result_id))).toEqual(new Set([ANCHOR, COMP]));
    expect(deducted.every((t) => (t.metadata as Row).order_id === order.id && (t.metadata as Row).role)).toBe(true);
  });

  it("STOCK: when every stock write fails the Order is flagged, unclaimed, and Staff's Deduct stock takes it once", async () => {
    await pairAssigned();
    for (let i = 0; i < 3; i++) {
      f.db.faults.push({ table: "inventory_transactions", op: "insert", error: { code: "XX000", message: "connection reset" } });
    }
    expect((await accept()).status).toBe(200);
    const order = orders()[0];
    expect(order.needs_attention).toBe(true);
    expect(order.inventory_deducted_at ?? null).toBeNull();
    expect(f.rows("inventory_transactions")).toEqual([]);
    expect(f.rows("order_timeline").some((e) => e.order_id === order.id && e.event_type === "stock_not_deducted")).toBe(true);

    const { deductOrderStock } = await import("@/lib/ecommerce/order-stock");
    const admin = f.fakeAdmin as unknown as Parameters<typeof deductOrderStock>[0];
    expect(await deductOrderStock(admin, String(order.id))).toBe("deducted");
    expect(await deductOrderStock(admin, String(order.id))).toBe("already_deducted");
    const deducted = f.rows("inventory_transactions");
    expect(new Set(deducted.map((t) => (t.metadata as Row).result_id))).toEqual(new Set([ANCHOR, COMP]));
    expect(new Set(deducted.map((t) => `${(t.metadata as Row).result_id}:${t.item_id}`)).size).toBe(deducted.length);
  });

  it("'Remove Mbolster' (decline the companion) keeps the hold; accept captures only the pillow's final", async () => {
    await pairAssigned();
    const pi = String(R(ANCHOR).payment_intent_id);
    const rm = await decline(COMP);
    expect(rm.status, JSON.stringify(rm.body)).toBe(200);
    expect(rm.body.holdReleased).toBe(false);
    expect(f.stripe.calls.cancel).toEqual([]);
    expect(R(COMP).status).toBe("declined");
    expect(R(ANCHOR).status).toBe("assigned");
    expect(f.stripe.intents.get(pi)!.status).toBe("requires_capture");

    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(f.stripe.calls.capture).toEqual([{ id: pi, amount: 33700 }]);
    expect(f.stripe.intents.get(pi)).toMatchObject({ amount_received: 33700, released: 16350 });
    const order = orders()[0];
    expect(order).toMatchObject({ total: PILLOW_QUOTE, amount_captured: PILLOW_QUOTE, shipping_amount: 10 });
    expect(goodsLines(order.id)).toHaveLength(1);
    expect(R(COMP)).toMatchObject({ status: "declined", order_id: null });
  });

  it("top-up when the pair's finals exceed the authorized sum, then the return-from-top-up accept", async () => {
    await heldAndPaid();
    h.pillowBase = 350;
    await assignPillow();
    await assignBolster();
    const pillowFinal = 350 + 10 + 31.5;
    expect(R(ANCHOR).final_amount).toBe(pillowFinal);
    const pairFinal = pillowFinal + BOLSTER_QUOTE;
    const pi = String(R(ANCHOR).payment_intent_id);

    const first = await accept();
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({ needsTopUp: true, topUpAmount: 54.5, authorizedAmount: PAIR_QUOTE, finalAmount: pairFinal });
    expect(f.stripe.calls.capture).toEqual([]);
    expect(R(ANCHOR).status).toBe("assigned");

    const topup = f.completeCheckout(String(first.body.sessionId));
    expect(topup.metadata).toMatchObject({ result_id: ANCHOR, purpose: "result_topup" });
    await webhook(f.sessionEvent(topup));
    expect(R(ANCHOR).topup_payment_intent_id).toBe(topup.payment_intent);

    const back = await accept(ANCHOR, { topupSessionId: topup.id });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(f.stripe.calls.capture).toEqual([{ id: pi, amount: 50050 }]);
    const order = orders()[0];
    expect(order).toMatchObject({ total: pairFinal, amount_captured: pairFinal, payment_reference: pi });
    expect(f.rows("order_payments").map((p) => [p.stripe_object_id, p.amount])).toEqual([
      [pi, PAIR_QUOTE],
      [topup.payment_intent, 54.5],
    ]);
  });

  it("MONEY: once a Balance payment is paid for the pair, 'Remove Mbolster' is refused and accept settles every cent", async () => {
    await heldAndPaid();
    h.pillowBase = 350;
    await assignPillow();
    await assignBolster();
    const first = await accept();
    expect(first.body.needsTopUp).toBe(true);
    const topup = f.completeCheckout(String(first.body.sessionId));
    await webhook(f.sessionEvent(topup));
    expect(f.stripe.intents.get(String(topup.payment_intent))!.amount_received).toBe(5450);

    const rm = await decline(COMP);
    expect(rm.status).toBe(409);
    expect(rm.body).toMatchObject({ code: "pair_paid" });
    expect(R(COMP).status).toBe("assigned");
    const acc = await accept();
    expect(acc.status).toBe(200);

    const order = orders()[0];
    const paid = f.stripe.calls.capture.reduce((t, c) => t + c.amount, 0) + 5450;
    const ledgered = f.rows("order_payments").reduce((t, p) => t + Math.round(Number(p.amount) * 100), 0);
    expect(ledgered, "money charged to the card but absent from the Order's ledger").toBe(paid);
    expect(Math.round(Number(order.amount_captured) * 100)).toBe(paid);
  });
});

describe("Paired build — endings", () => {
  it("decline the anchor → companion declined too, the intent cancelled exactly once", async () => {
    await pairAssigned();
    const pi = String(R(ANCHOR).payment_intent_id);
    const res = await decline(ANCHOR);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.holdReleased).toBe(true);
    expect(f.stripe.calls.cancel).toEqual([pi]);
    expect(R(ANCHOR).status).toBe("declined");
    expect(R(COMP).status).toBe("declined");
    const notice = h.telegrams.at(-1) as { text: string };
    expect(notice.text).toContain(`Its paired Mbolster was declined with it.\n🔗 Open Mbolster Result: ${BASE}/settings/results/${COMP}`);
    expect(notice.text.split("\n").at(-1)).toBe(`🔗 Open Result: ${BASE}/settings/results/${ANCHOR}`);
    const mail = h.emails.at(-1)!;
    expect(plain(mail.text)).toContain("500.50");
    expect((await decline(COMP)).status).toBe(400);
    expect((await accept(COMP)).status).toBe(400);
    expect(f.stripe.calls.capture).toEqual([]);
  });

  it("decline the anchor while the companion is still held → both end, one release", async () => {
    await heldAndPaid();
    await assignPillow();
    const res = await decline(ANCHOR);
    expect(res.status).toBe(200);
    expect(R(COMP).status).toBe("declined");
    expect(f.stripe.calls.cancel).toHaveLength(1);
  });

  it("Staff cancel of the companion keeps the hold for the anchor; accept then captures the pillow only", async () => {
    await heldAndPaid();
    await assignPillow();
    const res = await cancel(COMP);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ holdReleased: false, pairedCancelled: null });
    expect(f.stripe.calls.cancel).toEqual([]);
    expect(R(ANCHOR).status).toBe("assigned");
    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(f.stripe.calls.capture).toEqual([{ id: String(R(ANCHOR).payment_intent_id), amount: 33700 }]);
  });

  it("Staff cancel of the anchor cancels the companion and releases once", async () => {
    await pairAssigned();
    const res = await cancel(ANCHOR);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ holdReleased: true, pairedCancelled: COMP });
    expect(R(COMP).status).toBe("cancelled");
    expect(f.stripe.calls.cancel).toHaveLength(1);
  });

  it("force-cancel of the anchor when the authorization already lapsed still ends the pair", async () => {
    await pairAssigned();
    f.lapseIntent(String(R(ANCHOR).payment_intent_id));
    const refused = await cancel(ANCHOR);
    expect(refused.status).toBe(502);
    expect(refused.body.canForce).toBe(true);
    expect(R(ANCHOR).status).toBe("assigned");
    expect(R(COMP).status).toBe("assigned");

    const forced = await cancel(ANCHOR, { force: true });
    expect(forced.status).toBe(200);
    expect(forced.body).toMatchObject({ holdReleased: false, pairedCancelled: COMP });
    expect(R(ANCHOR).status).toBe("cancelled");
    expect(R(COMP).status).toBe("cancelled");
  });

  it("deleting the anchor releases once and ends the companion (no live companion left with a dead hold)", async () => {
    await pairAssigned();
    const res = await deleteResult(ANCHOR);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(R(ANCHOR)).toBeUndefined();
    expect(f.stripe.calls.cancel).toHaveLength(1);
    expect(R(COMP).status).toBe("cancelled");
  });

  it("deleting the companion keeps the hold for the anchor", async () => {
    await pairAssigned();
    const res = await deleteResult(COMP);
    expect(res.status).toBe(200);
    expect(f.stripe.calls.cancel).toEqual([]);
    expect(R(ANCHOR).status).toBe("assigned");
    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(f.stripe.calls.capture).toEqual([{ id: String(R(ANCHOR).payment_intent_id), amount: 33700 }]);
    expect(orders()[0].amount_captured).toBe(PILLOW_QUOTE);
  });
});

describe("Paired build — attach", () => {
  it("a session whose amount is not the pair's sum is refused, nothing attached, the intent released", async () => {
    await holdPair();
    const s = f.stripe.sessions.get(lastSessionId())!;
    s.amount_total = 33700;
    const paid = f.completeCheckout(s.id);
    const res = await webhook(f.sessionEvent(paid));
    expect(res.status).toBe(200);
    expect(R(ANCHOR).payment_intent_id).toBeNull();
    expect(R(COMP).payment_intent_id).toBeNull();
    expect(f.stripe.calls.cancel).toEqual([paid.payment_intent]);
    expect(f.rows("stripe_webhook_failures")).toHaveLength(1);
  });

  it("status-page sync before the webhook attaches both; the late webhook is a no-op", async () => {
    await holdPair();
    const paid = f.completeCheckout(lastSessionId());
    const st = await status(ANCHOR, `&session_id=${paid.id}`);
    expect(st.status).toBe(200);
    expect(R(ANCHOR).payment_intent_id).toBe(paid.payment_intent);
    expect(R(COMP).payment_intent_id).toBe(paid.payment_intent);
    const wh = await webhook(f.sessionEvent(paid));
    expect(wh.status).toBe(200);
    expect(f.stripe.calls.cancel).toEqual([]);
    expect(f.rows("stripe_webhook_failures")).toHaveLength(0);
  });

  it("webhook before the status-page sync: the sync is a no-op", async () => {
    await holdPair();
    const paid = f.completeCheckout(lastSessionId());
    await webhook(f.sessionEvent(paid));
    const st = await status(ANCHOR, `&session_id=${paid.id}`);
    expect(st.status).toBe(200);
    expect(R(COMP).payment_intent_id).toBe(paid.payment_intent);
    expect(f.stripe.calls.cancel).toEqual([]);
  });

  it("the companion's status page with the session id does not attach anything on its own", async () => {
    await holdPair();
    const paid = f.completeCheckout(lastSessionId());
    await status(COMP, `&session_id=${paid.id}`);
    expect(R(COMP).payment_intent_id).toBeNull();
    expect(R(ANCHOR).payment_intent_id).toBeNull();
  });
});

describe("Paired build — re-submits", () => {
  it("re-submit after a cancelled Checkout reuses the companion id; the old session is refused if paid later", async () => {
    await holdPair();
    const oldSession = lastSessionId();
    const res = await holdPair({}, { addonLines: [{ item_id: 60, quantity: 1 }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(f.rows("mp_config_responses").filter((r) => r.paired_build_id === ANCHOR)).toHaveLength(2);
    expect(R(COMP).addon_lines).toEqual([{ item_id: 60, quantity: 1 }]);
    const newSession = lastSessionId();
    expect(newSession).not.toBe(oldSession);

    const stale = f.completeCheckout(oldSession);
    await webhook(f.sessionEvent(stale));
    expect(R(ANCHOR).payment_intent_id).toBeNull();
    expect(f.stripe.calls.cancel).toEqual([stale.payment_intent]);

    const fresh = f.completeCheckout(newSession);
    await webhook(f.sessionEvent(fresh));
    expect(R(ANCHOR).payment_intent_id).toBe(fresh.payment_intent);
    expect(R(COMP).payment_intent_id).toBe(fresh.payment_intent);
  });

  it("an honest retry of the same build replays the same Checkout session", async () => {
    await holdPair();
    await holdPair();
    expect(f.stripe.sessions.size).toBe(1);
  });

  it("re-submit with Skip deletes the old unpaid companion and unpairs the anchor", async () => {
    await holdPair();
    const res = await holdSkip();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(R(COMP)).toBeUndefined();
    expect(R(ANCHOR)).toMatchObject({ paired_build_id: null, authorized_amount: PILLOW_QUOTE });
    expect((R(ANCHOR).recommendation_record as Row).flowRouteDecision).toBe("declined");
    expect(f.stripe.sessions.get(lastSessionId())!.amount_total).toBe(33700);
  });

  it("a companion id belonging to an unrelated Result → 409 and nothing is written or charged", async () => {
    f.rows("mp_config_responses").push({
      id: STRANGER,
      status: "held",
      product_type: "bolster",
      paired_build_id: null,
      payment_intent_id: null,
      access_token: "99999999-9999-4999-8999-999999999999",
    });
    const before = structuredClone(f.rows("mp_config_responses"));
    const res = await holdPair({}, { responseId: STRANGER });
    expect(res.status).toBe(409);
    expect(sessionsCreated()).toHaveLength(0);
    expect(f.rows("mp_config_responses")).toEqual(before);
  });

  it("a companion id that is a stranger's still-unsubmitted Draft → 409", async () => {
    f.rows("mp_config_responses").push({
      id: STRANGER,
      status: null,
      product_type: "pillow",
      paired_build_id: null,
      payment_intent_id: null,
      access_token: "99999999-9999-4999-8999-999999999999",
    });
    const res = await holdPair({}, { responseId: STRANGER });
    expect(res.status).toBe(409);
    expect(R(STRANGER)).toMatchObject({ status: null, product_type: "pillow" });
  });

  it("a paid pair cannot be re-submitted (anchor gate), and its companion cannot be hijacked by another anchor", async () => {
    await heldAndPaid();
    expect((await holdPair()).status).toBe(409);
    f.rows("mp_config_responses").push({
      ...structuredClone(f.row("mp_config_responses", ANCHOR) as Row),
      id: STRANGER,
      status: null,
      payment_intent_id: null,
      paired_build_id: null,
    });
    const res = await hold(pairedHoldBody(pillowHold({ responseId: STRANGER }), bolster() as never));
    expect(res.status).toBe(409);
    expect(R(COMP).paired_build_id).toBe(ANCHOR);
  });

  it("MONEY: a re-submitted ended anchor with a NEW companion id unlinks the old one; accept still waits for the live one", async () => {
    await pairAssigned();
    await decline(ANCHOR);
    expect(R(COMP).status).toBe("declined");
    const res = await holdPair({}, { responseId: COMP2 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const companions = f.rows("mp_config_responses").filter((r) => r.paired_build_id === ANCHOR && r.id !== ANCHOR);
    expect(companions.map((c) => [c.id, c.status])).toEqual([[COMP2, "held"]]);
    expect(R(COMP)).toMatchObject({ status: "declined", paired_build_id: null });
    const session = f.completeCheckout(lastSessionId());
    await webhook(f.sessionEvent(session));
    expect(R(COMP2).payment_intent_id).toBe(session.payment_intent);
    await assignPillow();
    const acc = await accept();
    expect(acc.status, `accept went through with a held companion: ${JSON.stringify(acc.body)}`).toBe(409);
  });
});

describe("Paired build — SLA cron", () => {
  const DAY = 24 * 60 * 60 * 1000;

  it("both rows assigned at 7+ days → one release, both expired, no errors", async () => {
    await pairAssigned();
    vi.setSystemTime(new Date(T0.getTime() + 7 * DAY + 60_000));
    const res = await cron();
    expect(res.status).toBe(200);
    expect(res.body.errors).toEqual([]);
    expect(R(ANCHOR).status).toBe("expired");
    expect(R(COMP).status).toBe("expired");
    expect(f.stripe.calls.cancel).toHaveLength(1);
  });

  it("same, with the companion row scanned first: still one release and both expired", async () => {
    await pairAssigned();
    const t = f.db.tables.mp_config_responses;
    f.db.tables.mp_config_responses = [...t.filter((r) => r.id === COMP), ...t.filter((r) => r.id !== COMP)];
    vi.setSystemTime(new Date(T0.getTime() + 7 * DAY + 60_000));
    const res = await cron();
    expect(res.body.errors).toEqual([]);
    expect(R(ANCHOR).status).toBe("expired");
    expect(R(COMP).status).toBe("expired");
    expect(f.stripe.calls.cancel).toHaveLength(1);
  });

  it("mixed: anchor assigned, companion held past its SLA — companion expires alone, the hold stays", async () => {
    await heldAndPaid();
    await assignPillow();
    vi.setSystemTime(new Date(T0.getTime() + 5 * DAY + 60_000));
    const res = await cron();
    expect(res.body.errors).toEqual([]);
    expect(R(COMP).status).toBe("expired");
    expect(R(ANCHOR).status).toBe("assigned");
    expect(f.stripe.calls.cancel).toEqual([]);
    expect(intentOf(ANCHOR).status).toBe("requires_capture");
  });

  it("COPY: the companion's own expiry email must not tell the customer their hold was released while the Mpillow still holds it", async () => {
    await heldAndPaid();
    await assignPillow();
    vi.setSystemTime(new Date(T0.getTime() + 5 * DAY + 60_000));
    h.emails = [];
    await cron();
    expect(f.stripe.calls.cancel).toEqual([]);
    const toCustomer = h.emails.filter((e) => e.to === "ada@x.test");
    for (const e of toCustomer) {
      expect(e.text, `email "${e.subject}" claims a release that did not happen`).not.toMatch(/hold has been released/i);
    }
  });

  it("mixed at 7+ days: anchor assigned, companion held → one release, both expired, no errors", async () => {
    await heldAndPaid();
    await assignPillow();
    vi.setSystemTime(new Date(T0.getTime() + 7 * DAY + 60_000));
    const res = await cron();
    expect(res.body.errors).toEqual([]);
    expect(R(ANCHOR).status).toBe("expired");
    expect(R(COMP).status).toBe("expired");
    expect(f.stripe.calls.cancel).toHaveLength(1);
  });

  it("payment reminders go to the anchor only and quote both builds", async () => {
    await pairAssigned();
    vi.setSystemTime(new Date(T0.getTime() + 3 * DAY + 60_000));
    h.emails = [];
    const res = await cron();
    expect(res.body.errors).toEqual([]);
    expect(res.body.paymentReminded).toBe(1);
    const reminders = h.emails.filter((e) => e.to === "ada@x.test");
    expect(reminders).toHaveLength(1);
    expect(plain(reminders[0].text)).toContain(`/results/${ANCHOR}`);
    expect(plain(reminders[0].text)).toContain("500.50");
    expect(R(ANCHOR).payment_reminder_count).toBe(1);
    expect(R(COMP).payment_reminder_count).toBe(0);
  });

  it("COPY: no payment reminder invites an Accept that would be refused (companion still held)", async () => {
    await heldAndPaid();
    await assignPillow();
    vi.setSystemTime(new Date(T0.getTime() + 3 * DAY + 60_000));
    h.emails = [];
    await cron();
    expect((await accept()).status).toBe(409);
    expect(h.emails.filter((e) => e.to === "ada@x.test")).toHaveLength(0);
  });
});

describe("Paired build — the assigned email", () => {
  it("waits for the second build, and is sent once both are assigned (bolster assigned first)", async () => {
    await heldAndPaid();
    await assignBolster();
    expect(h.emails.filter((e) => /ready/i.test(e.subject))).toHaveLength(0);
    await assignPillow();
    const ready = h.emails.filter((e) => /ready/i.test(e.subject));
    expect(ready).toHaveLength(1);
    expect(plain(ready[0].text)).toContain(`/results/${ANCHOR}?token=`);
    expect(plain(ready[0].text)).toContain("500.50");
  });

  it("COPY: when the held companion ends instead (Staff cancel), the Mpillow's assigned email is still sent", async () => {
    await heldAndPaid();
    await assignPillow();
    await cancel(COMP);
    const ready = h.emails.filter((e) => /ready/i.test(e.subject));
    expect(ready, "the customer is never told their Mpillow is ready to accept").toHaveLength(1);
  });
});

describe("Paired build — holds switched off", () => {
  it("no Checkout; the pair settles by one Balance payment at accept", async () => {
    f.rows("site_settings").push({ key: "results_auth_hold_enabled", value: "false" });
    const res = await holdPair();
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.checkoutUrl).toBeNull();
    expect(sessionsCreated()).toHaveLength(0);
    expect(R(ANCHOR)).toMatchObject({ authorized_amount: null, payment_intent_id: null, paired_build_id: ANCHOR });
    expect(R(COMP)).toMatchObject({ authorized_amount: null, payment_intent_id: null });

    await assignPillow();
    await assignBolster();
    const ready = h.emails.filter((e) => /ready/i.test(e.subject));
    expect(ready).toHaveLength(1);
    expect(ready[0].subject).toMatch(/payment due/i);

    const first = await accept();
    expect(first.body).toMatchObject({ needsTopUp: true, topUpAmount: PAIR_QUOTE });
    const topup = f.completeCheckout(String(first.body.sessionId));
    await webhook(f.sessionEvent(topup));
    const done = await accept(ANCHOR, { topupSessionId: topup.id });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(f.stripe.calls.capture).toEqual([]);
    const order = orders()[0];
    expect(order).toMatchObject({ total: PAIR_QUOTE, amount_captured: PAIR_QUOTE, payment_reference: topup.payment_intent, shipping_amount: 10 });
    expect(goodsLines(order.id)).toHaveLength(2);
    expect(R(COMP)).toMatchObject({ status: "captured", order_id: order.id });
  });
});

describe("Regression — unpaired Results behave as before", () => {
  it("an unpaired Mpillow (Skip): hold → webhook → assign → accept; decline releases", async () => {
    await heldAndPaid({ skip: true });
    expect(f.rows("mp_config_responses")).toHaveLength(1);
    expect(R(ANCHOR)).toMatchObject({ paired_build_id: null, authorized_amount: PILLOW_QUOTE });
    expect(f.stripe.sessions.get(lastSessionId())!.line_items).toEqual([{ name: "Mpillow M premium hold", amount: 33700 }]);
    await assignPillow();
    expect(h.emails.filter((e) => /ready/i.test(e.subject))).toHaveLength(1);
    const st = await status(ANCHOR);
    expect(st.body.result.paired).toBeNull();
    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(f.stripe.calls.capture).toEqual([{ id: String(R(ANCHOR).payment_intent_id), amount: 33700 }]);
    expect(orders()[0]).toMatchObject({ total: PILLOW_QUOTE, shipping_amount: 10 });
  });

  it("an unpaired Mpillow decline releases its hold", async () => {
    await heldAndPaid({ skip: true });
    await assignPillow();
    const res = await decline(ANCHOR);
    expect(res.body.holdReleased).toBe(true);
    expect(f.stripe.calls.cancel).toHaveLength(1);
  });

  it("an unpaired Mbolster (standalone page): charges its own shipping, accepts alone", async () => {
    const res = await hold({
      responseId: BOLSTER_ALONE,
      email: "bo@x.test",
      phone: "91234567",
      discoverySource: "instagram",
      productType: "bolster",
      suggestedLength: "medium",
      measurements: { height_cm: 170 },
      preferenceLines: [{ item_id: 3, quantity: 1, category: "case" }],
      shippingMethodId: SHIP,
      shippingAddress: { recipient: "Bo", line1: "2 Road", city: "Singapore", postal_code: "123457", country: "SG" },
      recommendationRecord: { flow: "mbolster", size: "medium" },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(R(BOLSTER_ALONE)).toMatchObject({ paired_build_id: null, authorized_amount: 150 + 10 + 13.5 });
    const s = f.completeCheckout(lastSessionId());
    await webhook(f.sessionEvent(s));
    const a = await asStaff(() =>
      call(assignRoute.POST(new Request(`${BASE}/api/results/${BOLSTER_ALONE}/assign`, json({ assignedLength: "medium", fillingTemplateId: 8 })), params(BOLSTER_ALONE))),
    );
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(R(BOLSTER_ALONE).final_amount).toBe(173.5);
    const acc = await call(
      acceptRoute.POST(
        new Request(`${BASE}/api/results/${BOLSTER_ALONE}/accept`, json({ token: R(BOLSTER_ALONE).access_token })),
        params(BOLSTER_ALONE),
      ),
    );
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(orders()[0]).toMatchObject({ total: 173.5, shipping_amount: 10 });
    expect(f.stripe.calls.capture).toEqual([{ id: s.payment_intent, amount: 17350 }]);
  });

  it("an unpaired Mpillow's SLA expiry releases its own hold", async () => {
    await heldAndPaid({ skip: true });
    await assignPillow();
    vi.setSystemTime(new Date(T0.getTime() + 7 * 24 * 60 * 60 * 1000 + 60_000));
    const res = await cron();
    expect(res.body.errors).toEqual([]);
    expect(R(ANCHOR).status).toBe("expired");
    expect(f.stripe.calls.cancel).toHaveLength(1);
  });
});

describe("Paired build — adversarial money paths", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const cents = (n: unknown) => Math.round(Number(n) * 100);
  const takenFromCard = () => [...f.stripe.intents.values()].reduce((t, pi) => t + pi.amount_received, 0);
  const ledgered = () => f.rows("order_payments").reduce((t, p) => t + cents(p.amount), 0);
  const round = (n: number) => Math.round(n * 100) / 100;

  it("MONEY: accept captures, then fails writing the Order; the pair stays accepted, 'Remove Mbolster' is refused and Finish this Order records every cent", async () => {
    await pairAssigned();
    const pi = String(R(ANCHOR).payment_intent_id);
    f.db.faults.push({ table: "order_items", op: "insert", error: { code: "XX000", message: "connection reset" } });
    const failed = await accept();
    expect(failed.status).toBe(500);
    expect(f.stripe.intents.get(pi)!.amount_received).toBe(50050);
    expect(R(ANCHOR)).toMatchObject({ status: "accepted", order_id: null });
    expect(R(COMP)).toMatchObject({ status: "accepted", order_id: null });

    const rm = await decline(COMP);
    expect(rm.status).toBe(400);
    expect(R(COMP).status).toBe("accepted");

    const finished = await finishOrder();
    expect(finished.status, JSON.stringify(finished.body)).toBe(200);
    expect(finished.body).toMatchObject({ outcome: "created" });
    expect(f.stripe.calls.capture).toHaveLength(1);
    expect(R(ANCHOR).status).toBe("captured");
    expect(R(COMP).status).toBe("captured");
    expect(ledgered(), "captured on Stripe but missing from the Order").toBe(takenFromCard());
  });

  it("MONEY: Finish this Order still records a captured card when the stock counts cannot be read", async () => {
    await pairAssigned();
    f.db.faults.push({ table: "order_items", op: "insert", error: { code: "XX000", message: "connection reset" } });
    expect((await accept()).status).toBe(500);
    const unread = { table: "inventory_balances", op: "select", error: { code: "XX000", message: "connection reset" } };
    f.db.faults.push(unread, { ...unread });
    const finished = await finishOrder();
    expect(f.db.faults).toEqual([]);
    expect(finished.status, JSON.stringify(finished.body)).toBe(200);
    expect(ledgered()).toBe(takenFromCard());
  });

  it("MONEY: an old, larger Balance payment paid after 'Remove Mbolster' is never settled as-is — it stops for a human", async () => {
    await heldAndPaid();
    h.pillowBase = 500;
    await assignPillow();
    await assignBolster();
    const pillowFinal = 500 + 10 + 45;
    const first = await accept();
    expect(first.body).toMatchObject({ needsTopUp: true, topUpAmount: round(pillowFinal + BOLSTER_QUOTE - PAIR_QUOTE) });

    expect((await decline(COMP)).status).toBe(200);
    const oldTopup = f.completeCheckout(String(first.body.sessionId));
    await webhook(f.sessionEvent(oldTopup));
    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(409);
    expect(acc.body).toMatchObject({ code: "paid_mismatch" });
    expect(orders()).toHaveLength(0);
    expect(f.stripe.calls.capture).toHaveLength(0);
    expect(R(ANCHOR)).toMatchObject({ status: "assigned", order_id: null });
    expect(R(ANCHOR).topup_paid_at).toBeTruthy();
  });

  it("MONEY: the cron expires a companion the shopper already paid a Balance payment for", async () => {
    await heldAndPaid();
    h.pillowBase = 350;
    await assignPillow();
    await assignBolster();
    const first = await accept();
    const topup = f.completeCheckout(String(first.body.sessionId));
    await webhook(f.sessionEvent(topup));
    expect(R(ANCHOR).topup_paid_at).toBeTruthy();

    vi.setSystemTime(new Date(T0.getTime() + 7 * DAY + 60_000));
    const res = await cron();
    expect(res.body.errors).toEqual([]);
    expect(R(ANCHOR).status).toBe("assigned");
    expect(R(COMP).status, "a paid-for companion was expired").toBe("assigned");
  });

  it("decline of the companion racing an accept never leaves a 'removed' Mbolster charged", async () => {
    await pairAssigned();
    const [acc, rm] = await Promise.all([accept(), decline(COMP)]);
    const capturedCents = f.stripe.calls.capture.reduce((t, c) => t + c.amount, 0);
    if (rm.status === 200) {
      expect(capturedCents).toBeLessThanOrEqual(33700);
      expect(R(COMP).status).not.toBe("captured");
    }
    if (acc.status === 200 && capturedCents === 50050) expect(rm.status).not.toBe(200);
  });

  it("decline of the companion arriving between accept's claim and its capture", async () => {
    await pairAssigned();
    const realCapture = f.fakeStripeClient.paymentIntents.capture;
    let declined: { status: number } | null = null;
    f.fakeStripeClient.paymentIntents.capture = async (id: string, p?: { amount_to_capture?: number }) => {
      declined = await decline(COMP);
      return realCapture(id, p);
    };
    try {
      const acc = await accept();
      expect(acc.status).toBe(200);
    } finally {
      f.fakeStripeClient.paymentIntents.capture = realCapture;
    }
    expect(declined!.status, "decline must refuse a companion already claimed by accept").toBe(400);
    expect(R(COMP).status).toBe("captured");
  });

  it("Staff cancel the still-unpaid companion before Checkout completes: the Mpillow's card must survive", async () => {
    await holdPair();
    const c = await cancel(COMP);
    expect(c.status).toBe(200);
    const paid = f.completeCheckout(lastSessionId());
    await webhook(f.sessionEvent(paid));
    expect(R(ANCHOR).payment_intent_id, "the Mpillow lost its card hold because the Mbolster was cancelled").toBe(
      paid.payment_intent,
    );
  });

  it("'Remove Mbolster' with the pillow's final above its own quote: captured from the pair hold, no Balance payment", async () => {
    await heldAndPaid();
    h.pillowBase = 350;
    await assignPillow();
    await assignBolster();
    await decline(COMP);
    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(acc.body.needsTopUp).toBeUndefined();
    expect(f.stripe.calls.capture).toEqual([{ id: String(R(ANCHOR).payment_intent_id), amount: 39150 }]);
  });

  it("no Order without money: holds off, accept without paying, or with another Result's Balance payment", async () => {
    f.rows("site_settings").push({ key: "results_auth_hold_enabled", value: "false" });
    await holdPair();
    await assignPillow();
    await assignBolster();
    const first = await accept();
    expect(first.body.needsTopUp).toBe(true);
    expect(orders()).toHaveLength(0);
    const unpaid = await accept(ANCHOR, { topupSessionId: String(first.body.sessionId) });
    expect(unpaid.status).toBe(400);
    const foreign = await fakeTopupFor(STRANGER, PAIR_QUOTE);
    const wrong = await accept(ANCHOR, { topupSessionId: foreign });
    expect(wrong.status).toBe(400);
    expect(orders()).toHaveLength(0);
    expect(R(ANCHOR).status).toBe("assigned");
    expect(R(COMP).status).toBe("assigned");
  });

  it("both rows held past the SLA: one release, both expired", async () => {
    await heldAndPaid();
    vi.setSystemTime(new Date(T0.getTime() + 5 * DAY + 60_000));
    const res = await cron();
    expect(res.body.errors).toEqual([]);
    expect(R(ANCHOR).status).toBe("expired");
    expect(R(COMP).status).toBe("expired");
    expect(f.stripe.calls.cancel).toHaveLength(1);
  });
});

describe("Paired build — Self-collect", () => {
  const SELF = "5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c";
  const STUDIO = "57575757-5757-4757-8757-575757575757";

  beforeEach(() => {
    seed({
      shipping_methods: [
        { id: SHIP, slug: "standard", is_active: true, base_rate: 10, free_above: null, content: {} },
        {
          id: SELF,
          slug: "self-collect",
          is_active: true,
          base_rate: 0,
          free_above: null,
          content: {},
          collect_location_id: STUDIO,
        },
      ],
      partners: [
        { id: STUDIO, name: "Mpillow Singapore", type: "own", address: "22 Sin Ming Lane, #08-83, Midview City", postal_code: "573969" },
      ],
    });
  });

  it("asks only who collects; both builds carry the studio, and the Order waits to be handed over", async () => {
    const res = await holdPair({
      shippingMethodId: SELF,
      shippingAddress: { recipient: "Ada", line1: "", city: "", postal_code: "", country: "SG" },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const studioAddress = {
      recipient: "Ada",
      line1: "22 Sin Ming Lane, #08-83, Midview City",
      city: "Singapore",
      postal_code: "573969",
      country: "SG",
      collect_location: { id: STUDIO, name: "Mpillow Singapore" },
    };
    expect(R(ANCHOR)).toMatchObject({ shipping_method: "self-collect", shipping_address: studioAddress });
    expect(R(COMP)).toMatchObject({
      shipping_method: "self-collect",
      shipping_address: studioAddress,
      access_token: TOKEN,
    });

    const session = f.completeCheckout(lastSessionId());
    expect((await webhook(f.sessionEvent(session))).status).toBe(200);
    expect((await assignPillow()).status).toBe(200);
    expect((await assignBolster()).status).toBe(200);

    const st = await status(ANCHOR);
    expect(st.body.result.collect_at).toBe("Mpillow Singapore");
    expect(st.body.result.build.pricing).toMatchObject({ shipping: 0 });
    expect(st.body.result.shipping_address).toBeUndefined();

    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(orders()).toHaveLength(1);
    expect(orders()[0]).toMatchObject({
      status: "confirmed",
      delivered_at: null,
      shipping_amount: 0,
      shipping_address: studioAddress,
    });
  });

  it("still requires a full address for a delivery method", async () => {
    const res = await holdPair({
      shippingAddress: { recipient: "Ada", line1: "", city: "", postal_code: "", country: "SG" },
    });
    expect(res.status).toBe(400);
    expect(R(ANCHOR).status).toBeNull();
    expect(R(COMP)).toBeUndefined();
  });
});

describe("Linked by Staff to another account (PRD customer-account-view 01b)", () => {
  const GRACE = "9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a";
  const linkToGrace = () => {
    f.rows("customers").push({
      id: GRACE,
      email: "grace@x.test",
      phone: "+6591110000",
      auth_user_id: "u-grace",
      marketing_email: "not_subscribed",
    });
    return asStaff(() =>
      call(
        customerRoute.POST(
          new Request(`${BASE}/api/results/${ANCHOR}/customer`, json({ mode: "link", customerId: GRACE, marketingEmail: false })),
          params(ANCHOR),
        ),
      ),
    );
  };
  const acceptInChinese = () =>
    call(
      acceptRoute.POST(
        new Request(`${BASE}/api/results/${ANCHOR}/accept`, {
          ...json({ token: TOKEN }),
          headers: { "Content-Type": "application/json", cookie: "mp_lang=zh-CN" },
        }),
        params(ANCHOR),
      ),
    );
  const topUpSessions = () => [...f.stripe.sessions.values()].filter((s) => s.metadata.purpose === "result_topup");

  it("MONEY: Grace signed in, then Mum by the token, press Accept: one Balance payment session, paid once, one Order", async () => {
    const linked = await linkToGrace();
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ customer_id: GRACE, customer_email: "grace@x.test", data: { linkedEmail: "grace@x.test" } });
    const held = await holdSkip({ email: "grace@x.test" });
    expect(held.status, JSON.stringify(held.body)).toBe(200);
    await webhook(f.sessionEvent(f.completeCheckout(lastSessionId())));
    h.pillowBase = 350;
    expect((await assignPillow()).status).toBe(200);
    const pi = String(R(ANCHOR).payment_intent_id);

    h.user = { id: "u-grace" };
    const byGrace = await accept();
    h.user = null;
    const byMum = await acceptInChinese();
    expect(byGrace.status, JSON.stringify(byGrace.body)).toBe(200);
    expect(byMum.status, JSON.stringify(byMum.body)).toBe(200);
    expect(byGrace.body).toMatchObject({ needsTopUp: true, topUpAmount: 54.5 });
    expect(byMum.body.sessionId).toBe(byGrace.body.sessionId);
    expect(topUpSessions()).toHaveLength(1);
    expect(topUpSessions()[0]!.customer_email).toBeNull();

    const paid = f.completeCheckout(String(byMum.body.sessionId));
    await webhook(f.sessionEvent(paid));
    expect(() => f.completeCheckout(String(byGrace.body.sessionId))).toThrow(/is complete/);
    const done = await accept(ANCHOR, { topupSessionId: paid.id });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    h.user = { id: "u-grace" };
    expect((await accept(ANCHOR, { topupSessionId: paid.id })).body).toMatchObject({ ok: true, status: "captured" });

    expect(orders()).toHaveLength(1);
    const charged = f.stripe.calls.capture.reduce((t, c) => t + c.amount, 0) + paid.amount_total;
    expect(f.stripe.calls.capture).toEqual([{ id: pi, amount: 33700 }]);
    expect(charged).toBe(39150);
    expect(Math.round(Number(orders()[0]!.amount_captured) * 100)).toBe(charged);
  });

  it("an Mbolster added at a later hold carries the link's mark, so Mum's link shows neither build's email", async () => {
    expect((await linkToGrace()).status).toBe(200);
    const held = await holdPair({ email: "grace@x.test" });
    expect(held.status, JSON.stringify(held.body)).toBe(200);
    expect(R(COMP)).toMatchObject({ customer_email: "grace@x.test", data: { linkedEmail: "grace@x.test" } });

    const anchor = await status(ANCHOR);
    expect(anchor.status).toBe(200);
    expect(anchor.body.result.customer_email).toBeNull();
    expect(anchor.body.result.paired.partner.customer_email).toBeNull();
    const companion = await status(COMP);
    expect(companion.status).toBe(200);
    expect(companion.body.result.customer_email).toBeNull();
    expect(companion.body.result.paired.partner.customer_email).toBeNull();

    h.user = { id: "u-grace" };
    expect((await status(COMP)).body.result.customer_email).toBe("grace@x.test");
  });
});

describe("A Dropped Result: Save assignment keeps it in Dropped, Request payment moves it", () => {
  const requestPayment = (id: string) =>
    asStaff(() =>
      call(requestPaymentRoute.POST(new Request(`${BASE}/api/results/${id}/request-payment`, { method: "POST" }), params(id))),
    );
  const facts = (id: string) => {
    const r = R(id);
    return {
      status: (r.status as string | null) ?? null,
      source: (r.source as string | null) ?? null,
      payment_intent_id: (r.payment_intent_id as string | null) ?? null,
      created_at: (r.created_at as string | null) ?? null,
      order_id: (r.order_id as string | null) ?? null,
      topup_paid_at: (r.topup_paid_at as string | null) ?? null,
      authorized_amount: r.authorized_amount == null ? null : Number(r.authorized_amount),
      assigned_at: (r.assigned_at as string | null) ?? null,
      order: null,
    };
  };
  const bucketOf = (id: string) => bucketFor({ ...resultStage(facts(id)), ...facts(id) });
  const dropOf = (id: string) => rowDropReason(facts(id))?.label ?? null;
  const ready = () => h.emails.filter((e) => /ready|payment due/i.test(e.subject));

  it("left at the card step: Save assignment saves the build, stays Dropped and emails no one; Request payment moves it to Waiting on customer", async () => {
    expect((await holdSkip()).status).toBe(200);
    expect(dropOf(ANCHOR)).toBe("Left at the card step");

    const early = await requestPayment(ANCHOR);
    expect(early.status).toBe(400);
    expect(String(early.body.error)).toMatch(/Save the assignment first/);

    const saved = await assignPillow();
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body).toMatchObject({ status: "held", staysDropped: true, emailStatus: "skipped" });
    expect(R(ANCHOR)).toMatchObject({ status: "held", assigned_size: "M", assigned_tier: "premium", filling_template_id: 7, final_amount: PILLOW_QUOTE });
    expect(R(ANCHOR).assigned_at ?? null).toBeNull();
    expect(bucketOf(ANCHOR)).toBe("dropped");
    expect(dropOf(ANCHOR)).toBe("Left at the card step");
    expect(ready()).toHaveLength(0);

    const again = await assignPillow({ assignedTier: "basic" });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ status: "held", assigned_tier: "basic" });
    expect(ready()).toHaveLength(0);
    expect((await assignPillow()).status).toBe(200);

    const asked = await requestPayment(ANCHOR);
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    expect(asked.body).toMatchObject({ emailStatus: "sent", movedFromDropped: true, status: "assigned" });
    expect(R(ANCHOR)).toMatchObject({ status: "assigned", final_amount: PILLOW_QUOTE, assigned_at: T0.toISOString() });
    expect(bucketOf(ANCHOR)).toBe("waiting");
    expect(ready()).toHaveLength(1);
    expect(ready()[0].to).toBe("ada@x.test");
    expect(plain(ready()[0].text)).toContain(`/results/${ANCHOR}?token=${TOKEN}`);

    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(acc.body).toMatchObject({ needsTopUp: true, topUpAmount: PILLOW_QUOTE });
  });

  it("saved, not bought on a Staff device: stays Dropped with its reason until Request payment", async () => {
    expect((await holdSkip()).status).toBe(200);
    Object.assign(R(ANCHOR), { source: "manual", authorized_amount: null });
    expect(dropOf(ANCHOR)).toBe("Saved, not bought");

    expect((await assignPillow()).body).toMatchObject({ status: "held", staysDropped: true });
    expect(dropOf(ANCHOR)).toBe("Saved, not bought");
    expect(ready()).toHaveLength(0);

    expect((await requestPayment(ANCHOR)).status).toBe(200);
    expect(bucketOf(ANCHOR)).toBe("waiting");
    expect(ready()).toHaveLength(1);
  });

  it("Request payment refuses a saved build that has run out of stock since, moving and emailing nothing", async () => {
    expect((await holdSkip()).status).toBe(200);
    expect((await assignPillow()).body).toMatchObject({ status: "held", staysDropped: true });
    for (const b of f.rows("inventory_balances")) b.on_hand = 0;

    const short = await requestPayment(ANCHOR);
    expect(short.status).toBe(409);
    expect(String(short.body.error)).toMatch(/Insufficient stock to request payment/);
    expect(R(ANCHOR)).toMatchObject({ status: "held", final_amount: PILLOW_QUOTE });
    expect(dropOf(ANCHOR)).toBe("Left at the card step");
    expect(ready()).toHaveLength(0);

    for (const b of f.rows("inventory_balances")) b.on_hand = 100;
    expect((await requestPayment(ANCHOR)).status).toBe(200);
    expect(bucketOf(ANCHOR)).toBe("waiting");
  });

  it("Request payment does not store its price on a build saved again while it ran", async () => {
    expect((await holdSkip()).status).toBe(200);
    expect((await assignPillow()).status).toBe(200);
    f.db.faults.push({
      table: "mp_config_responses",
      op: "update",
      error: { code: "XX000", message: "unused" },
      when: (patch) => {
        if ((patch as Row | null)?.status !== "assigned") return false;
        Object.assign(R(ANCHOR), { assigned_tier: "basic", updated_at: "2026-12-19T09:00:00.000Z" });
        return false;
      },
    });

    const raced = await requestPayment(ANCHOR);
    expect(raced.status).toBe(409);
    expect(String(raced.body.error)).toMatch(/changed while the payment was being requested/);
    expect(R(ANCHOR)).toMatchObject({ status: "held", assigned_tier: "basic", final_amount: PILLOW_QUOTE });
    expect(ready()).toHaveLength(0);
    f.db.faults.length = 0;

    expect((await assignPillow()).status).toBe(200);
    expect((await requestPayment(ANCHOR)).status).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ status: "assigned", assigned_tier: "premium", final_amount: PILLOW_QUOTE });
  });

  it("Save assignment does not write Staff's build over a customer's new submit that landed while it ran", async () => {
    expect((await holdSkip()).status).toBe(200);
    f.db.faults.push({
      table: "mp_config_responses",
      op: "update",
      error: { code: "XX000", message: "unused" },
      when: (patch) => {
        if ((patch as Row | null)?.assigned_size !== "M") return false;
        Object.assign(R(ANCHOR), { suggested_size: "L", suggested_tier: "basic", updated_at: "2026-12-19T09:00:00.000Z" });
        return false;
      },
    });

    const raced = await assignPillow();
    expect(raced.status).toBe(409);
    expect(String(raced.body.error)).toMatch(/changed while you were saving/);
    expect(R(ANCHOR)).toMatchObject({ status: "held", suggested_size: "L", suggested_tier: "basic" });
    expect([R(ANCHOR).assigned_size ?? null, R(ANCHOR).final_amount ?? null]).toEqual([null, null]);
    f.db.faults.length = 0;

    expect((await requestPayment(ANCHOR)).status).toBe(400);
    expect(ready()).toHaveLength(0);
  });

  it("MONEY: Save assignment with a template that has no layout drops the layout stored before it", async () => {
    expect((await holdSkip()).status).toBe(200);
    Object.assign(R(ANCHOR), { filling_fingerprint: "fp-m" });
    f.rows("result_filling_placements").push({ result_id: ANCHOR, section: "center", sub_section: "front", slot: 1, item_id: 55 });

    const saved = await assignPillow({ placements: [] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ status: "held", assigned_size: "M", assigned_tier: "premium", filling_template_id: 7 });
    expect(R(ANCHOR).filling_fingerprint ?? null).toBeNull();
    expect(f.rows("result_filling_placements").filter((p) => p.result_id === ANCHOR)).toEqual([]);
  });

  it("did not pay: saving keeps the Result's earlier assigned_at and its reason", async () => {
    expect((await holdSkip()).status).toBe(200);
    const before = "2026-10-01T00:00:00.000Z";
    Object.assign(R(ANCHOR), { source: "manual", authorized_amount: null, assigned_at: before });
    expect(dropOf(ANCHOR)).toBe("Did not pay");

    expect((await assignPillow()).body).toMatchObject({ status: "held", staysDropped: true });
    expect(R(ANCHOR).assigned_at).toBe(before);
    expect(dropOf(ANCHOR)).toBe("Did not pay");
  });

  const staffDraft = (extra: Row = {}) =>
    Object.assign(R(ANCHOR), {
      source: "manual",
      measured_by_type: "staff",
      customer_email: "ada@x.test",
      updated_at: T0.toISOString(),
      data: { name: "Ada" },
      ...extra,
    });

  it("a Draft Staff finish by hand: saves the build and price, reads Saved, not bought, stays Dropped, emails no one and takes no card", async () => {
    staffDraft({ measured_by_staff_id: "0d0a0000-0000-4000-8000-0000000000a1" });
    expect(dropOf(ANCHOR)).toMatch(/^Stopped at|^Saw their recommendation/);
    expect(resultFinished(R(ANCHOR))).toBe(false);

    const saved = await assignPillow();
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body).toMatchObject({ status: "held", staysDropped: true, finishedDraft: true, emailStatus: "skipped" });
    expect(R(ANCHOR)).toMatchObject({ is_final: false, measured_by_type: "staff", measured_by_staff_id: "0d0a0000-0000-4000-8000-0000000000a1" });
    expect(resultFinished(R(ANCHOR))).toBe(true);
    expect(measuredByLock(R(ANCHOR), false)).toMatchObject({ locked: true });
    expect(measuredByLock(R(ANCHOR), true)).toMatchObject({ locked: false, staffOnly: true });
    expect(R(ANCHOR)).toMatchObject({ status: "held", source: "manual", assigned_size: "M", assigned_tier: "premium", filling_template_id: 7 });
    expect(Number(R(ANCHOR).final_amount)).toBeGreaterThan(0);
    expect(R(ANCHOR).assigned_at ?? null).toBeNull();
    expect(R(ANCHOR).payment_intent_id ?? null).toBeNull();
    expect(bucketOf(ANCHOR)).toBe("dropped");
    expect(dropOf(ANCHOR)).toBe("Saved, not bought");
    expect(h.emails).toHaveLength(0);
    expect(sessionsCreated()).toHaveLength(0);

    expect((await assignPillow({ assignedTier: "basic" })).body).toMatchObject({ status: "held", staysDropped: true, finishedDraft: false });
    expect(R(ANCHOR)).toMatchObject({ status: "held", assigned_tier: "basic" });
    expect(h.emails).toHaveLength(0);
  });

  it("a Draft with no measurements is finished too: Staff measured by hand", async () => {
    staffDraft({ data: {}, suggested_size: null, suggested_tier: null });
    expect((await assignPillow()).body).toMatchObject({ status: "held", staysDropped: true, finishedDraft: true });
    expect(dropOf(ANCHOR)).toBe("Saved, not bought");
  });

  it("an Mbolster Draft is finished with its length", async () => {
    staffDraft({ product_type: "bolster" });
    const saved = await assign(ANCHOR, { assignedLength: "medium", fillingTemplateId: 8 });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ status: "held", assigned_length: "medium" });
    expect(dropOf(ANCHOR)).toBe("Saved, not bought");
  });

  it.each([
    ["an Assist link Draft", { source: "staff_assisted" }],
    ["a Partner-assisted Draft", { attribution_source: "assist" }],
    ["a Draft with an Order", { order_id: "0d060000-0000-4000-8000-0000000000aa" }],
  ])("refuses %s, writing nothing", async (_why, extra) => {
    staffDraft(extra);
    const refused = await assignPillow();
    expect(refused.status).toBe(400);
    expect(String(refused.body.error)).toMatch(/can't be finished by Staff/);
    expect(R(ANCHOR).status ?? null).toBeNull();
    expect(R(ANCHOR).final_amount ?? null).toBeNull();
    expect(h.emails).toHaveLength(0);
  });

  it("does not finish a Draft the configurator saved again while it ran", async () => {
    staffDraft();
    f.db.faults.push({
      table: "mp_config_responses",
      op: "update",
      error: { code: "XX000", message: "unused" },
      when: (patch) => {
        if ((patch as Row | null)?.assigned_size !== "M") return false;
        Object.assign(R(ANCHOR), { data: { name: "Ada", step: "preview" }, updated_at: "2026-10-05T03:00:00.000Z" });
        return false;
      },
    });
    const raced = await assignPillow();
    expect(raced.status).toBe(409);
    expect(R(ANCHOR).status ?? null).toBeNull();
    expect(R(ANCHOR).final_amount ?? null).toBeNull();
    f.db.faults.length = 0;
  });

  it("a Result in To do still goes to Waiting on customer on Save assignment", async () => {
    await heldAndPaid({ skip: true });
    expect(bucketOf(ANCHOR)).toBe("to_do");
    expect((await assignPillow()).body).toMatchObject({ status: "assigned", staysDropped: false });
    expect(bucketOf(ANCHOR)).toBe("waiting");
  });

  it("a Paired build leaves Dropped as one: Request payment waits for both builds, then moves both and emails once", async () => {
    expect((await holdPair()).status).toBe(200);
    expect([dropOf(ANCHOR), dropOf(COMP)]).toEqual(["Left at the card step", "Left at the card step"]);

    expect((await assignPillow()).body).toMatchObject({ status: "held", staysDropped: true });
    const early = await requestPayment(ANCHOR);
    expect(early.status).toBe(409);
    expect(String(early.body.error)).toMatch(/Save the Mbolster's assignment first/);
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["held", "held"]);

    expect((await assignBolster()).body).toMatchObject({ status: "held", staysDropped: true });
    expect(ready()).toHaveLength(0);

    const before = (await status(ANCHOR)).body.result;
    expect(before).toMatchObject({ status: "held", assigned_size: null, assigned_tier: null, final_amount: null });
    expect(before.paired.partner).toMatchObject({ status: "held", assigned_length: null, final_amount: null, authorized_amount: BOLSTER_QUOTE });
    expect([R(ANCHOR).final_amount, R(COMP).assigned_length]).toEqual([PILLOW_QUOTE, "medium"]);

    const asked = await requestPayment(COMP);
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    expect(asked.body.priceChanged).toBeNull();
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["assigned", "assigned"]);
    const after = (await status(ANCHOR)).body.result;
    expect(after).toMatchObject({ status: "assigned", assigned_size: "M", assigned_tier: "premium", final_amount: PILLOW_QUOTE });
    expect(after.paired.partner).toMatchObject({ status: "assigned", assigned_length: "medium", final_amount: BOLSTER_QUOTE });
    expect([bucketOf(ANCHOR), bucketOf(COMP)]).toEqual(["waiting", "waiting"]);
    expect(ready()).toHaveLength(1);
    expect(plain(ready()[0].text)).toContain(`/results/${ANCHOR}?token=${TOKEN}`);
    expect(plain(ready()[0].text)).toContain("Total for both: SGD 500.50");

    for (const again of [ANCHOR, COMP]) {
      const resent = await requestPayment(again);
      expect(resent.status, JSON.stringify(resent.body)).toBe(200);
      const email = plain(ready().at(-1)!.text);
      expect(email).toContain(`/results/${ANCHOR}?token=${TOKEN}`);
      expect(email).toContain("Total for both: SGD 500.50");
    }
    expect(ready()).toHaveLength(3);

    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(acc.body).toMatchObject({ needsTopUp: true, topUpAmount: PAIR_QUOTE });
  });

  it("MONEY: a request on each build of a pair at the same moment leaves both Waiting on customer, never one", async () => {
    expect((await holdPair()).status).toBe(200);
    await assignPillow();
    await assignBolster();
    let raced = false;
    f.db.faults.push({
      table: "mp_config_responses",
      op: "update",
      error: { code: "XX000", message: "unused" },
      when: (patch) => {
        const p = patch as Row | null;
        if (raced || p?.status !== "assigned" || p.final_amount !== BOLSTER_QUOTE) return false;
        raced = true;
        Object.assign(R(COMP), { status: "assigned", assigned_at: T0.toISOString(), final_amount: BOLSTER_QUOTE });
        return false;
      },
    });

    const asked = await requestPayment(ANCHOR);
    expect(raced).toBe(true);
    expect(asked.status).toBe(409);
    expect(String(asked.body.error)).toMatch(/from elsewhere at the same moment/);
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["assigned", "assigned"]);
    expect([R(ANCHOR).final_amount, R(COMP).final_amount]).toEqual([PILLOW_QUOTE, BOLSTER_QUOTE]);
    expect([bucketOf(ANCHOR), bucketOf(COMP)]).toEqual(["waiting", "waiting"]);
    expect(ready()).toHaveLength(0);
    f.db.faults.length = 0;
  });

  it("MONEY: if putting the first build back fails too, it says so, and Request payment on the other build finishes the pair", async () => {
    expect((await holdPair()).status).toBe(200);
    await assignPillow();
    await assignBolster();
    f.db.faults.push(
      {
        table: "mp_config_responses",
        op: "update",
        error: { code: "XX000", message: "connection reset" },
        when: (patch) => (patch as Row).status === "assigned" && (patch as Row).final_amount === BOLSTER_QUOTE,
      },
      {
        table: "mp_config_responses",
        op: "update",
        error: { code: "XX000", message: "connection reset" },
        when: (patch) => (patch as Row).status === "held",
      },
    );

    const asked = await requestPayment(ANCHOR);
    expect(asked.status).toBe(500);
    expect(String(asked.body.error)).toMatch(/could not be put back.*Request payment on the build still in Dropped/);
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["assigned", "held"]);
    expect(ready()).toHaveLength(0);

    const wrongBuild = await requestPayment(ANCHOR);
    expect(wrongBuild.status).toBe(409);
    expect(String(wrongBuild.body.error)).toMatch(/Mbolster is still in Dropped\. Press Request payment on the Mbolster/);
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["assigned", "held"]);
    expect(ready()).toHaveLength(0);

    const finish = await requestPayment(COMP);
    expect(finish.status, JSON.stringify(finish.body)).toBe(200);
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["assigned", "assigned"]);
    expect([R(ANCHOR).final_amount, R(COMP).final_amount]).toEqual([PILLOW_QUOTE, BOLSTER_QUOTE]);
    expect(ready()).toHaveLength(1);
    expect(plain(ready()[0].text)).toContain(`/results/${ANCHOR}?token=${TOKEN}`);
    expect(plain(ready()[0].text)).toContain("Total for both: SGD 500.50");
  });

  it("MONEY: Request payment again on a pair with a card hold emails both builds and the one hold that covers both", async () => {
    await pairAssigned();
    for (const again of [ANCHOR, COMP]) {
      const resent = await requestPayment(again);
      expect(resent.status, JSON.stringify(resent.body)).toBe(200);
      const email = plain(ready().at(-1)!.text);
      expect(email).toContain(`/results/${ANCHOR}?token=${TOKEN}`);
      expect(email).toContain("Total for both: SGD 500.50");
      expect(email).toContain(`Authorized hold: SGD ${PAIR_QUOTE.toFixed(2)}`);
    }
  });

  it("MONEY: a pair repriced by Request payment gets both builds' new total and the pair's hold, never one build's balance", async () => {
    await pairAssigned();
    h.pillowBase = 320;
    const asked = await requestPayment(ANCHOR);
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    const pillowWithGst = Math.round((PILLOW_QUOTE + 20 * 1.09) * 100) / 100;
    expect(asked.body).toMatchObject({ repriced: "updated", emailTemplate: "assigned", finalAmount: pillowWithGst });
    const pairNow = Math.round((pillowWithGst + BOLSTER_QUOTE) * 100) / 100;
    expect(asked.body.priceChanged).toEqual({ saved: PAIR_QUOTE, sent: pairNow });
    expect(R(ANCHOR).final_amount).toBe(pillowWithGst);
    const email = plain(ready().at(-1)!.text);
    expect(email).toContain(`Total for both: SGD ${pairNow.toFixed(2)} Previously quoted: SGD ${PAIR_QUOTE.toFixed(2)}`);
    expect(email).toContain(`Authorized hold: SGD ${PAIR_QUOTE.toFixed(2)}`);
    expect(email).not.toMatch(/Balance to pay/);
  });

  it("MONEY: after Remove Mbolster, Request payment quotes the hold Accept captures from, before and after a reprice", async () => {
    await pairAssigned();
    expect((await decline(COMP)).status).toBe(200);
    const resent = await requestPayment(ANCHOR);
    expect(resent.status, JSON.stringify(resent.body)).toBe(200);
    expect(resent.body.priceChanged).toBeNull();
    expect(plain(ready().at(-1)!.text)).toContain(`Authorized hold: SGD ${PAIR_QUOTE.toFixed(2)}`);

    h.pillowBase = 320;
    const asked = await requestPayment(ANCHOR);
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    const pillowWithGst = Math.round((PILLOW_QUOTE + 20 * 1.09) * 100) / 100;
    expect(asked.body).toMatchObject({ repriced: "updated", emailTemplate: "updated", priceChanged: { saved: PILLOW_QUOTE, sent: pillowWithGst } });
    const email = plain(h.emails.at(-1)!.text);
    expect(email).toContain(`SGD ${pillowWithGst.toFixed(2)}`);
    expect(email).toContain(`authorized for SGD ${PAIR_QUOTE.toFixed(2)}`);
    expect(email).not.toMatch(/Balance to pay/);

    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(acc.body.needsTopUp ?? false).toBe(false);
    expect(f.stripe.calls.capture).toEqual([{ id: String(R(ANCHOR).payment_intent_id), amount: Math.round(pillowWithGst * 100) }]);
  });

  it("MONEY: Mbolster cancelled before Checkout: the hold covers both, so every email quotes it and Accept asks no balance", async () => {
    await holdPair();
    expect((await cancel(COMP)).status).toBe(200);
    const paid = f.completeCheckout(lastSessionId());
    await webhook(f.sessionEvent(paid));
    expect(R(ANCHOR).payment_intent_id).toBe(paid.payment_intent);
    expect(R(COMP).payment_intent_id ?? null).toBeNull();

    const saved = await assignPillow();
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(plain(ready().at(-1)!.text)).toContain(`Authorized hold: SGD ${PAIR_QUOTE.toFixed(2)}`);

    h.pillowBase = 320;
    const asked = await requestPayment(ANCHOR);
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    const pillowWithGst = Math.round((PILLOW_QUOTE + 20 * 1.09) * 100) / 100;
    const email = plain(h.emails.at(-1)!.text);
    expect(email).toContain(`authorized for SGD ${PAIR_QUOTE.toFixed(2)}`);
    expect(email).not.toMatch(/Balance to pay/);

    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(acc.body.needsTopUp ?? false).toBe(false);
    expect(f.stripe.calls.capture).toEqual([{ id: String(paid.payment_intent), amount: Math.round(pillowWithGst * 100) }]);
  });

  it("a customer who submits again replaces the build Staff saved on the Dropped Result, so Request payment cannot send the old one", async () => {
    expect((await holdPair()).status).toBe(200);
    expect((await assignPillow()).body).toMatchObject({ status: "held", staysDropped: true });
    expect((await assignBolster()).body).toMatchObject({ status: "held", staysDropped: true });
    expect([R(ANCHOR).final_amount, R(COMP).final_amount]).toEqual([PILLOW_QUOTE, BOLSTER_QUOTE]);

    const again = await holdPair({ suggestedSize: "L", suggestedTier: "basic" });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    for (const id of [ANCHOR, COMP]) {
      const r = R(id);
      expect([r.status, r.assigned_size ?? null, r.assigned_tier ?? null, r.assigned_length ?? null, r.final_amount ?? null]).toEqual([
        "held", null, null, null, null,
      ]);
    }
    expect(R(ANCHOR)).toMatchObject({ suggested_size: "L", suggested_tier: "basic" });
    expect([R(ANCHOR).filling_template_id ?? null, R(ANCHOR).filling_fingerprint ?? null]).toEqual([null, null]);
    expect(f.rows("result_filling_placements").filter((p) => p.result_id === ANCHOR)).toEqual([]);
    const asked = await requestPayment(ANCHOR);
    expect(asked.status).toBe(400);
    expect(String(asked.body.error)).toMatch(/Save the assignment first/);
    expect(ready()).toHaveLength(0);
  });

  it("MONEY: a customer's new submit does not land over a Save assignment that came in while it ran", async () => {
    expect((await holdSkip()).status).toBe(200);
    f.db.faults.push({
      table: "mp_config_responses",
      op: "update",
      error: { code: "XX000", message: "unused" },
      when: (patch) => {
        if ((patch as Row | null)?.suggested_size !== "L") return false;
        Object.assign(R(ANCHOR), {
          assigned_size: "M",
          assigned_tier: "premium",
          final_amount: PILLOW_QUOTE,
          filling_template_id: 7,
          updated_at: "2026-12-19T09:00:00.000Z",
        });
        return false;
      },
    });

    const again = await holdSkip({ suggestedSize: "L", suggestedTier: "basic" });
    expect(again.status).toBe(409);
    expect(String(again.body.error)).toMatch(/changed while it was being submitted/);
    expect(R(ANCHOR)).toMatchObject({
      suggested_size: "M",
      suggested_tier: "premium",
      assigned_size: "M",
      final_amount: PILLOW_QUOTE,
      filling_template_id: 7,
    });
  });

  it("MONEY: a layout an earlier submit stored for M is dropped when the customer submits L, and kept for M", async () => {
    expect((await holdSkip()).status).toBe(200);
    const laidOut = { result_id: ANCHOR, section: "center", sub_section: "front", slot: 1, item_id: 55 };
    Object.assign(R(ANCHOR), { filling_template_id: 7, filling_fingerprint: "fp-m" });
    f.rows("result_filling_placements").push({ ...laidOut });

    expect((await holdSkip()).status).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ filling_template_id: 7, filling_fingerprint: "fp-m" });
    expect(f.rows("result_filling_placements").filter((p) => p.result_id === ANCHOR)).toHaveLength(1);

    expect((await holdSkip({ suggestedSize: "L", suggestedTier: "basic" })).status).toBe(200);
    expect([R(ANCHOR).filling_template_id ?? null, R(ANCHOR).filling_fingerprint ?? null]).toEqual([null, null]);
    expect(f.rows("result_filling_placements").filter((p) => p.result_id === ANCHOR)).toEqual([]);
  });

  it("MONEY: after an unpaid Order is cancelled, its build's layout is dropped when the customer submits another build", async () => {
    expect((await holdSkip()).status).toBe(200);
    Object.assign(R(ANCHOR), { assigned_size: "L", assigned_tier: "basic", final_amount: null, filling_template_id: 7 });
    f.rows("result_filling_placements").push({ result_id: ANCHOR, section: "center", sub_section: "front", slot: 1, item_id: 55 });

    expect((await holdSkip()).status).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ suggested_size: "M", suggested_tier: "premium" });
    expect(R(ANCHOR).filling_template_id ?? null).toBeNull();
    expect(f.rows("result_filling_placements").filter((p) => p.result_id === ANCHOR)).toEqual([]);
  });

  it("a customer who submits Staff's saved build again keeps the mix Staff laid out for it", async () => {
    expect((await holdPair()).status).toBe(200);
    await assignPillow();
    await assignBolster();
    const mix = structuredClone(f.rows("result_filling_placements").filter((p) => p.result_id === ANCHOR));
    expect(R(ANCHOR).filling_template_id).toBe(7);

    expect((await holdPair()).status).toBe(200);
    expect(R(ANCHOR)).toMatchObject({ suggested_size: "M", suggested_tier: "premium", filling_template_id: 7 });
    expect(f.rows("result_filling_placements").filter((p) => p.result_id === ANCHOR)).toEqual(mix);
  });

  it("Request payment waits while the other build of a pair is still being built (held in To do)", async () => {
    await heldAndPaid();
    expect((await assignPillow()).status).toBe(200);
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["assigned", "held"]);
    const asked = await requestPayment(ANCHOR);
    expect(asked.status).toBe(409);
    expect(String(asked.body.error)).toMatch(/Save the Mbolster's assignment first/);
    expect(ready()).toHaveLength(0);
  });

  it("MONEY: when the second build cannot move, the first goes back to Dropped with its saved price, and nothing is emailed", async () => {
    expect((await holdPair()).status).toBe(200);
    await assignPillow();
    await assignBolster();
    expect([R(ANCHOR).final_amount, R(COMP).final_amount]).toEqual([PILLOW_QUOTE, BOLSTER_QUOTE]);
    h.pillowBase = 320;
    f.db.faults.push({
      table: "mp_config_responses",
      op: "update",
      error: { code: "XX000", message: "connection reset" },
      when: (patch) => (patch as Row).status === "assigned" && (patch as Row).final_amount === BOLSTER_QUOTE,
    });

    const asked = await requestPayment(ANCHOR);
    expect(asked.status).toBe(500);
    expect(R(ANCHOR)).toMatchObject({ status: "held", final_amount: PILLOW_QUOTE });
    expect(R(ANCHOR).assigned_at ?? null).toBeNull();
    expect(R(COMP)).toMatchObject({ status: "held", final_amount: BOLSTER_QUOTE });
    expect([bucketOf(ANCHOR), bucketOf(COMP)]).toEqual(["dropped", "dropped"]);
    expect(ready()).toHaveLength(0);

    const retry = await requestPayment(ANCHOR);
    expect(retry.status, JSON.stringify(retry.body)).toBe(200);
    const pillowWithGst = Math.round((PILLOW_QUOTE + 20 * 1.09) * 100) / 100;
    expect(R(ANCHOR).final_amount).toBe(pillowWithGst);
    expect(retry.body.priceChanged).toEqual({ saved: PILLOW_QUOTE + BOLSTER_QUOTE, sent: Math.round((pillowWithGst + BOLSTER_QUOTE) * 100) / 100 });
    expect([R(ANCHOR).status, R(COMP).status]).toEqual(["assigned", "assigned"]);
    expect(ready()).toHaveLength(1);
    expect(plain(ready()[0].text)).not.toMatch(/Previously quoted/);
  });
});

describe("The filling a Neck support is made of is carried from hold to Order", () => {
  const NECK = 62;
  const NECK_FILLING = 10;
  const at = (section: string, slot: number, item_id: number, made_of_item_id: number | null = null) => ({
    section,
    sub_section: "middle",
    slot,
    item_id,
    row_index: slot - 1,
    insert_order: null,
    offset_x_mm: null,
    offset_y_mm: null,
    made_of_item_id,
  });
  const MIX = [at("left", 1, 11), at("center", 1, NECK, NECK_FILLING)];
  const withoutChoice = (rows: Row[]) =>
    rows.map((r) => {
      const plainRow = { ...r };
      delete plainRow.made_of_item_id;
      return plainRow;
    });
  const saved = (id: string) =>
    f.rows("result_filling_placements").filter((r) => r.result_id === id).map((r) => [r.item_id, r.made_of_item_id]);
  const getMix = async (id: string) => {
    const res = await asStaff(() => call(fillingMixRoute.GET(new Request(`${BASE}/api/results/${id}/filling-mix`), params(id))));
    return res.body as unknown as { placements: Row[]; items: Row[] };
  };
  const post = (route: { POST: typeof fillingMixRoute.POST }, name: string, body: Row) =>
    asStaff(() => call(route.POST(new Request(`${BASE}/api/results/${ANCHOR}/${name}`, json(body)), params(ANCHOR))));
  const reconfigure = (placements: Row[]) =>
    post(reconfigureRoute, "reconfigure", {
      assignedSize: "M",
      assignedTier: "premium",
      preferenceLines: [{ item_id: 1, quantity: 1, category: "cover" }],
      placements,
    });
  const saleRows = () =>
    f.rows("inventory_transactions").map((t) => [t.item_id, t.quantity_signed]).sort((a, b) => Number(a[0]) - Number(b[0]));
  const CHOOSE = "Choose which filling the Cervical Neck Support is made of.";
  const forgetChoice = (id = ANCHOR) => {
    for (const r of f.rows("result_filling_placements")) if (r.result_id === id) r.made_of_item_id = null;
  };
  const assignedBeforeTheChoice = async (placements: Row[] = MIX) => {
    await heldAndPaid({ skip: true });
    const res = await assignPillow({ placements });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    forgetChoice();
  };
  const recipe = (rows: Row[]) => {
    f.rows("filling_template_placements").push(...rows.map((r) => ({ template_id: 7, ...r })));
    f.rows("bom_template_lines").push(
      ...rows.filter((r) => r.item_id === NECK).map(() => ({ template_id: 7, item_id: NECK, quantity: 1 })),
    );
  };

  beforeEach(() => {
    f.rows("items").push({ id: NECK, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories", price_family: null });
    f.rows("item_prices").push({ item_id: NECK, msrp: 38, cost_price: 9 });
    f.rows("inventory_balances").push({ item_id: NECK, on_hand: 5 });
  });

  it("hold with a staff mix saves it, and the mix reads back with the filling's Item", async () => {
    const res = await asStaff(() => holdSkip({ assistFilling: { placements: MIX, templateId: null } }));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(saved(ANCHOR)).toEqual([[11, null], [NECK, NECK_FILLING]]);
    const mix = await getMix(ANCHOR);
    expect(mix.placements.map((p) => p.made_of_item_id)).toEqual([null, NECK_FILLING]);
    expect(mix.items.map((i) => i.id)).toEqual(expect.arrayContaining([11, NECK, NECK_FILLING]));
  });

  it("Save mix on a draft saves it", async () => {
    const res = await post(fillingMixRoute, "filling-mix", { tier: "premium", fillingTemplateId: null, placements: MIX });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await getMix(ANCHOR)).placements.map((p) => p.made_of_item_id)).toEqual([null, NECK_FILLING]);
  });

  it("assign, then accept: the Result, the Order's build_lines and its filling_placements all carry it", async () => {
    await heldAndPaid({ skip: true });
    const res = await assignPillow({ placements: MIX });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(saved(ANCHOR)).toEqual([[11, null], [NECK, NECK_FILLING]]);
    expect(R(ANCHOR).final_amount).toBe(PILLOW_QUOTE);

    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    const [line] = goodsLines(orders()[0].id);
    const snapshot = line.customization_snapshot as { build_lines: Row[]; filling_placements: Row[] };
    expect(snapshot.build_lines.filter((l) => l.role === "filling")).toEqual([
      expect.objectContaining({ item_id: 11, quantity: 1 }),
      expect.objectContaining({ item_id: NECK, made_of_item_id: NECK_FILLING, quantity: 1 }),
    ]);
    expect(snapshot.build_lines.filter((l) => l.item_id !== NECK).some((l) => "made_of_item_id" in l)).toBe(false);
    expect(snapshot.filling_placements.map((p) => [p.item_id, p.made_of_item_id])).toEqual([[11, null], [NECK, NECK_FILLING]]);
  });

  it("names the filling in the customer's email, their page and the Order, two necks as two lines", async () => {
    const two = [at("left", 1, 11), at("center", 1, NECK, NECK_FILLING), at("center", 2, NECK, 11)];
    await heldAndPaid({ skip: true });
    h.emails = [];
    expect((await assignPillow({ placements: two })).status).toBe(200);
    const named = ["Fibre ×1", "Cervical Neck Support (M), made of Latex chips ×1", "Cervical Neck Support (M), made of Fibre ×1"];
    const mail = h.emails.find((m) => m.to === "ada@x.test")!;
    for (const line of named) expect(plain(mail.text)).toContain(line);
    const page = await status(ANCHOR);
    expect((page.body.result.build as unknown as { fillingSummary: string[] }).fillingSummary).toEqual(named);

    expect((await accept()).status).toBe(200);
    f.rows("items").find((i) => i.id === NECK_FILLING)!.name = "Renamed later";
    const { build_lines } = goodsLines(orders()[0].id)[0].customization_snapshot as { build_lines: Row[] };
    expect(build_lines.filter((l) => l.item_id === NECK).map((l) => [l.name, l.made_of_name])).toEqual([
      ["Cervical Neck Support (M)", "Latex chips"],
      ["Cervical Neck Support (M)", "Fibre"],
    ]);
  });

  it("Request payment's email names the filling too", async () => {
    await heldAndPaid({ skip: true });
    expect((await assignPillow({ placements: MIX })).status).toBe(200);
    h.emails = [];
    const res = await post(requestPaymentRoute as never, "request-payment", {});
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(plain(h.emails[0].text)).toContain("Cervical Neck Support (M), made of Latex chips ×1");
  });

  it("on a Result assigned before the choice existed, the customer's email and page read as they always did", async () => {
    await assignedBeforeTheChoice();
    h.emails = [];
    expect((await post(requestPaymentRoute as never, "request-payment", {})).status).toBe(200);
    const mail = h.emails.find((m) => m.to === "ada@x.test")!;
    expect(plain(mail.text)).toContain("Fillings: Fibre ×1, Cervical Neck Support ×1");
    expect(mail.text + mail.html).not.toMatch(/not chosen|Item #/);
    const page = await status(ANCHOR);
    expect((page.body.result.build as unknown as { fillingSummary: string[] }).fillingSummary).toEqual(["Fibre ×1", "Cervical Neck Support ×1"]);
  });

  it("a Result with one bought on its own, from before, still opens and names it", async () => {
    await heldAndPaid({ skip: true });
    expect((await assignPillow()).status).toBe(200);
    R(ANCHOR).addon_lines = [{ item_id: NECK, quantity: 1 }];
    const page = await status(ANCHOR);
    expect(page.status).toBe(200);
    expect((page.body.result.build as unknown as { addons: string[] }).addons).toEqual(["Cervical Neck Support ×1"]);
  });

  it("two made of different fillings charge what two with no choice do, and cost and take their own fillings", async () => {
    const two = [at("left", 1, 11), at("center", 1, NECK, NECK_FILLING), at("center", 2, NECK, 11)];
    const sell = async (chosen: boolean) => {
      await heldAndPaid({ skip: true });
      const res = await assignPillow({ placements: two });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      if (!chosen) forgetChoice();
      expect((await accept()).status).toBe(200);
      const [line] = goodsLines(orders()[0].id);
      return { total: orders()[0].total, unit: line.unit_price, cost: line.total_cost ?? line.unit_cost, sales: saleRows() };
    };
    const chosen = await sell(true);
    seed();
    f.rows("items").push({ id: NECK, name: "Cervical Neck Support", subtype: null, category: "accessories", price_family: null });
    f.rows("item_prices").push({ item_id: NECK, msrp: 38, cost_price: 9 });
    f.rows("inventory_balances").push({ item_id: NECK, on_hand: 5 });
    f.resetStripe();
    const notChosen = await sell(false);
    expect([chosen.total, chosen.unit]).toEqual([notChosen.total, notChosen.unit]);
    const taken = (sales: unknown[][], item: number) =>
      sales.filter(([id]) => id === item).reduce((sum, [, qty]) => sum + Number(qty), 0);
    expect([NECK, NECK_FILLING, 11].map((id) => taken(chosen.sales, id))).toEqual([0, -1, -2]);
    expect([NECK, NECK_FILLING, 11].map((id) => taken(notChosen.sales, id))).toEqual([0, 0, -1]);
    expect(Number(chosen.cost)).toBe(Number(notChosen.cost) + 1 + 1);
    expect(f.rows("order_timeline").map((t) => t.message)).toContain(
      "Neck support: filling not chosen. No filling was taken from stock.",
    );
  });

  it("assign and Accept need the filling, counted with the loose ones, and never the Neck support", async () => {
    const onHand = (id: number, n: number) => {
      f.rows("inventory_balances").find((b) => b.item_id === id)!.on_hand = n;
    };
    onHand(NECK, 0);
    onHand(NECK_FILLING, 3);
    await heldAndPaid({ skip: true });
    const loose = [1, 2, 3].map((slot) => at("left", slot, NECK_FILLING));
    const short = await assignPillow({ placements: [...loose, at("center", 1, NECK, NECK_FILLING)] });
    expect(short.status).toBe(409);
    expect(short.body.error).toBe("Insufficient stock to assign: Latex chips: need 4, have 3");

    const res = await assignPillow({ placements: [...loose.slice(1), at("center", 1, NECK, NECK_FILLING)] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    onHand(NECK_FILLING, 2);
    const refused = await accept();
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("Insufficient stock to accept: Latex chips: need 3, have 2");
    onHand(NECK_FILLING, 3);
    expect((await accept()).status).toBe(200);
  });

  describe("a filling made from another when it is used", () => {
    const BASE = 67;
    const HOME = 110;
    const FOLD = 73;
    const base = (n: number) => {
      f.rows("inventory_balances").find((b) => b.item_id === BASE)!.on_hand = n;
    };
    const cells = (id: number, count: number, section = "left") => Array.from({ length: count }, (_, i) => at(section, i + 1, id));
    beforeEach(() => {
      const filling = (id: number, name: string, alteration_of_item_id: number | null) => ({
        id,
        name,
        subtype: null,
        size: "S",
        category: "filling",
        price_family: null,
        alteration_of_item_id,
      });
      f.rows("items").push(filling(BASE, "6D", null), filling(HOME, "6D Home", BASE), filling(FOLD, "6D Fold", BASE));
      for (const id of [BASE, HOME, FOLD]) f.rows("item_prices").push({ item_id: id, msrp: null, cost_price: 1 });
      f.rows("inventory_balances").push({ item_id: BASE, on_hand: 0 }, { item_id: HOME, on_hand: 0 }, { item_id: FOLD, on_hand: 2 });
    });

    it("assign and Accept count the base, and name both when it is short", async () => {
      await heldAndPaid({ skip: true });
      const short = await assignPillow({ placements: cells(HOME, 1) });
      expect(short.status).toBe(409);
      expect(short.body.error).toBe("Insufficient stock to assign: 6D S (includes 6D Home S): need 1, have 0");
      base(1);
      const saved = await assignPillow({ placements: cells(HOME, 1) });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      base(0);
      const refused = await accept();
      expect(refused.status).toBe(409);
      expect(refused.body.error).toBe("Insufficient stock to accept: 6D S (includes 6D Home S): need 1, have 0");
      base(1);
      expect((await accept()).status).toBe(200);
    });

    it("counts the base's own use and both altered fillings together", async () => {
      const placements = [...cells(BASE, 3), ...cells(HOME, 1, "center"), ...cells(FOLD, 3, "right")];
      await heldAndPaid({ skip: true });
      base(4);
      expect((await assignPillow({ placements })).body.error).toBe(
        "Insufficient stock to assign: 6D S (includes 6D Fold S, 6D Home S): need 5, have 4",
      );
      base(5);
      const saved = await assignPillow({ placements });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    });

    it("judges a Neck support made of one the same way", async () => {
      const placements = [at("center", 1, NECK, HOME)];
      await heldAndPaid({ skip: true });
      expect((await assignPillow({ placements })).body.error).toBe(
        "Insufficient stock to assign: 6D S (includes 6D Home S): need 1, have 0",
      );
      base(1);
      const saved = await assignPillow({ placements });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    });
  });

  it("one not chosen on a Result assigned earlier does not block Accept", async () => {
    f.rows("inventory_balances").find((b) => b.item_id === NECK)!.on_hand = 0;
    await assignedBeforeTheChoice();
    const acc = await accept();
    expect(acc.status, JSON.stringify(acc.body)).toBe(200);
    expect(saleRows().map(([id]) => id)).not.toContain(NECK);
  });

  it("Reconfigure saves a changed one, and refuses a payload without the field", async () => {
    await heldAndPaid({ skip: true });
    expect((await assignPillow({ placements: MIX })).status).toBe(200);
    const changed = await reconfigure([at("left", 1, 11), at("center", 1, NECK, 11)]);
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect(saved(ANCHOR)).toEqual([[11, null], [NECK, 11]]);

    expect(await reconfigure(withoutChoice(MIX))).toEqual({ status: 400, body: { error: CHOOSE } });
    expect(saved(ANCHOR)).toEqual([[11, null], [NECK, 11]]);
  });

  describe("Staff must say which filling before a customer's pillow is saved", () => {
    const UNANSWERED = [at("left", 1, 11), at("center", 1, NECK)];
    const ONE_OF_TWO = [...MIX, at("center", 2, NECK)];
    const REFUSED = { status: 400, body: { error: CHOOSE } };
    const ANSWERED_BY_STAFF = [at("left", 1, 11), at("center", 1, NECK, 11)];
    const held = (body: Row) => asStaff(() => holdSkip({ assistFilling: body }));
    const mix = (body: Row) => post(fillingMixRoute, "filling-mix", { tier: "premium", ...body });

    it.each([
      ["one unanswered", UNANSWERED],
      ["one of two unanswered", ONE_OF_TWO],
      ["the field left out", withoutChoice(MIX)],
    ])("hold with a staff mix, Save mix, assign and Reconfigure refuse %s and save nothing", async (_name, placements) => {
      recipe(MIX);
      expect(await held({ placements, templateId: 7 })).toEqual(REFUSED);
      expect(sessionsCreated()).toHaveLength(0);
      expect(await mix({ placements, fillingTemplateId: 7 })).toEqual(REFUSED);
      expect(saved(ANCHOR)).toEqual([]);
      await heldAndPaid({ skip: true });
      expect(await assignPillow({ placements })).toEqual(REFUSED);
      expect(R(ANCHOR).status).toBe("held");
      expect((await assignPillow({ placements: MIX })).status).toBe(200);
      expect(await reconfigure(placements)).toEqual(REFUSED);
      expect(saved(ANCHOR)).toEqual([[11, null], [NECK, NECK_FILLING]]);
    });

    it.each([
      ["hold with a staff mix", (placements: Row[]) => held({ placements, templateId: 7 })],
      ["Save mix", (placements: Row[]) => mix({ placements, fillingTemplateId: 7 })],
      ["assign", async (placements: Row[]) => {
        await heldAndPaid({ skip: true });
        return assignPillow({ placements });
      }],
      ["Reconfigure", async (placements: Row[]) => {
        await heldAndPaid({ skip: true });
        await assignPillow({ placements: MIX });
        return post(reconfigureRoute, "reconfigure", {
          assignedSize: "M",
          assignedTier: "premium",
          preferenceLines: [{ item_id: 1, quantity: 1, category: "cover" }],
          placements,
          fillingTemplateId: 7,
        });
      }],
    ])("%s saves the filling Staff picked, not the recipe's, and keeps the recipe's id", async (_name, save) => {
      recipe(MIX);
      const res = await save(ANSWERED_BY_STAFF);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(saved(ANCHOR)).toEqual([[11, null], [NECK, 11]]);
      expect(R(ANCHOR).filling_template_id).toBe(7);
    });

    it("the Order's snapshot holds the customer's filling when the recipe names another", async () => {
      recipe(MIX);
      await heldAndPaid({ skip: true });
      expect((await assignPillow({ placements: ANSWERED_BY_STAFF })).status).toBe(200);
      expect((await accept()).status).toBe(200);
      const snapshot = goodsLines(orders()[0].id)[0].customization_snapshot as {
        filling_template_id: number;
        filling_placements: Row[];
        build_lines: Row[];
      };
      expect(R(ANCHOR).filling_template_id).toBe(7);
      expect(snapshot.filling_placements.find((p) => p.item_id === NECK)!.made_of_item_id).toBe(11);
      expect(snapshot.build_lines.find((l) => l.item_id === NECK)!.made_of_item_id).toBe(11);
    });

    it("charges the same whichever filling is chosen", async () => {
      const finals: unknown[] = [];
      for (const filling of [NECK_FILLING, 11]) {
        seed();
        f.rows("items").push({ id: NECK, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories", price_family: null });
        f.rows("item_prices").push({ item_id: NECK, msrp: 38, cost_price: 9 });
        f.rows("inventory_balances").push({ item_id: NECK, on_hand: 5 });
        f.rows("item_prices").find((p) => p.item_id === 11)!.msrp = 99;
        f.resetStripe();
        await heldAndPaid({ skip: true });
        const res = await assignPillow({ placements: [at("left", 1, 10), at("center", 1, NECK, filling)] });
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        finals.push(R(ANCHOR).final_amount);
        expect((await accept()).status).toBe(200);
        finals.push(orders()[0].total);
      }
      expect(finals).toEqual([PILLOW_QUOTE, PILLOW_QUOTE, PILLOW_QUOTE, PILLOW_QUOTE]);
    });

    it("Save assignment without a layout is refused for a recipe holding a neck support, and works for one without", async () => {
      await heldAndPaid({ skip: true });
      f.rows("bom_template_lines").push({ template_id: 7, item_id: NECK, quantity: 1 });
      expect(await assignPillow()).toEqual(REFUSED);
      expect(await assignPillow({ placements: [] })).toEqual(REFUSED);
      expect(R(ANCHOR).status).toBe("held");
      f.rows("bom_template_lines").pop();
      const res = await assignPillow();
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    });

    it("Save assignment without a layout does not keep an unanswered layout saved before", async () => {
      await heldAndPaid({ skip: true });
      f.rows("result_filling_placements").push(...UNANSWERED.map((r) => ({ result_id: ANCHOR, ...r })));
      expect(await assignPillow()).toEqual(REFUSED);
      for (const r of f.rows("result_filling_placements")) if (r.item_id === NECK) r.made_of_item_id = 11;
      const res = await assignPillow();
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    });

    it("Reconfigure without a layout does not keep an unanswered neck support", async () => {
      await assignedBeforeTheChoice();
      expect(await reconfigure([])).toEqual(REFUSED);
      expect((await reconfigure(ANSWERED_BY_STAFF)).status).toBe(200);
      const kept = await reconfigure([]);
      expect(kept.status, JSON.stringify(kept.body)).toBe(200);
      expect(saved(ANCHOR)).toEqual([[11, null], [NECK, 11]]);
    });

    it("a shopper's own hold is asked nothing, though the recipe holds an unanswered neck support", async () => {
      recipe(UNANSWERED);
      const res = await holdSkip();
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(sessionsCreated()).toHaveLength(1);
      expect(saved(ANCHOR)).toEqual([]);
    });

    it("a shopper cannot send a staff mix at all, answered or not", async () => {
      for (const placements of [UNANSWERED, MIX]) {
        expect((await holdSkip({ assistFilling: { placements, templateId: null } })).status).toBe(401);
      }
    });

    it("a shopper finishes a pillow Staff set up earlier with no choice", async () => {
      Object.assign(R(ANCHOR), {
        status: "assigned",
        source: "staff_assisted",
        assigned_size: "M",
        assigned_tier: "premium",
        filling_template_id: 7,
        preference_lines: [],
        addon_lines: [],
        shipping_address: null,
        currency: "SGD",
      });
      f.rows("result_filling_placements").push(...UNANSWERED.map((r) => ({ result_id: ANCHOR, ...r })));
      const { preferenceLines, shippingMethodId, shippingAddress } = pillowHold();
      const res = await call(
        finishRoute.POST(
          new Request(
            `${BASE}/api/results/${ANCHOR}/finish`,
            json({ token: TOKEN, preferenceLines, addonLines: [], shippingMethodId, shippingAddress }),
          ),
          params(ANCHOR),
        ),
      );
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(saved(ANCHOR)).toEqual([[11, null], [NECK, null]]);
    });

    it("MONEY: a Result assigned earlier with no choice is still paid by a Balance payment, and its Order made", async () => {
      await heldAndPaid({ skip: true });
      h.pillowBase = 350;
      expect((await assignPillow({ placements: MIX })).status).toBe(200);
      forgetChoice();
      const first = await accept();
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      expect(first.body).toMatchObject({ needsTopUp: true });
      const topup = f.completeCheckout(String(first.body.sessionId));
      await webhook(f.sessionEvent(topup));
      const paid = await accept(ANCHOR, { topupSessionId: topup.id });
      expect(paid.status, JSON.stringify(paid.body)).toBe(200);
      expect(orders()).toHaveLength(1);
      expect(saved(ANCHOR)).toEqual([[11, null], [NECK, null]]);
    });

    it("the shortage names the filling and its size", async () => {
      Object.assign(f.rows("items").find((i) => i.id === NECK_FILLING)!, { name: "6D+ (Premium)", subtype: "6D+", size: "S" });
      f.rows("inventory_balances").find((b) => b.item_id === NECK_FILLING)!.on_hand = 0;
      await heldAndPaid({ skip: true });
      const short = await assignPillow({ placements: MIX });
      expect(short.status).toBe(409);
      expect(short.body.error).toBe("Insufficient stock to assign: 6D+ S: need 1, have 0");
      expect((await assignPillow({ placements: ANSWERED_BY_STAFF })).status).toBe(200);
      const changed = await reconfigure(MIX);
      expect(changed.status).toBe(409);
      expect(changed.body.error).toBe("Not enough stock for this build: 6D+ S: need 1, have 0");
    });
  });

  it.each([
    ["an Item that does not exist", 9999, /Unknown item_id: 9999/],
    ["a cover", 1, /must be made of a filling/],
  ])("assign, Save mix, Reconfigure and hold refuse one made of %s", async (_name, madeOfId, error) => {
    const bad = [at("center", 1, NECK, madeOfId)];
    const mix = await post(fillingMixRoute, "filling-mix", { tier: "premium", placements: bad });
    const held = await asStaff(() => holdSkip({ assistFilling: { placements: bad, templateId: null } }));
    expect((await holdSkip()).status).toBe(200);
    const assigned = await assignPillow({ placements: bad });
    const reconfigured = await reconfigure(bad);
    for (const res of [mix, held, assigned, reconfigured]) {
      expect(res.status).toBe(400);
      expect(String(res.body.error)).toMatch(error);
    }
    expect(saved(ANCHOR)).toEqual([]);
  });

  it("Order again copies a recorded answer, and leaves a missing one missing", async () => {
    await heldAndPaid({ skip: true });
    expect((await assignPillow({ placements: [...MIX, at("center", 2, NECK, 11)] })).status).toBe(200);
    f.rows("result_filling_placements").find((r) => r.result_id === ANCHOR && r.slot === 2)!.made_of_item_id = null;
    R(ANCHOR).status = "expired";
    const again = await reorderResult(f.fakeAdmin as never, R(ANCHOR) as never);
    if (!again.ok) throw new Error(again.error);
    expect(saved(again.resultId)).toEqual([[11, null], [NECK, NECK_FILLING], [NECK, null]]);
  });
});

describe("The Cervical Neck Support is not sold as an Add-on", () => {
  const NECK = 62;
  const EAR = 41;
  const NO_LONGER = "The Cervical Neck Support is no longer sold on its own. Remove it to continue.";
  const neckLine = [{ item_id: NECK, quantity: 1 }];
  const earLine = [{ item_id: EAR, quantity: 1 }];
  const placed = [
    { section: "center", sub_section: "front", slot: 1, item_id: NECK, made_of_item_id: 10 },
    { section: "center", sub_section: "middle", slot: 1, item_id: 10 },
  ];

  beforeEach(() => {
    for (const [id, name, msrp] of [
      [NECK, "Cervical Neck Support", 49],
      [EAR, "Ear Comfort Pad", 39],
    ] as const) {
      f.rows("items").push({ id, name, subtype: null, category: "accessories", price_family: null });
      f.rows("item_prices").push({ item_id: id, msrp, cost_price: 10 });
      f.rows("inventory_balances").push({ item_id: id, on_hand: 100 });
    }
  });

  const finishAssisted = (addonLines: Row[]) => {
    Object.assign(R(ANCHOR), {
      status: "assigned",
      source: "staff_assisted",
      assigned_size: "M",
      assigned_tier: "premium",
      filling_template_id: 7,
      preference_lines: [],
      addon_lines: [],
      shipping_address: null,
      currency: "SGD",
    });
    const { preferenceLines, shippingMethodId, shippingAddress } = pillowHold();
    return call(
      finishRoute.POST(
        new Request(
          `${BASE}/api/results/${ANCHOR}/finish`,
          json({ token: TOKEN, preferenceLines, addonLines, shippingMethodId, shippingAddress }),
        ),
        params(ANCHOR),
      ),
    );
  };

  const reconfigure = (addonLines: Row[]) =>
    asStaff(() =>
      call(
        reconfigureRoute.POST(
          new Request(
            `${BASE}/api/results/${ANCHOR}/reconfigure`,
            json({
              assignedSize: "M",
              assignedTier: "premium",
              preferenceLines: pillowHold().preferenceLines,
              addonLines,
            }),
          ),
          params(ANCHOR),
        ),
      ),
    );

  it("hold refuses it from a shopper and from Staff, on the pillow and on its Mbolster, and still takes an Ear Comfort Pad", async () => {
    const tries = [
      () => holdSkip({ addonLines: neckLine }),
      () => asStaff(() => holdSkip({ addonLines: neckLine })),
      () => holdPair({}, { addonLines: neckLine }),
      () => asStaff(() => holdPair({}, { addonLines: neckLine })),
    ];
    for (const attempt of tries) {
      const res = await attempt();
      expect(res).toEqual({ status: 400, body: { error: NO_LONGER } });
    }
    expect(sessionsCreated()).toHaveLength(0);
    expect(R(ANCHOR).status).toBeNull();

    const ear = await holdSkip({ addonLines: earLine });
    expect(ear.status, JSON.stringify(ear.body)).toBe(200);
    expect(R(ANCHOR).addon_lines).toEqual(earLine);
  });

  it("finish refuses it and saves nothing, and still takes an Ear Comfort Pad", async () => {
    expect(await finishAssisted(neckLine)).toEqual({ status: 400, body: { error: NO_LONGER } });
    expect(R(ANCHOR).addon_lines).toEqual([]);

    const ear = await finishAssisted(earLine);
    expect(ear.status, JSON.stringify(ear.body)).toBe(200);
    expect(R(ANCHOR).addon_lines).toEqual(earLine);
  });

  it("reconfigure refuses it from Staff and saves nothing, and still takes an Ear Comfort Pad", async () => {
    await heldAndPaid({ skip: true });
    expect((await assignPillow()).status).toBe(200);

    expect(await reconfigure(neckLine)).toEqual({ status: 400, body: { error: NO_LONGER } });
    expect(R(ANCHOR)).toMatchObject({ addon_lines: [], final_amount: PILLOW_QUOTE });

    const ear = await reconfigure(earLine);
    expect(ear.status, JSON.stringify(ear.body)).toBe(200);
    expect(R(ANCHOR).addon_lines).toEqual(earLine);
  });

  it("a neck support placed inside a Premium pillow still passes hold and assign, at the pillow's own price", async () => {
    const held = await asStaff(() => holdSkip({ assistFilling: { placements: placed } }));
    expect(held.status, JSON.stringify(held.body)).toBe(200);
    const assigned = await assignPillow({ placements: placed });
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
    expect(f.rows("result_filling_placements").filter((p) => p.result_id === ANCHOR && p.item_id === NECK)).toHaveLength(1);
    expect(R(ANCHOR).final_amount).toBe(PILLOW_QUOTE);
  });

  it("MONEY: reordering a Result that had one leaves it out, at the lower total, and keeps its other Add-ons", async () => {
    await heldAndPaid({ skip: true });
    expect((await assignPillow()).status).toBe(200);
    const paid = PILLOW_QUOTE + (49 + 39) * 1.09;
    Object.assign(R(ANCHOR), { status: "expired", addon_lines: [...neckLine, ...earLine], final_amount: paid });

    const out = await reorderResult(f.fakeAdmin as never, R(ANCHOR) as never);
    if (!out.ok) throw new Error(out.error);
    expect(R(out.resultId).addon_lines).toEqual(earLine);
    expect(out).toMatchObject({ previousTotal: paid, priceChanged: true });
    expect(out.total).toBeCloseTo(PILLOW_QUOTE + 39 * 1.09, 2);
    expect(R(out.resultId).final_amount).toBe(out.total);
    expect(R(ANCHOR).addon_lines).toEqual([...neckLine, ...earLine]);
  });

  it("a past Result holding one still shows its name and price to the customer and to Staff", async () => {
    await heldAndPaid({ skip: true });
    expect((await assignPillow()).status).toBe(200);
    Object.assign(R(ANCHOR), { status: "accepted", addon_lines: neckLine, final_amount: PILLOW_QUOTE + 49 * 1.09 });

    const mine = await status(ANCHOR);
    expect(mine.status).toBe(200);
    expect(JSON.stringify(mine.body)).toContain("Cervical Neck Support ×1");
    expect(JSON.stringify(mine.body)).toContain(`"subtotal":349`);

    const staff = await asStaff(() =>
      call(responsesRoute.GET(new Request(`${BASE}/api/mp-config/responses/${ANCHOR}`) as never, params(ANCHOR))),
    );
    expect(staff.body.addons).toEqual([{ item_id: NECK, name: "Cervical Neck Support", quantity: 1, amount: 49, net: 49, discount: null }]);
  });

  it("MONEY: a reorder makes nothing when it cannot read which Add-ons are neck supports", async () => {
    await heldAndPaid({ skip: true });
    Object.assign(R(ANCHOR), { status: "expired", addon_lines: neckLine, final_amount: 400 });
    f.db.faults.push({ table: "items", op: "select", error: { message: "statement timeout", code: "57014" } });
    const before = f.rows("mp_config_responses").length;
    expect((await reorderResult(f.fakeAdmin as never, R(ANCHOR) as never)).ok).toBe(false);
    expect(f.rows("mp_config_responses")).toHaveLength(before);
  });
});
