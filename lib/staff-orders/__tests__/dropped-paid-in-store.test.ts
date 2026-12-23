import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { whyNotPendingPoints } from "@/lib/points/__tests__/earns-points";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Array<Record<string, unknown>>>,
  perms: ["results", "results-edit", "orders", "orders-edit"] as string[],
  emails: vi.fn(),
  stats: vi.fn(),
  coupon: vi.fn(),
  sleepers: vi.fn(),
  labels: vi.fn(),
  audit: vi.fn(),
  invoice: vi.fn(),
  broken: null as null | ((table: string, patch: Record<string, unknown>) => boolean),
  unreadable: null as null | ((table: string, columns: string) => boolean),
  intents: new Map<string, Record<string, unknown>>(),
  retrieved: [] as string[],
}));

vi.mock("@/lib/supabase/server", async () => {
  const { staffOrderAdmin } = await import("./harness");
  return {
    supabaseAdmin: () => {
      const base = staffOrderAdmin(h.db as FakeDb) as unknown as {
        from: (t: string) => Record<string, (...a: unknown[]) => unknown>;
        rpc: (fn: string, args?: Record<string, unknown>) => Promise<unknown>;
      };
      return {
        ...base,
        rpc: async (fn: string, args?: Record<string, unknown>) =>
          fn === "deduct_order_stock" ? base.rpc(fn, args) : { data: false, error: null },
        from(table: string) {
          const q = base.from(table);
          const update = q.update.bind(q);
          const read = q.select.bind(q);
          let writing = false;
          const failed = () => {
            const failing: Record<string, unknown> = {};
            for (const m of ["select", "eq", "neq", "is", "in"]) failing[m] = () => failing;
            failing.then = (resolve: (v: unknown) => unknown) =>
              Promise.resolve({ data: null, error: { message: "connection reset" } }).then(resolve);
            return failing;
          };
          q.update = (patch: unknown) => {
            writing = true;
            return h.broken?.(table, patch as Record<string, unknown>) ? failed() : update(patch);
          };
          q.select = (columns: unknown) =>
            !writing && h.unreadable?.(table, String(columns)) ? failed() : read(columns);
          return q;
        },
      };
    },
  };
});
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async (permission: string) =>
    h.perms.includes(permission) ? null : new Response(JSON.stringify({ error: "You don't have permission to do this" }), { status: 403 }),
  adminCanSeeCost: async () => false,
  getAdminContext: async () => ({
    userId: "staff-user",
    email: "staff@mpillow.test",
    memberId: "member-1",
    permissions: new Set(h.perms),
  }),
}));
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    checkout: { sessions: { retrieve: async (id: string) => ({ id, status: "expired" }), expire: async () => ({}) } },
    paymentIntents: {
      retrieve: async (id: string) => {
        h.retrieved.push(id);
        const intent = h.intents.get(id);
        if (!intent) throw new Error(`No such payment_intent: ${id}`);
        return intent;
      },
    },
  }),
}));
vi.mock("@/lib/results/composed-sellable", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/composed-sellable")>()),
  loadComposedSellable: async (_admin: unknown, key: { productType: string }) =>
    key.productType === "pillow"
      ? {
          ok: true,
          sellable: {
            bomLines: [
              { item_id: 11, quantity: 1, category: "pillow_protector" },
              { item_id: 21, quantity: 1, category: "cover" },
              { item_id: 31, quantity: 1, category: "case" },
            ],
            msrpByFamily: { "": 300 },
            defaultCover: { item_id: 21, msrp: 20 },
            defaultCase: { item_id: 31, msrp: 30 },
            caseOptions: [],
            coverOptions: [],
            currency: "SGD",
          },
        }
      : {
          ok: true,
          sellable: {
            bomLines: [{ item_id: 33, quantity: 1, category: "bolster_case" }],
            msrpByFamily: { "": 120 },
            defaultCover: null,
            defaultCase: { item_id: 33, msrp: 15 },
            caseOptions: [],
            coverOptions: [],
            currency: "SGD",
          },
        },
}));
vi.mock("@/lib/pricing/service-lines", async (orig) => ({
  ...(await orig<typeof import("@/lib/pricing/service-lines")>()),
  loadResultServiceLines: async (_admin: unknown, row: { product_type: string; measured_by_type: string | null }) =>
    row.product_type === "pillow" && row.measured_by_type === "staff"
      ? [{ key: "measurement_premium", label: "Measurement", msrp: 40, costPrice: 5 }]
      : [],
}));
vi.mock("@/lib/ecommerce/tax", async (orig) => {
  const real = await orig<typeof import("@/lib/ecommerce/tax")>();
  return { ...real, resolveTaxRuleForRegion: async () => real.SG_GST_RULE };
});
vi.mock("@/lib/ecommerce/customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/ecommerce/customers")>()),
  updateCustomerStats: h.stats,
}));
vi.mock("@/lib/ecommerce/discounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/ecommerce/discounts")>()),
  incrementCouponUsage: h.coupon,
}));
vi.mock("@/lib/customer-pillow/result-sleepers", async (orig) => ({
  ...(await orig<typeof import("@/lib/customer-pillow/result-sleepers")>()),
  writeResultSleepers: h.sleepers,
}));
vi.mock("@/lib/commissions/ledger", () => ({ createHeldCommissionsForOrder: vi.fn(async () => false), voidCommissionsForOrder: vi.fn() }));
vi.mock("@/lib/milestones/ledger", () => ({ applyMilestoneProgress: vi.fn() }));
vi.mock("@/lib/email/partner", () => ({ sendReferralEarnedEmail: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendOrderConfirmedEmails: h.emails, sendRefundEmail: vi.fn(), getEmailTransport: vi.fn() }));
vi.mock("@/lib/shipping/schedule-labels", () => ({ scheduleAutoLabel: h.labels, scheduleLabelCancel: vi.fn() }));
vi.mock("@/lib/invoice/index", () => ({ invoiceAttachment: h.invoice }));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.audit }));
vi.mock("@/lib/locations", () => ({
  getLocation: async (id: string) =>
    id === "studio-1"
      ? { id, name: "Mpillow Studio", type: "own", address: "1 Studio Rd", postalCode: "111111" }
      : id === "studio-2"
        ? { id, name: "Mpillow East", type: "own", address: "2 East Rd", postalCode: "222222" }
        : id === "partner-1"
          ? { id, name: "A Clinic", type: "partner", address: "3 Clinic Rd", postalCode: "333333" }
          : null,
  readCollectStudios: async () => [
    { id: "studio-1", name: "Mpillow Studio", address: "1 Studio Rd" },
    { id: "studio-2", name: "Mpillow East", address: "2 East Rd" },
  ],
}));

const { GET, POST } = await import("@/app/api/results/[id]/paid-in-store/route");
const { attachHoldPaymentIntent } = await import("@/lib/authorization-hold");
const { isAwaitingCard } = await import("@/lib/results/awaiting-card");
const { createOrderFromResult, planOrderFromResult } = await import("@/lib/staff-orders/from-result");
const { supabaseAdmin } = await import("@/lib/supabase/server");
const { bucketFor, resultStage } = await import("@/lib/results/result-stage");
const { PAID_IN_STORE_REFUSAL } = await import("@/lib/results/paid-in-store-rules");
const { HOLD_REFUSAL } = await import("@/lib/staff-orders/dropped-paid-in-store");

const PILLOW = "a1a1a1a1-0000-4000-8000-000000000001";
const COMPANION = "c3c3c3c3-0000-4000-8000-000000000003";
const BUYER = "d4d4d4d4-0000-4000-8000-000000000004";
const MADE_AT = "2026-12-02T06:30:00.000Z";
const LINK_DROPPED_AT = "2026-12-02T06:45:00.000Z";

const ITEMS = [
  { id: 11, name: "Waterproof Inner", subtype: null, category: "pillow_protector", price_family: null },
  { id: 21, name: "Cotton Cover", subtype: null, category: "cover", price_family: null },
  { id: 22, name: "Silk Cover", subtype: null, category: "cover", price_family: null },
  { id: 31, name: "Pillow Case", subtype: null, category: "case", price_family: null },
  { id: 33, name: "Bolster Case", subtype: null, category: "bolster_case", price_family: null },
  { id: 41, name: "Travel Pouch", subtype: null, category: "accessories", price_family: null },
  { id: 55, name: "6D", subtype: null, category: "filling", price_family: null },
  { id: 61, name: "Ear Comfort Pad", subtype: null, category: "accessories", price_family: null },
];
const MSRP: Record<number, number> = { 11: 40, 21: 20, 22: 35, 31: 30, 33: 15, 41: 25, 55: 12, 61: 60 };

const ADDRESS = { recipient: "Ada", line1: "1 Road", city: "Singapore", postal_code: "123456", country: "SG" };

function droppedPillow(extra: Row = {}): Row {
  return {
    id: PILLOW,
    created_at: MADE_AT,
    updated_at: MADE_AT,
    status: "held",
    source: "manual",
    product_type: "pillow",
    suggested_size: "M",
    suggested_tier: "premium",
    suggested_length: null,
    assigned_size: "M",
    assigned_tier: "premium",
    assigned_length: null,
    assigned_at: LINK_DROPPED_AT,
    filling_template_id: null,
    preference_lines: [
      { item_id: 22, quantity: 1, category: "cover" },
      { item_id: 31, quantity: 1, category: "case" },
    ],
    addon_lines: [{ item_id: 41, quantity: 1 }],
    shipping_method: "standard",
    shipping_address: ADDRESS,
    shipping_rate: null,
    currency: "SGD",
    measured_by_type: "staff",
    coupon_terms: { discount_type: "percentage", discount_value: 10, max_discount: null },
    coupon_id: "coupon-10",
    coupon_code: "TEN",
    paired_build_id: null,
    payment_intent_id: null,
    authorized_amount: null,
    topup_paid_at: null,
    order_id: null,
    customer_id: BUYER,
    customer_email: "ada@example.com",
    customer_phone: "+6591234567",
    attribution_source: null,
    partner_id: null,
    ref_code: null,
    partner_commission: null,
    location_id: "studio-2",
    is_pre_order: false,
    data: { name: "Ada" },
    ...extra,
  };
}

function droppedBolster(id: string, extra: Row = {}): Row {
  return {
    ...droppedPillow(),
    id,
    product_type: "bolster",
    suggested_size: null,
    suggested_tier: null,
    suggested_length: "medium",
    assigned_size: null,
    assigned_tier: null,
    assigned_length: "medium",
    preference_lines: [{ item_id: 33, quantity: 1, category: "case" }],
    addon_lines: [],
    coupon_terms: null,
    coupon_id: null,
    coupon_code: null,
    measured_by_type: "by_user",
    ...extra,
  };
}

function seed(results: Row[], placements = true) {
  h.db = {
    mp_config_responses: results,
    result_filling_placements: placements
      ? [
          { result_id: PILLOW, section: "center", sub_section: "front", slot: 1, item_id: 55, row_index: null, offset_x_mm: null, offset_y_mm: null },
          { result_id: PILLOW, section: "left", sub_section: "front", slot: 1, item_id: 61, row_index: null, offset_x_mm: null, offset_y_mm: null },
        ]
      : [],
    result_bolster_filling_placements: results
      .filter((r) => r.product_type === "bolster")
      .map((r) => ({ result_id: r.id, slot: 1, item_id: 55 })),
    items: ITEMS,
    item_prices: ITEMS.map((i) => ({ item_id: i.id, msrp: MSRP[i.id], cost_price: 2 })),
    inventory_balances: ITEMS.map((i) => ({ item_id: i.id, on_hand: 50 })),
    shipping_methods: [{ id: "ship-1", slug: "standard", base_rate: 8, free_above: null, is_active: true }],
    customers: [{ id: BUYER, email: "ada@example.com", phone: null, locale: "en-SG" }],
    orders: [],
    order_items: [],
    order_payment_links: [],
    order_payments: [],
    order_timeline: [],
    inventory_transactions: [],
    stripe_webhook_failures: [],
    carts: [],
    bom_templates: [],
  };
}

const result = (id: string) => h.db.mp_config_responses.find((r) => r.id === id)!;
const onlyOrder = () => {
  expect(h.db.orders).toHaveLength(1);
  return h.db.orders[0]!;
};

const quote = (id = PILLOW) => GET(new Request(`https://x.test/api/results/${id}/paid-in-store`), { params: Promise.resolve({ id }) });

const CASH = { kind: "outside", method: "cash", note: "Receipt 0042" };
const PILLOW_TOTAL = 436;

const record = (body: Row = {}, id = PILLOW) =>
  POST(
    new Request(`https://x.test/api/results/${id}/paid-in-store`, {
      method: "POST",
      body: JSON.stringify({ studioId: "studio-1", paid: CASH, sendReceipt: true, total: PILLOW_TOTAL, ...body }),
    }),
    { params: Promise.resolve({ id }) },
  );

const stripeRetrieves = () => [...h.retrieved];
const quotedTotal = async (id = PILLOW) => ((await (await quote(id)).json()) as { total: number }).total;

const PAID_ON_STRIPE = 1_796_200_000;

function stripeIntent(id: string, amount: number, over: Row = {}) {
  h.intents.set(id, {
    id,
    status: "succeeded",
    currency: "sgd",
    amount_received: Math.round(amount * 100),
    created: PAID_ON_STRIPE,
    capture_method: "automatic",
    metadata: {},
    latest_charge: {
      id: `ch_${id}`,
      created: PAID_ON_STRIPE,
      captured: true,
      refunded: false,
      amount_refunded: 0,
      disputed: false,
      balance_transaction: null,
    },
    ...over,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.intents.clear();
  h.retrieved.length = 0;
  h.broken = null;
  h.unreadable = null;
  h.perms = ["results", "results-edit", "orders", "orders-edit"];
  h.coupon.mockResolvedValue(true);
  h.stats.mockResolvedValue(undefined);
});

describe("a pillow saved before the filling of a Neck support was asked", () => {
  it("is still priced and marked paid, and its Order records no choice", async () => {
    seed([droppedPillow()]);
    h.db.items = [...ITEMS, { id: 62, name: "Cervical Neck Support", subtype: null, category: "accessories", price_family: null }];
    h.db.item_prices.push({ item_id: 62, msrp: 49, cost_price: 9 });
    h.db.result_filling_placements.push({
      result_id: PILLOW, section: "center", sub_section: "middle", slot: 1, item_id: 62, row_index: null, offset_x_mm: null, offset_y_mm: null, made_of_item_id: null,
    });
    const res = await record({ total: await quotedTotal() });
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
    const line = h.db.order_items.find((i) => i.order_id === onlyOrder().id && i.customization_snapshot)!;
    const { filling_placements } = line.customization_snapshot as { filling_placements: Row[] };
    expect(filling_placements.find((p) => p.item_id === 62)!.made_of_item_id ?? null).toBeNull();
  });
});

describe("recording a Did not pay Result as paid in store", () => {
  it("makes one paid, Self-collect Order dated when the customisation was made, handed over, with no label", async () => {
    seed([droppedPillow()]);
    const res = await record();
    expect(res.status).toBe(200);
    const body = await res.json();
    const order = onlyOrder();
    expect(body).toMatchObject({ ok: true, orderId: order.id, total: 436, paidAt: MADE_AT, method: "cash" });
    expect(order).toMatchObject({
      status: "delivered",
      paid_at: MADE_AT,
      delivered_at: MADE_AT,
      payment_method: "cash",
      shipping_amount: 0,
      total: 436,
      hand_over_on_payment: true,
      customer_id: BUYER,
      email: "ada@example.com",
    });
    expect(order.shipping_address).toMatchObject({ line1: "1 Studio Rd", collect_location: { id: "studio-1", name: "Mpillow Studio" } });
    expect(h.labels).not.toHaveBeenCalled();
    expect(h.db.order_payments).toEqual([
      expect.objectContaining({ type: "charge", amount: 436, stripe_object_id: null, occurred_at: MADE_AT }),
    ]);
    expect(result(PILLOW)).toMatchObject({ status: "captured", order_id: order.id, shipping_method: null, shipping_rate: null });
    expect(result(PILLOW).shipping_address).toMatchObject({ collect_location: { id: "studio-1" } });
    expect(order.inventory_deducted_at).toBeTruthy();
    expect(order.needs_attention ?? false).toBe(false);
    expect(h.coupon).toHaveBeenCalledWith("coupon-10");
    expect(h.emails).toHaveBeenCalledTimes(1);
    expect(whyNotPendingPoints(order, BUYER)).toEqual([]);
    expect(h.db.order_timeline.find((t) => t.event_type === "order_created")?.metadata).toMatchObject({
      source: "dropped_result_paid_in_store",
      result_id: PILLOW,
    });
    expect(h.audit.mock.calls.map((c) => (c[0] as { action: string }).action)).toEqual([
      "order.staff_create_from_result",
      "order.mark_paid",
    ]);
  });

  it("is recorded at the same price when the stock counts cannot be read, since it is already paid", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    seed([droppedPillow()]);
    h.unreadable = (table) => table === "inventory_balances";
    const res = await record();
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
    expect(onlyOrder()).toMatchObject({ status: "delivered", total: PILLOW_TOTAL });
    logged.mockRestore();
  });

  it("sends no email when Staff tick Don't email a receipt, and settles the rest", async () => {
    seed([droppedPillow()]);
    expect((await record({ sendReceipt: false })).status).toBe(200);
    expect(h.emails).not.toHaveBeenCalled();
    expect(onlyOrder()).toMatchObject({ status: "delivered", paid_at: MADE_AT });
    expect(h.db.order_timeline.map((t) => t.event_type)).toContain("receipt_not_sent");
  });

  it("a Pre-order is confirmed, not handed over, and still never shipped", async () => {
    seed([droppedPillow({ is_pre_order: true })]);
    expect((await record()).status).toBe(200);
    expect(onlyOrder()).toMatchObject({ status: "confirmed", hand_over_on_payment: false, shipping_amount: 0 });
    expect(onlyOrder().delivered_at ?? null).toBeNull();
    expect(onlyOrder().shipping_address).toMatchObject({ collect_location: { id: "studio-1" } });
  });

  it("a Stripe payment for the right amount is recorded at Stripe's time", async () => {
    seed([droppedPillow()]);
    stripeIntent("pi_right", PILLOW_TOTAL);
    const res = await record({ paid: { kind: "stripe", payment_intent_id: "pi_right" } });
    expect(res.status).toBe(200);
    expect(onlyOrder()).toMatchObject({
      status: "delivered",
      payment_method: "stripe",
      payment_reference: "pi_right",
      paid_at: new Date(PAID_ON_STRIPE * 1000).toISOString(),
    });
  });

  it("a Paired build is one Order carrying both builds", async () => {
    seed([droppedPillow({ paired_build_id: PILLOW }), droppedBolster(COMPANION, { paired_build_id: PILLOW })]);
    const total = await quotedTotal(COMPANION);
    expect(total).toBeGreaterThan(PILLOW_TOTAL);
    const body = await (await record({ total }, COMPANION)).json();
    const order = onlyOrder();
    expect(body).toMatchObject({ ok: true, resultIds: [PILLOW, COMPANION] });
    const builds = h.db.order_items.filter((i) => i.order_id === order.id && i.kind !== "service");
    expect(builds.map((b) => (b.customization_snapshot as { result_id: string }).result_id)).toEqual([PILLOW, COMPANION]);
    for (const id of [PILLOW, COMPANION]) expect(result(id)).toMatchObject({ status: "captured", order_id: order.id });
  });

  it("a Paired build whose other build has ended is recorded on its own, as the Results list shows it", async () => {
    seed([
      droppedPillow({ paired_build_id: PILLOW }),
      droppedBolster(COMPANION, { paired_build_id: PILLOW, status: "declined", payment_intent_id: "pi_gone" }),
    ]);
    const body = await (await record()).json();
    expect(body).toMatchObject({ ok: true, resultIds: [PILLOW], total: PILLOW_TOTAL });
    expect(result(COMPANION)).toMatchObject({ status: "declined", order_id: null });
  });

  it("asked for by the build that has ended, refuses rather than recording the other", async () => {
    seed([
      droppedPillow({ paired_build_id: PILLOW }),
      droppedBolster(COMPANION, { paired_build_id: PILLOW, status: "declined", payment_intent_id: "pi_gone" }),
    ]);
    const res = await record({}, COMPANION);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This Mbolster has ended but its Mpillow has not. Record the Mpillow, which is recorded on its own.");
    expect((await quote(COMPANION)).status).toBe(409);
    expect(h.db.orders).toEqual([]);
  });

  it("pressed twice at once, makes one Order", async () => {
    seed([droppedPillow()]);
    const [a, b] = await Promise.all([record(), record()]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    onlyOrder();
    expect(h.db.order_payments).toHaveLength(1);
  });

  it("an Order made and not marked paid is left for Mark as paid, and its id comes back", async () => {
    seed([droppedPillow()]);
    h.broken = (table, patch) => table === "orders" && patch.status === "confirmed";
    const res = await record();
    const body = await res.json();
    const order = onlyOrder();
    expect(res.status).toBe(500);
    expect(body).toMatchObject({ orderId: order.id, orderNumber: order.order_number });
    expect(body.error).toContain("was made but not marked paid");
    expect(order).toMatchObject({ status: "pending" });
    expect(order.paid_at ?? null).toBeNull();
    const row = result(PILLOW) as Parameters<typeof resultStage>[0] & Row;
    expect(row).toMatchObject({ status: "awaiting_payment", order_id: order.id });
    expect(bucketFor({ ...row, ...resultStage(row), order: { status: "pending", paid_at: null } })).toBe("to_do");
    expect(h.audit.mock.calls.map((c) => (c[0] as { action: string }).action)).toEqual(["order.staff_create_from_result"]);
    expect((await record()).status).toBe(409);
    onlyOrder();
  });

  it("if a pair's second build fails to fill in, the first gets back its delivery and still reads Did not pay", async () => {
    seed([droppedPillow({ paired_build_id: PILLOW }), droppedBolster(COMPANION, { paired_build_id: PILLOW })]);
    const total = await quotedTotal();
    let fills = 0;
    h.broken = (table, patch) => table === "mp_config_responses" && patch.final_amount != null && ++fills === 2;
    expect((await record({ total })).status).toBe(500);
    expect(fills).toBe(2);
    expect(result(COMPANION)).toMatchObject({ status: "held", order_id: null, assigned_at: LINK_DROPPED_AT });
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({
      status: "held",
      order_id: null,
      assigned_at: LINK_DROPPED_AT,
      shipping_method: "standard",
      shipping_address: ADDRESS,
    });
    const { paidInStoreReason } = await import("@/lib/results/paid-in-store-rules");
    expect(paidInStoreReason(result(PILLOW) as never)).toBe("did_not_pay");
  });
});

describe("recording a Saved, not bought Result as paid in store", () => {
  it("records it the same way", async () => {
    seed([droppedPillow({ assigned_at: null, assigned_size: null, assigned_tier: null, shipping_method: null, shipping_address: null })]);
    expect((await record()).status).toBe(200);
    expect(onlyOrder()).toMatchObject({ status: "delivered", paid_at: MADE_AT, total: 436 });
  });

  const staffSaved = () => droppedPillow({ assigned_at: null, assigned_size: "L", assigned_tier: "basic", final_amount: 300 });

  const finishedDraft = (extra: Row = {}) =>
    droppedPillow({
      assigned_at: null,
      suggested_size: null,
      suggested_tier: null,
      assigned_size: "L",
      assigned_tier: "basic",
      final_amount: 300,
      shipping_method: null,
      shipping_address: null,
      data: {},
      ...extra,
    });

  it("records a Draft Staff finished by hand with the build they saved, as Self-collect, dated at the Result, and moves it to Done", async () => {
    seed([finishedDraft()]);
    const total = await quotedTotal();
    const res = await record({ total });
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
    expect(onlyOrder()).toMatchObject({ status: "delivered", paid_at: MADE_AT, total });
    expect(result(PILLOW)).toMatchObject({ assigned_size: "L", assigned_tier: "basic" });
    const r = result(PILLOW);
    const facts = { ...r, order: { status: "delivered", delivered_at: null, paid_at: MADE_AT } } as never;
    expect(bucketFor({ ...resultStage(facts), ...(facts as object) } as never)).toBe("done");
  });

  it("refuses a Draft not yet finished, telling Staff to finish it first", async () => {
    seed([finishedDraft({ status: null, assigned_size: null, assigned_tier: null, final_amount: null })]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(
      "Finish customisation first: press Finish customisation… on Results and save its build, then record the payment.",
    );
    expect(h.db.orders).toEqual([]);
  });

  it("records a Paired build once its Draft companion is finished too, as one Order", async () => {
    const companion = (extra: Row) =>
      droppedBolster(COMPANION, { paired_build_id: PILLOW, assigned_at: null, final_amount: 135, ...extra });
    seed([finishedDraft({ paired_build_id: PILLOW }), companion({ status: null, assigned_length: null, final_amount: null })]);
    expect((await record()).status).toBe(409);
    expect(h.db.orders).toEqual([]);

    seed([finishedDraft({ paired_build_id: PILLOW }), companion({})]);
    expect((await record({ total: await quotedTotal() })).status).toBe(200);
    expect(onlyOrder()).toMatchObject({ status: "delivered" });
    expect(result(COMPANION).order_id).toBe(result(PILLOW).order_id);
  });

  it("records the build Staff saved on it, not the suggested one", async () => {
    seed([staffSaved()]);
    expect((await record()).status).toBe(200);
    onlyOrder();
    expect(result(PILLOW)).toMatchObject({ suggested_size: "M", assigned_size: "L", assigned_tier: "basic" });
  });

  it("MONEY: one reopened from a cancelled unpaid Order is recorded with that Order's build, which its layout was laid out for", async () => {
    seed([droppedPillow({ assigned_size: "L", assigned_tier: "basic", final_amount: null })]);
    expect((await record({ total: await quotedTotal() })).status).toBe(200);
    onlyOrder();
    expect(result(PILLOW)).toMatchObject({ suggested_size: "M", suggested_tier: "premium", assigned_size: "L", assigned_tier: "basic" });
  });

  it("if the fill fails, it gets its saved price back and still reads Saved, not bought", async () => {
    seed([staffSaved()]);
    h.broken = (table, patch) => table === "mp_config_responses" && "assigned_size" in patch && "authorized_amount" in patch;
    expect((await record()).status).toBe(500);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null, final_amount: 300, assigned_size: "L", assigned_at: null });
    const { paidInStoreReason } = await import("@/lib/results/paid-in-store-rules");
    expect(paidInStoreReason(result(PILLOW) as never)).toBe("saved_not_bought");
  });

  it("if the configurator's Pay fails after filling it in, the build Staff saved comes back with its price", async () => {
    seed([staffSaved()]);
    h.broken = (table, patch) => {
      if (table !== "mp_config_responses" || !("authorized_amount" in patch) || patch.final_amount == null) return false;
      Object.assign(result(PILLOW), patch);
      return true;
    };
    const made = await createOrderFromResult(supabaseAdmin(), PILLOW, { userId: "staff-user", email: "staff@mpillow.test" });
    expect(made).toMatchObject({ ok: false, status: 500 });
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null, final_amount: 300, assigned_size: "L", assigned_tier: "basic", assigned_at: null });
  });

  it("the configurator's Pay builds what the device shows, not a build saved earlier on the Results page", async () => {
    seed([staffSaved()]);
    const plan = await planOrderFromResult(supabaseAdmin(), PILLOW);
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.members[0]!.row).toMatchObject({ assigned_size: "M", assigned_tier: "premium" });
  });
});

describe("recording a Result left at the card step as paid in store", () => {
  const cardStep = (extra: Row = {}) =>
    droppedPillow({ source: "online_purchase", authorized_amount: 510, assigned_at: null, assigned_size: null, assigned_tier: null, ...extra });
  const lateCard = (pi: string) =>
    ({ id: "cs_late", status: "complete", payment_intent: pi, amount_total: 51000, currency: "sgd", metadata: { result_id: PILLOW } }) as never;

  it("quotes and records it at today's Costings price as Self-collect, and a card that arrives later is not attached", async () => {
    seed([cardStep()]);
    const res = await quote();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ reason: "card_step", total: PILLOW_TOTAL });

    expect((await record()).status).toBe(200);
    expect(onlyOrder()).toMatchObject({ status: "delivered", paid_at: MADE_AT, total: PILLOW_TOTAL });
    expect(result(PILLOW)).toMatchObject({ status: "captured", order_id: onlyOrder().id, payment_intent_id: null, authorized_amount: null });
    expect(isAwaitingCard(result(PILLOW) as never)).toBe(false);

    const attached = await attachHoldPaymentIntent(supabaseAdmin(), lateCard("pi_late"));
    expect(attached).toMatchObject({ ok: false, alreadyAttached: false });
    expect(result(PILLOW).payment_intent_id).toBeNull();
  });

  it("refuses once its card arrived, making nothing", async () => {
    seed([cardStep()]);
    expect(await attachHoldPaymentIntent(supabaseAdmin(), lateCard("pi_first"))).toMatchObject({ ok: true });
    const res = await record();
    expect(res.status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", payment_intent_id: "pi_first" });
  });

  it("a card that lands while the order is being made wins: the claim misses, and nothing is kept", async () => {
    seed([cardStep()]);
    h.broken = (table, patch) => {
      if (table === "mp_config_responses" && patch.order_id && result(PILLOW).payment_intent_id == null) {
        result(PILLOW).payment_intent_id = "pi_raced";
      }
      return false;
    };
    const res = await record();
    expect(res.status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null, payment_intent_id: "pi_raced", authorized_amount: 510 });
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("a Paired build with both builds at the card step is one Order, both builds captured", async () => {
    seed([cardStep({ paired_build_id: PILLOW }), droppedBolster(COMPANION, { paired_build_id: PILLOW, source: "online_purchase", authorized_amount: 60, assigned_at: null })]);
    const total = await quotedTotal();
    expect((await record({ total })).status).toBe(200);
    const order = onlyOrder();
    for (const id of [PILLOW, COMPANION]) {
      expect(result(id)).toMatchObject({ status: "captured", order_id: order.id, authorized_amount: null });
    }
  });

  it("a card cannot land on one build of a pair between the two builds' claims", async () => {
    seed([cardStep({ paired_build_id: PILLOW }), droppedBolster(COMPANION, { paired_build_id: PILLOW, source: "online_purchase", authorized_amount: 60, assigned_at: null })]);
    const total = await quotedTotal();
    const pair = () => [result(PILLOW), result(COMPANION)];
    h.broken = (table) => {
      const waiting = pair().filter((r) => r.status === "held" && r.payment_intent_id == null);
      if (table === "mp_config_responses" && waiting.length === 1) waiting[0]!.payment_intent_id = "pi_split";
      return false;
    };
    expect((await record({ total })).status).toBe(200);
    expect(pair().map((r) => [r.status, r.payment_intent_id])).toEqual([
      ["captured", null],
      ["captured", null],
    ]);
  });

  it("a card step started again with another amount before the claim is not recorded, and keeps its new amount", async () => {
    seed([cardStep()]);
    h.broken = (table, patch) => {
      if (table === "mp_config_responses" && patch.status === "awaiting_payment") result(PILLOW).authorized_amount = 520;
      return false;
    };
    expect((await record()).status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null, authorized_amount: 520, assigned_at: null });
  });

  it("if the pair's second build fails to fill in, the first gets its card-step amount back and still reads Left at the card step", async () => {
    seed([cardStep({ paired_build_id: PILLOW }), droppedBolster(COMPANION, { paired_build_id: PILLOW, source: "online_purchase", authorized_amount: 60, assigned_at: null })]);
    const total = await quotedTotal();
    let fills = 0;
    h.broken = (table, patch) => table === "mp_config_responses" && patch.final_amount != null && ++fills === 2;
    expect((await record({ total })).status).toBe(500);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null, authorized_amount: 510, shipping_address: ADDRESS });
    expect(result(COMPANION)).toMatchObject({ status: "held", order_id: null, authorized_amount: 60 });
    const { paidInStoreReason } = await import("@/lib/results/paid-in-store-rules");
    expect(paidInStoreReason(result(PILLOW) as never)).toBe("card_step");
  });

  it("a fill that was written but answered with an error is still given back in full", async () => {
    seed([cardStep()]);
    h.broken = (table, patch) => {
      if (table !== "mp_config_responses" || patch.final_amount == null) return false;
      Object.assign(result(PILLOW), patch);
      return true;
    };
    expect((await record()).status).toBe(500);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null, authorized_amount: 510, shipping_address: ADDRESS });
    const { paidInStoreReason } = await import("@/lib/results/paid-in-store-rules");
    expect(paidInStoreReason(result(PILLOW) as never)).toBe("card_step");
  });

  it("if its Order is cancelled unpaid later, it reads Did not pay and its card link stays shut", async () => {
    seed([cardStep()]);
    h.broken = (table, patch) => table === "orders" && patch.status === "confirmed";
    expect((await record()).status).toBe(500);
    Object.assign(result(PILLOW), { status: "held", order_id: null });
    const { paidInStoreReason } = await import("@/lib/results/paid-in-store-rules");
    expect(isAwaitingCard(result(PILLOW) as never)).toBe(false);
    expect(paidInStoreReason(result(PILLOW) as never)).toBe("did_not_pay");
  });

  it("is still refused by the configurator's own Pay in-store, which waits for the card", async () => {
    seed([cardStep()]);
    const plan = await planOrderFromResult(supabaseAdmin(), PILLOW);
    expect(plan).toMatchObject({ ok: false, status: 409, error: expect.stringContaining("A card hold was started") });
  });
});

describe("recording a Result whose hold expired with no card hold as paid in store", () => {
  const ranOut = (extra: Row = {}) =>
    droppedPillow({
      status: "expired",
      source: "online_purchase",
      authorized_amount: 510,
      assigned_at: null,
      assigned_size: null,
      assigned_tier: null,
      ...extra,
    });
  const bolsterRanOut = (extra: Row = {}) =>
    droppedBolster(COMPANION, { paired_build_id: PILLOW, status: "expired", source: "online_purchase", authorized_amount: 60, assigned_at: null, ...extra });
  const lateCard = (pi: string) =>
    ({ id: "cs_late", status: "complete", payment_intent: pi, amount_total: 51000, currency: "sgd", metadata: { result_id: PILLOW } }) as never;

  it("quotes and records it at today's Costings price as Self-collect, and a card that arrives later is not attached", async () => {
    seed([ranOut()]);
    const res = await quote();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ reason: "hold_expired", total: PILLOW_TOTAL, datedAt: MADE_AT });

    expect((await record()).status).toBe(200);
    expect(onlyOrder()).toMatchObject({ status: "delivered", paid_at: MADE_AT, total: PILLOW_TOTAL });
    expect(result(PILLOW)).toMatchObject({ status: "captured", order_id: onlyOrder().id, payment_intent_id: null, authorized_amount: null });

    const attached = await attachHoldPaymentIntent(supabaseAdmin(), lateCard("pi_late"));
    expect(attached).toMatchObject({ ok: false, alreadyAttached: false });
    expect(result(PILLOW).payment_intent_id).toBeNull();
  });

  it("a Paired build whose two builds ran out together is one Order, asked for by either build", async () => {
    for (const asked of [PILLOW, COMPANION]) {
      seed([ranOut({ paired_build_id: PILLOW }), bolsterRanOut()]);
      const total = await quotedTotal(asked);
      expect(total).toBeGreaterThan(PILLOW_TOTAL);
      const body = await (await record({ total }, asked)).json();
      expect(body).toMatchObject({ ok: true, resultIds: [PILLOW, COMPANION] });
      const order = onlyOrder();
      for (const id of [PILLOW, COMPANION]) expect(result(id)).toMatchObject({ status: "captured", order_id: order.id });
    }
  });

  it("a Paired build whose other build was cancelled is one Order carrying both, as the Results list shows them together", async () => {
    seed([ranOut({ paired_build_id: PILLOW }), bolsterRanOut({ status: "cancelled" })]);
    const total = await quotedTotal();
    expect(total).toBeGreaterThan(PILLOW_TOTAL);
    const body = await (await record({ total })).json();
    expect(body).toMatchObject({ ok: true, resultIds: [PILLOW, COMPANION] });
    for (const id of [PILLOW, COMPANION]) expect(result(id)).toMatchObject({ status: "captured", order_id: onlyOrder().id });
  });

  it("if the pair's second build fails to fill in, both go back to Hold expired with their card-step amounts", async () => {
    seed([ranOut({ paired_build_id: PILLOW }), bolsterRanOut()]);
    const total = await quotedTotal();
    let fills = 0;
    h.broken = (table, patch) => table === "mp_config_responses" && patch.final_amount != null && ++fills === 2;
    expect((await record({ total })).status).toBe(500);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "expired", order_id: null, authorized_amount: 510, assigned_at: null, shipping_address: ADDRESS });
    expect(result(COMPANION)).toMatchObject({ status: "expired", order_id: null, authorized_amount: 60, assigned_at: null });
    const { paidInStoreReason } = await import("@/lib/results/paid-in-store-rules");
    expect(paidInStoreReason(result(PILLOW) as never)).toBe("hold_expired");
  });

  it("one that changes while its order is being made is not claimed", async () => {
    seed([ranOut()]);
    h.broken = (table, patch) => {
      if (table === "mp_config_responses" && patch.order_id) result(PILLOW).status = "cancelled";
      return false;
    };
    expect((await record()).status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "cancelled", order_id: null });
  });

  it("refuses one whose balance was paid online, making nothing", async () => {
    seed([ranOut({ topup_paid_at: LINK_DROPPED_AT })]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(PAID_IN_STORE_REFUSAL.balancePaidAndEnded);
    expect((await quote()).status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "expired", order_id: null });
  });

  it("records one that never reached the card step (owner, 2026-12-20: every Dropped Result)", async () => {
    seed([ranOut({ authorized_amount: null })]);
    expect((await record()).status).toBe(200);
    expect(result(PILLOW)).toMatchObject({ status: "captured", order_id: onlyOrder().id });
  });

  it("refuses one the customer ordered again online while that order is open, and allows it once that one has ended", async () => {
    const again = { ...droppedPillow(), id: "e5e5e5e5-0000-4000-8000-000000000005", reordered_from: PILLOW, status: "assigned" };
    seed([ranOut(), again]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("The customer ordered this again online");
    expect((await quote()).status).toBe(409);
    expect(h.db.orders).toEqual([]);

    result(again.id).status = "expired";
    expect((await record()).status).toBe(200);
  });

  it("follows a chain of reorders: one ordered again from a declined reorder still counts", async () => {
    const first = { ...droppedPillow(), id: "e5e5e5e5-0000-4000-8000-000000000005", reordered_from: PILLOW, status: "declined" };
    const second = { ...droppedPillow(), id: "e6e6e6e6-0000-4000-8000-000000000006", reordered_from: first.id, status: "assigned" };
    seed([ranOut(), first, second]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("The customer ordered this again online");
    expect(h.db.orders).toEqual([]);

    result(second.id).status = "expired";
    expect((await record()).status).toBe(200);
  });

  it("an expired build whose other build is still open is not recorded on its own", async () => {
    seed([
      droppedPillow({ paired_build_id: PILLOW, source: "online_purchase", authorized_amount: 510, assigned_at: null }),
      bolsterRanOut(),
    ]);
    const res = await record({}, COMPANION);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("This Mbolster has ended but its Mpillow has not.");
    expect((await quote(COMPANION)).status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(COMPANION)).toMatchObject({ status: "expired", order_id: null });
  });

  it("an archived one that fails after its claim goes back to the archive", async () => {
    const filed = "2026-12-15T02:00:00.000Z";
    seed([ranOut({ archived_at: filed })]);
    h.broken = (table, patch) => {
      if (table !== "mp_config_responses") return false;
      if ("status" in patch || "order_id" in patch) result(PILLOW).archived_at = null;
      return patch.final_amount != null;
    };
    expect((await record()).status).toBe(500);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "expired", order_id: null, authorized_amount: 510, archived_at: filed });
  });

  it("an archived card step whose card lands during the record stays out of the archive, since the record never claimed it", async () => {
    seed([droppedPillow({ source: "online_purchase", authorized_amount: 510, assigned_at: null, archived_at: "2026-12-15T02:00:00.000Z" })]);
    h.broken = (table, patch) => {
      if (table === "mp_config_responses" && patch.order_id && result(PILLOW).payment_intent_id == null) {
        Object.assign(result(PILLOW), { payment_intent_id: "pi_raced", archived_at: null });
      }
      return false;
    };
    expect((await record()).status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", payment_intent_id: "pi_raced", archived_at: null });
  });

  it.each(["expired", "cancelled", "declined"])("the review step's own planner still takes only a held Result, not one %s", async (status) => {
    seed([ranOut({ status, source: "manual", authorized_amount: null })]);
    const plan = await planOrderFromResult(supabaseAdmin(), PILLOW);
    expect(plan).toMatchObject({ ok: false, status: 409, error: expect.stringContaining("has ended") });
  });
});

describe("recording a Cancelled or Declined Result as paid in store (owner, 2026-12-20: every Dropped Result)", () => {
  const ended = (status: string, extra: Row = {}) => droppedPillow({ status, source: "online_purchase", ...extra });
  const endedBolster = (status: string, extra: Row = {}) =>
    droppedBolster(COMPANION, { paired_build_id: PILLOW, status, source: "online_purchase", ...extra });
  const held = (id: string, status: string) => h.intents.set(id, { id, status });

  it.each(["cancelled", "declined"])("one %s that never had a card hold is one paid, Self-collect Order dated at the Result", async (status) => {
    seed([ended(status)]);
    const q = await (await quote()).json();
    expect(q).toMatchObject({ reason: status, total: PILLOW_TOTAL, datedAt: MADE_AT });
    expect(stripeRetrieves()).toEqual([]);
    expect((await record()).status).toBe(200);
    expect(onlyOrder()).toMatchObject({ status: "delivered", paid_at: MADE_AT, total: PILLOW_TOTAL });
    expect(result(PILLOW)).toMatchObject({ status: "captured", order_id: onlyOrder().id });
  });

  it.each(["cancelled", "declined", "expired"])("one %s whose card hold Stripe shows released is recorded, and no longer names that hold", async (status) => {
    seed([ended(status, { payment_intent_id: "pi_released" })]);
    held("pi_released", "canceled");
    expect((await quote()).status).toBe(200);
    expect((await record()).status).toBe(200);
    expect(result(PILLOW)).toMatchObject({ status: "captured", order_id: onlyOrder().id, payment_intent_id: null });
    expect(stripeRetrieves()).toContain("pi_released");
  });

  it.each([
    ["still authorised (a Force cancel whose release failed)", "requires_capture", 409, HOLD_REFUSAL.live],
    ["charged", "succeeded", 409, HOLD_REFUSAL.charged],
    ["still processing", "processing", 409, HOLD_REFUSAL.unsettled("processing")],
    ["waiting on the customer", "requires_action", 409, HOLD_REFUSAL.unsettled("requires_action")],
  ])("MONEY: one whose card hold is %s is refused with that reason, and nothing is written", async (_why, stripeStatus, code, says) => {
    seed([ended("cancelled", { payment_intent_id: "pi_held" })]);
    held("pi_held", stripeStatus);
    const before = { ...result(PILLOW) };
    const res = await record();
    expect(res.status).toBe(code);
    expect((await res.json()).error).toBe(says);
    expect((await (await quote()).json()).error).toBe(says);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toEqual(before);
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("MONEY: one whose card hold Stripe can't answer for is refused, never guessed released", async () => {
    seed([ended("cancelled", { payment_intent_id: "pi_unknown" })]);
    const res = await record();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("Couldn't check its card hold with Stripe");
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "cancelled", payment_intent_id: "pi_unknown", order_id: null });
  });

  it("MONEY: a hold released in Stripe but replaced on the Result before the claim is not claimed", async () => {
    seed([ended("cancelled", { payment_intent_id: "pi_released" })]);
    held("pi_released", "canceled");
    h.broken = (table, patch) => {
      if (table === "mp_config_responses" && patch.order_id) result(PILLOW).payment_intent_id = "pi_new";
      return false;
    };
    expect((await record()).status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "cancelled", payment_intent_id: "pi_new", order_id: null });
  });

  it("MONEY: an Order made from a cancelled one and not marked paid leaves it awaiting payment in To do, not cancelled", async () => {
    seed([ended("cancelled", { payment_intent_id: "pi_released" })]);
    held("pi_released", "canceled");
    h.broken = (table, patch) => table === "orders" && patch.status === "confirmed";
    const res = await record();
    expect(res.status).toBe(500);
    const order = onlyOrder();
    const row = result(PILLOW) as Parameters<typeof resultStage>[0] & Row;
    expect(row).toMatchObject({ status: "awaiting_payment", order_id: order.id, payment_intent_id: null });
    expect(bucketFor({ ...row, ...resultStage(row), order: { status: "pending", paid_at: null } })).toBe("to_do");
  });

  it.each(["cancelled", "declined"])("MONEY: if the fill fails after the claim, one %s gets its status, hold and build back and no Order is kept", async (status) => {
    seed([ended(status, { payment_intent_id: "pi_released", assigned_at: LINK_DROPPED_AT })]);
    held("pi_released", "canceled");
    h.broken = (table, patch) => table === "mp_config_responses" && patch.final_amount != null;
    expect((await record()).status).toBe(500);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({
      status,
      order_id: null,
      payment_intent_id: "pi_released",
      assigned_at: LINK_DROPPED_AT,
      shipping_method: "standard",
      shipping_address: ADDRESS,
    });
  });

  it.each(["cancelled", "declined", "expired"])(
    "MONEY: one %s whose Balance payment landed online after it ended is refused as paid online, at quote and record",
    async (status) => {
      seed([ended(status, { topup_payment_intent_id: "pi_topup", topup_paid_at: LINK_DROPPED_AT })]);
      for (const res of [await quote(), await record()]) {
        expect(res.status).toBe(409);
        expect((await res.json()).error).toBe(PAID_IN_STORE_REFUSAL.balancePaidAndEnded);
      }
      expect(h.db.orders).toEqual([]);
      expect(result(PILLOW)).toMatchObject({ status, order_id: null });
    },
  );

  it("MONEY: a Balance payment that lands online between the check and the claim is not claimed", async () => {
    seed([ended("cancelled")]);
    h.broken = (table, patch) => {
      if (table === "mp_config_responses" && patch.order_id) result(PILLOW).topup_paid_at = LINK_DROPPED_AT;
      return false;
    };
    expect((await record()).status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "cancelled", order_id: null, topup_paid_at: LINK_DROPPED_AT });
  });


  it("MONEY: if putting a build back fails after the claim, its unpaid Order is kept in To do rather than deleted", async () => {
    seed([ended("cancelled", { payment_intent_id: "pi_released" })]);
    held("pi_released", "canceled");
    h.broken = (table, patch) =>
      table === "mp_config_responses" && (patch.final_amount != null || patch.status === "cancelled");
    expect((await record()).status).toBe(500);
    const order = onlyOrder();
    const row = result(PILLOW) as Parameters<typeof resultStage>[0] & Row;
    expect(row).toMatchObject({ status: "awaiting_payment", order_id: order.id });
    expect(bucketFor({ ...row, ...resultStage(row), order: { status: "pending", paid_at: null } })).toBe("to_do");
  });

  it("MONEY: if the put-back can't be confirmed, the Order is kept and Staff are told to open the Result before taking payment", async () => {
    seed([ended("cancelled")]);
    let fillFailed = false;
    h.broken = (table, patch) => {
      if (table !== "mp_config_responses" || patch.final_amount == null) return false;
      fillFailed = true;
      return true;
    };
    h.unreadable = (table, columns) => fillFailed && table === "mp_config_responses" && columns === "id";
    const res = await record();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain("Don't take payment on it yet: open the Result first.");
    expect(body.orderId).toBe(onlyOrder().id);
    expect(result(PILLOW)).toMatchObject({ status: "cancelled", order_id: null });
  });

  it("MONEY: an Order that fails before any build is claimed is deleted, never kept for Staff to mark paid", async () => {
    seed([ended("cancelled", { paired_build_id: PILLOW, payment_intent_id: "pi_pair" }), endedBolster("cancelled")]);
    h.unreadable = (table, columns) => table === "mp_config_responses" && columns === "id";
    const made = await createOrderFromResult(supabaseAdmin(), PILLOW, { userId: "u", email: "s@x" }, new Date(), {
      from: "dropped_result",
      releasedHold: "pi_pair",
    });
    expect(made).toMatchObject({ ok: false, status: 409 });
    expect(made).not.toHaveProperty("orderId");
    expect(h.db.orders).toEqual([]);
    for (const id of [PILLOW, COMPANION]) expect(result(id)).toMatchObject({ status: "cancelled", order_id: null });
  });

  it("pressed twice at once on a cancelled one, makes one Order", async () => {
    seed([ended("cancelled")]);
    const [a, b] = await Promise.all([record(), record()]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    onlyOrder();
    expect(result(PILLOW)).toMatchObject({ status: "captured" });
  });

  it("a Paired build cancelled together is one Order carrying both builds, asked for by either", async () => {
    for (const asked of [PILLOW, COMPANION]) {
      seed([ended("cancelled", { paired_build_id: PILLOW, payment_intent_id: "pi_pair" }), endedBolster("cancelled", { payment_intent_id: "pi_pair" })]);
      held("pi_pair", "canceled");
      const total = await quotedTotal(asked);
      expect(total).toBeGreaterThan(PILLOW_TOTAL);
      const body = await (await record({ total }, asked)).json();
      expect(body).toMatchObject({ ok: true, resultIds: [PILLOW, COMPANION] });
      for (const id of [PILLOW, COMPANION]) expect(result(id)).toMatchObject({ status: "captured", order_id: onlyOrder().id, payment_intent_id: null });
    }
  });

  it("MONEY: a Paired build is never recorded with one build silently left out", async () => {
    seed([ended("cancelled", { paired_build_id: PILLOW }), endedBolster("declined")]);
    const made = await createOrderFromResult(supabaseAdmin(), PILLOW, { userId: "u", email: "s@x" }, new Date(), {
      from: "dropped_result",
      carries: [PILLOW, COMPANION, "e7e7e7e7-0000-4000-8000-000000000007"],
    });
    expect(made).toMatchObject({ ok: false, status: 409, error: "This Paired build has changed. Reload and try again." });
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "cancelled", order_id: null });
  });

  it("a Paired build with one build cancelled and the other not qualifying is refused, naming the build", async () => {
    seed([ended("cancelled", { paired_build_id: PILLOW }), endedBolster("cancelled", { source: "staff_assisted" })]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(`Both builds of a Paired build must qualify, and its Mbolster doesn't. ${PAID_IN_STORE_REFUSAL.assisted}`);
    expect(h.db.orders).toEqual([]);
  });

  it("a companion cancelled on its own beside an open Mpillow is left out, and the Mpillow recorded alone", async () => {
    seed([droppedPillow({ paired_build_id: PILLOW }), endedBolster("cancelled")]);
    const body = await (await record()).json();
    expect(body).toMatchObject({ ok: true, resultIds: [PILLOW], total: PILLOW_TOTAL });
    expect(result(COMPANION)).toMatchObject({ status: "cancelled", order_id: null });
  });

  it.each(["cancelled", "declined"])("refuses one %s that the customer ordered again online while that order is open", async (status) => {
    const again = { ...droppedPillow(), id: "e5e5e5e5-0000-4000-8000-000000000005", reordered_from: PILLOW, status: "assigned" };
    seed([ended(status), again]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("The customer ordered this again online");
    expect(h.db.orders).toEqual([]);
  });

  it("one with no build to price is refused before any Order is made, saying what to do", async () => {
    seed([ended("cancelled", { assigned_size: null, assigned_tier: null, suggested_size: null, suggested_tier: null })]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(PAID_IN_STORE_REFUSAL.noBuild);
    expect(h.db.orders).toEqual([]);
  });

  it("one with no fillings is refused as unpriceable, saying an ended one can't be rebuilt here", async () => {
    seed([ended("cancelled", { assigned_at: null })], false);
    const res = await record();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/can't be priced .*An ended customisation can't be rebuilt here/);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "cancelled", order_id: null });
  });
});

describe("what it refuses, making nothing", () => {
  it.each([
    ["a Draft (Stopped at …)", { status: null, assigned_at: null }],
    ["Left at the card step, once its card arrived (not Dropped)", { source: "online_purchase", authorized_amount: 444, payment_intent_id: "pi_x", assigned_at: null }],
    ["an online build waiting to be assigned (not Dropped)", { source: "online_purchase", assigned_at: null }],
    ["a Result with an order waiting for payment", { status: "awaiting_payment", order_id: "order-x" }],
    ["a Result with no email", { customer_id: null, customer_email: null }],
  ])("%s", async (_why, extra) => {
    seed([droppedPillow(extra)]);
    const res = await record();
    expect(res.status).toBe(409);
    expect(h.db.orders).toEqual([]);
    expect(h.emails).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("a price that changed since the popup opened", async () => {
    seed([droppedPillow()]);
    const res = await record({ total: 400 });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("The price is now S$436.00, not the S$400.00 shown");
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null });
    expect(h.audit).not.toHaveBeenCalled();
  });

  it.each([
    ["for another amount", () => stripeIntent("pi_x", 400), "That Stripe payment is for SGD 400.00"],
    ["in another currency", () => stripeIntent("pi_x", PILLOW_TOTAL, { currency: "usd" }), "That Stripe payment is in USD"],
    ["refunded", () => stripeIntent("pi_x", PILLOW_TOTAL, { latest_charge: { refunded: true, amount_refunded: 43600 } }), "refunded"],
    ["that Stripe can't find", () => undefined, "Stripe could not find that payment"],
  ])("a Stripe payment %s, checked before any Order is made", async (_why, given, says) => {
    seed([droppedPillow()]);
    given();
    const res = await record({ paid: { kind: "stripe", payment_intent_id: "pi_x" } });
    expect([409, 502]).toContain(res.status);
    expect((await res.json()).error).toContain(says);
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null });
  });

  it("a Stripe payment another order already holds", async () => {
    seed([droppedPillow()]);
    stripeIntent("pi_taken", PILLOW_TOTAL);
    h.db.orders.push({ id: "order-other", payment_reference: "pi_taken" });
    const res = await record({ paid: { kind: "stripe", payment_intent_id: "pi_taken" } });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("already belongs to another order");
    expect(h.db.orders.map((o) => o.id)).toEqual(["order-other"]);
  });

  it("a Paired build whose other build is still a Draft", async () => {
    seed([
      droppedPillow({ paired_build_id: PILLOW }),
      droppedBolster(COMPANION, { paired_build_id: PILLOW, status: null, assigned_at: null }),
    ]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("Both builds of a Paired build must qualify, and its Mbolster doesn't.");
    expect(h.db.orders).toEqual([]);
  });

  it.each([
    ["an Assisted one", { source: "staff_assisted" }, PAID_IN_STORE_REFUSAL.assisted],
    ["a Partner-assisted one", { attribution_source: "assist" }, PAID_IN_STORE_REFUSAL.partner],
    ["a Draft", { status: null, assigned_at: null }, PAID_IN_STORE_REFUSAL.finishFirst],
    ["one with a live card hold that has not ended", { source: "online_purchase", payment_intent_id: "pi_x", assigned_at: null, status: "held" }, PAID_IN_STORE_REFUSAL.notDropped],
  ])("says why for %s, in the words the popup shows", async (_why, extra, says) => {
    seed([droppedPillow({ status: "cancelled", ...extra })]);
    const res = await record();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(says);
    expect((await (await quote()).json()).error).toBe(says);
    expect(h.db.orders).toEqual([]);
  });

  it("a build with no fillings chosen cannot be priced", async () => {
    seed([droppedPillow({ assigned_at: null })], false);
    const res = await record();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("can't be priced");
    expect(h.db.orders).toEqual([]);
  });

  it("a studio that is not ours", async () => {
    seed([droppedPillow()]);
    expect((await record({ studioId: "partner-1" })).status).toBe(400);
    expect(h.db.orders).toEqual([]);
  });

  it("Staff without the Orders permission", async () => {
    seed([droppedPillow()]);
    h.perms = ["results", "results-edit"];
    expect((await record()).status).toBe(403);
    expect((await quote()).status).toBe(403);
    expect(h.db.orders).toEqual([]);
  });

  it("Staff who can see Orders and Results but change neither", async () => {
    seed([droppedPillow()]);
    for (const perms of [["results", "orders", "orders-edit"], ["results", "results-edit", "orders"]]) {
      h.perms = perms;
      expect((await record()).status).toBe(403);
    }
    expect(h.db.orders).toEqual([]);
  });

  it("an Another way payment with no note", async () => {
    seed([droppedPillow()]);
    expect((await record({ paid: { kind: "outside", method: "other" } })).status).toBe(400);
    expect(h.db.orders).toEqual([]);
  });
});

describe("the quote the popup shows", () => {
  it("prices it as Self-collect, dated at the Result, starting on the Result's own studio, and writes nothing", async () => {
    seed([droppedPillow()]);
    const res = await quote();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      resultIds: [PILLOW],
      reason: "did_not_pay",
      total: 436,
      currency: "SGD",
      email: "ada@example.com",
      datedAt: MADE_AT,
      studioId: "studio-2",
      studios: [expect.objectContaining({ id: "studio-1" }), expect.objectContaining({ id: "studio-2" })],
    });
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", shipping_method: "standard" });
  });

  it("prices a Result with no email yet, since the link popup gives it one", async () => {
    seed([droppedPillow({ customer_id: null, customer_email: null })]);
    const res = await quote();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ total: 436, email: null });
  });

  it("gives the reason it can't be recorded", async () => {
    seed([droppedPillow({ status: "cancelled", source: "staff_assisted" })]);
    const res = await quote();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(PAID_IN_STORE_REFUSAL.assisted);
  });
});
