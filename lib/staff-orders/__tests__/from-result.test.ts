import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { lineRefundAmount, selectionRefundAmount } from "@/lib/ecommerce/admin-refund";
import { whyNotPendingPoints } from "@/lib/points/__tests__/earns-points";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Array<Record<string, unknown>>>,
  event: null as unknown,
  emails: vi.fn(),
  stats: vi.fn(),
  coupon: vi.fn(),
  visit: vi.fn(),
  sleepers: vi.fn(),
  commissions: vi.fn(),
  milestones: vi.fn(),
  referral: vi.fn(),
  labels: vi.fn(),
  findOrCreate: vi.fn(),
  broken: null as null | ((table: string, op: "read" | "update", patch?: Record<string, unknown>) => boolean),
  sendLink: vi.fn(),
  invoice: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { staffOrderAdmin } = await import("./harness");
  const failing = (): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "is", "in", "order", "limit"]) q[m] = () => q;
    q.maybeSingle = async () => ({ data: null, error: { message: "connection reset" } });
    q.single = q.maybeSingle;
    q.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "connection reset" } }).then(resolve);
    return q;
  };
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
          const select = q.select.bind(q);
          const update = q.update.bind(q);
          q.select = (...a: unknown[]) => (h.broken?.(table, "read") ? failing() : select(...a));
          q.update = (patch: unknown) =>
            h.broken?.(table, "update", patch as Record<string, unknown>) ? failing() : update(patch);
          return q;
        },
      };
    },
  };
});
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async () => null,
  adminCanSeeCost: async () => false,
  getAdminContext: async () => ({ userId: STAFF_ID, email: "staff@mpillow.test" }),
}));
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    webhooks: { constructEvent: () => h.event },
    checkout: { sessions: { retrieve: async (id: string) => ({ id, status: "expired" }), expire: async () => ({}) } },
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
vi.mock("@/lib/crm/customisation-customer", async (orig) => ({
  ...(await orig<typeof import("@/lib/crm/customisation-customer")>()),
  findOrCreateCustomerId: h.findOrCreate,
}));
vi.mock("@/lib/ecommerce/customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/ecommerce/customers")>()),
  updateCustomerStats: h.stats,
}));
vi.mock("@/lib/ecommerce/discounts", async (orig) => ({
  ...(await orig<typeof import("@/lib/ecommerce/discounts")>()),
  incrementCouponUsage: h.coupon,
}));
vi.mock("@/lib/analytics/journey/identity", async (orig) => ({
  ...(await orig<typeof import("@/lib/analytics/journey/identity")>()),
  recordPaidOrderVisit: h.visit,
}));
vi.mock("@/lib/customer-pillow/result-sleepers", async (orig) => ({
  ...(await orig<typeof import("@/lib/customer-pillow/result-sleepers")>()),
  writeResultSleepers: h.sleepers,
}));
vi.mock("@/lib/commissions/ledger", () => ({ createHeldCommissionsForOrder: h.commissions, voidCommissionsForOrder: vi.fn() }));
vi.mock("@/lib/milestones/ledger", () => ({ applyMilestoneProgress: h.milestones }));
vi.mock("@/lib/email/partner", () => ({ sendReferralEarnedEmail: h.referral }));
vi.mock("@/lib/email", () => ({ sendOrderConfirmedEmails: h.emails, sendRefundEmail: vi.fn(), getEmailTransport: vi.fn() }));
vi.mock("@/lib/shipping/schedule-labels", () => ({ scheduleAutoLabel: h.labels, scheduleLabelCancel: vi.fn() }));
vi.mock("@/lib/invoice/index", () => ({ invoiceAttachment: h.invoice }));
vi.mock("@/lib/staff-orders/send", () => ({ sendPaymentRequest: h.sendLink }));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.audit }));
vi.mock("@/lib/locations", () => ({
  getLocation: async (id: string) => ({ id, name: "Mpillow Studio", type: "own", address: "1 Studio Rd", postalCode: "111111" }),
}));
vi.mock("@/app/api/results/hold/submit", async (orig) => ({
  ...(await orig<typeof import("@/app/api/results/hold/submit")>()),
  submitResult: async (_req: Request, input: { responseId: string }) => ({ ok: true, resultId: input.responseId }),
}));

const { createOrderFromResult } = await import("@/lib/staff-orders/from-result");
const { markStaffOrderPaid } = await import("@/lib/staff-orders/mark-paid");
const { checkoutAmounts } = await import("@/lib/staff-orders/checkout");
const { loadPayLinkForOrder } = await import("@/lib/staff-orders/link");
const { POST: webhook } = await import("@/app/api/stripe/webhook/route");
const { supabaseAdmin } = await import("@/lib/supabase/server");
const { bucketFor, resultStage } = await import("@/lib/results/result-stage");
const { PATCH: patchOrder } = await import("@/app/api/shop/orders/[id]/route");
const { POST: fulfil } = await import("@/app/api/shop/orders/[id]/fulfill/route");
const { POST: fromResult } = await import("@/app/api/staff-orders/from-result/route");
const { POST: markPaidRoute } = await import("@/app/api/staff-orders/[id]/mark-paid/route");

const PILLOW = "a1a1a1a1-0000-4000-8000-000000000001";
const BOLSTER = "b2b2b2b2-0000-4000-8000-000000000002";
const COMPANION = "c3c3c3c3-0000-4000-8000-000000000003";
const BUYER = "d4d4d4d4-0000-4000-8000-000000000004";
const STAFF_ID = "staff-user";
const STAFF = { userId: STAFF_ID, email: "staff@mpillow.test" };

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

const PILLOW_PLACEMENTS = [
  { result_id: PILLOW, section: "center", sub_section: "front", slot: 1, item_id: 55, row_index: null, offset_x_mm: null, offset_y_mm: null },
  { result_id: PILLOW, section: "center", sub_section: "front", slot: 2, item_id: 55, row_index: null, offset_x_mm: null, offset_y_mm: null },
  { result_id: PILLOW, section: "left", sub_section: "front", slot: 1, item_id: 61, row_index: null, offset_x_mm: null, offset_y_mm: null },
];

const ADDRESS = { recipient: "Ada", line1: "1 Road", city: "Singapore", postal_code: "123456", country: "SG" };
const STUDIO_ADDRESS = {
  recipient: "Ada",
  line1: "1 Studio Rd",
  line2: null,
  city: "Singapore",
  state: null,
  postal_code: "111111",
  country: "SG",
  collect_location: { id: "studio-1", name: "Mpillow Studio" },
};
const SELF_COLLECT = { shipping_method: null, shipping_address: STUDIO_ADDRESS, shipping_rate: null };

function pillowResult(extra: Row = {}): Row {
  return {
    id: PILLOW,
    status: "held",
    source: "online_purchase",
    product_type: "pillow",
    suggested_size: "M",
    suggested_tier: "premium",
    suggested_length: null,
    assigned_size: null,
    assigned_tier: null,
    assigned_length: null,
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
    order_id: null,
    customer_id: BUYER,
    customer_email: "ada@example.com",
    customer_phone: "+6591234567",
    attribution_source: null,
    partner_id: null,
    ref_code: null,
    partner_commission: null,
    data: { name: "Ada" },
    ...extra,
  };
}

function bolsterResult(id: string, extra: Row = {}): Row {
  return {
    ...pillowResult(),
    id,
    product_type: "bolster",
    suggested_size: null,
    suggested_tier: null,
    suggested_length: "medium",
    preference_lines: [{ item_id: 33, quantity: 1, category: "case" }],
    addon_lines: [],
    coupon_terms: null,
    coupon_id: null,
    coupon_code: null,
    measured_by_type: "by_user",
    ...extra,
  };
}

function seed(results: Row[]) {
  h.db = {
    mp_config_responses: results,
    result_filling_placements: PILLOW_PLACEMENTS,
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
const orderOf = (id: string) => h.db.orders.find((o) => o.id === id)!;
const itemsOf = (id: string) => h.db.order_items.filter((i) => i.order_id === id);

async function make(id = PILLOW) {
  const made = await createOrderFromResult(supabaseAdmin() as never, id, STAFF);
  if (!made.ok) throw new Error(made.error);
  return made;
}

async function stripeCharges(orderId: string): Promise<number> {
  const loaded = await loadPayLinkForOrder(supabaseAdmin() as never, orderId);
  const { lineItems, shipping, discount } = checkoutAmounts(loaded!);
  const lines = lineItems.reduce((t, l) => t + (l.price_data!.unit_amount as number) * (l.quantity ?? 1), 0);
  return (lines + Math.round(shipping * 100) - Math.round(discount * 100)) / 100;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.broken = null;
  process.env.STRIPE_WEBHOOK_SECRET = "whsec";
  h.coupon.mockResolvedValue(true);
  h.stats.mockResolvedValue(undefined);
  h.commissions.mockResolvedValue(false);
  h.findOrCreate.mockImplementation(async (email: string) => {
    const found = h.db.customers.find((c) => c.email === email);
    if (found) return found.id;
    const id = `cust-${h.db.customers.length + 1}`;
    h.db.customers.push({ id, email, phone: null, locale: null });
    return id;
  });
});

describe("createOrderFromResult: the Order's price is the Result's own price", () => {
  it("an Mpillow with a Discount code, add-ons, a placed ear pad, a measurement fee and shipping", async () => {
    seed([pillowResult()]);
    const made = await make();
    const order = orderOf(made.orderId);
    expect(order).toMatchObject({
      status: "pending",
      subtotal: 440,
      discount_amount: 40,
      shipping_amount: 8,
      tax_amount: 36,
      total: 444,
      coupon_id: "coupon-10",
      coupon_code: "TEN",
    });
    expect(order.paid_at ?? null).toBeNull();
    expect(made.total).toBe(444);
    expect(await stripeCharges(made.orderId)).toBe(444);
    const [build, fee] = itemsOf(made.orderId);
    expect(build).toMatchObject({ variant_id: null, unit_price: 400, quantity: 1 });
    expect(build.customization_snapshot).toMatchObject({
      result_id: PILLOW,
      product_type: "pillow",
      assigned_size: "M",
      assigned_tier: "premium",
    });
    expect((build.customization_snapshot as { filling_placements: unknown[] }).filling_placements).toHaveLength(3);
    expect(fee).toMatchObject({ kind: "service", service_key: "measurement_premium", unit_price: 40 });
  });

  it("an Mbolster", async () => {
    seed([bolsterResult(BOLSTER)]);
    const made = await make(BOLSTER);
    expect(orderOf(made.orderId)).toMatchObject({ subtotal: 120, discount_amount: 0, shipping_amount: 8, tax_amount: 10.8, total: 138.8 });
    expect(await stripeCharges(made.orderId)).toBe(138.8);
    expect(itemsOf(made.orderId)).toHaveLength(1);
  });

  it("a Paired build is one Order with two build lines, shipping charged once", async () => {
    seed([pillowResult({ paired_build_id: PILLOW }), bolsterResult(COMPANION, { paired_build_id: PILLOW })]);
    const made = await make(COMPANION);
    const order = orderOf(made.orderId);
    expect(order).toMatchObject({ subtotal: 560, discount_amount: 40, shipping_amount: 8, tax_amount: 46.8, total: 574.8 });
    expect(await stripeCharges(made.orderId)).toBe(574.8);
    const builds = itemsOf(made.orderId).filter((i) => i.kind !== "service");
    expect(builds.map((b) => (b.customization_snapshot as { result_id: string }).result_id)).toEqual([PILLOW, COMPANION]);
    expect(h.db.orders).toHaveLength(1);
    for (const id of [PILLOW, COMPANION]) {
      expect(result(id)).toMatchObject({ status: "awaiting_payment", order_id: made.orderId });
    }
    expect(result(PILLOW).final_amount).toBe(444);
    expect(result(COMPANION).final_amount).toBe(130.8);
  });
});

describe("createOrderFromResult: Staff's discounts on add-on lines", () => {
  const discounted = (value: number, kind = "amount", extra: Row = {}) =>
    pillowResult({ addon_lines: [{ item_id: 41, quantity: 2, discount: { kind, value } }], ...extra });

  it("takes the line discount off first, then the code and the tax, and keeps the build's row at list price", async () => {
    seed([discounted(25)]);
    const made = await make();
    const order = orderOf(made.orderId);
    expect(order).toMatchObject({ subtotal: 465, discount_amount: 65, shipping_amount: 8, tax_amount: 36, total: 444 });
    expect(made.total).toBe(444);
    expect(await stripeCharges(made.orderId)).toBe(444);
    const [build, fee] = itemsOf(made.orderId);
    expect(build).toMatchObject({ unit_price: 425, total_price: 425, discount_amount: 25 });
    expect(Number(fee.discount_amount ?? 0)).toBe(0);
    expect(result(PILLOW).final_amount).toBe(444);
  });

  it("the Order records which add-on got which discount", async () => {
    seed([discounted(100, "percent", { coupon_terms: null, coupon_id: null, coupon_code: null })]);
    const made = await make();
    const [build] = itemsOf(made.orderId);
    const given = { kind: "percent", value: 100, amount: 50 };
    const snapshot = build.customization_snapshot as { build_lines: Row[] };
    expect(snapshot.build_lines.find((l) => l.role === "addon")).toMatchObject({ item_id: 41, quantity: 2, discount: given });
    expect(build.discount_amount).toBe(50);
    const note = h.db.order_timeline.find((t) => t.event_type === "order_created")!;
    expect(note.message).toContain("Line discounts: Travel Pouch: Free (−S$50.00).");
    expect(note.metadata).toMatchObject({ line_discounts: [{ line: "Travel Pouch", kind: "percent", value: 100, amount: 50 }] });
  });

  it("a stored amount more than its line makes the line free, not the build cheaper", async () => {
    seed([discounted(80, "amount", { coupon_terms: null, coupon_id: null, coupon_code: null })]);
    const made = await make();
    expect(itemsOf(made.orderId)[0]).toMatchObject({ total_price: 425, discount_amount: 50 });
    expect(orderOf(made.orderId)).toMatchObject({ subtotal: 465, discount_amount: 50 });
  });

  it("judges the free-shipping threshold after the line discount", async () => {
    const plain = { coupon_terms: null, coupon_id: null, coupon_code: null };
    seed([discounted(26, "amount", plain)]);
    h.db.shipping_methods[0].free_above = 400;
    expect(orderOf((await make()).orderId).shipping_amount).toBe(8);
    seed([discounted(25, "amount", plain)]);
    h.db.shipping_methods[0].free_above = 400;
    expect(orderOf((await make()).orderId).shipping_amount).toBe(0);
  });

  it("each build of a Paired build carries its own line discounts", async () => {
    seed([
      discounted(25, "amount", { paired_build_id: PILLOW }),
      bolsterResult(COMPANION, { paired_build_id: PILLOW, addon_lines: [{ item_id: 41, quantity: 1, discount: { kind: "percent", value: 40 } }] }),
    ]);
    const made = await make();
    const builds = itemsOf(made.orderId).filter((i) => i.kind !== "service");
    expect(builds.map((b) => [b.total_price, b.discount_amount])).toEqual([[425, 25], [145, 10]]);
    const order = orderOf(made.orderId);
    expect(order.discount_amount).toBe(75);
    expect(await stripeCharges(made.orderId)).toBe(order.total);
  });

  it.each([
    { label: "no code: 425.00 less 25.00, with its 9% GST", extra: { coupon_terms: null, coupon_id: null, coupon_code: null }, paid: 487.6, build: 436 },
    { label: "a 10% code as well: its share of the 436.00 paid for goods", extra: {}, paid: 444, build: 396.36 },
  ])("a refund of everything gives back what was paid, and of the build exactly what was paid for it ($label)", async ({ extra, paid, build }) => {
    seed([discounted(25, "amount", extra)]);
    const made = await make();
    const order = orderOf(made.orderId) as never as Parameters<typeof lineRefundAmount>[0] & { total: number };
    const items = itemsOf(made.orderId) as never as Parameters<typeof lineRefundAmount>[1] & Array<{ id: string; quantity: number }>;
    const everything = { items: items.map((l) => ({ order_item_id: l.id, quantity: 1 })), shipping: true };
    expect(selectionRefundAmount(order, items, everything)).toBe(paid);
    expect(order.total).toBe(paid);
    expect(lineRefundAmount(order, items, items[0], 1)).toBe(build);
  });
});

describe("createOrderFromResult: what it makes and refuses", () => {
  it("marks the Result awaiting payment with its Order, and mints the Staff order's Payment link row", async () => {
    seed([pillowResult()]);
    const made = await make();
    expect(result(PILLOW)).toMatchObject({ status: "awaiting_payment", order_id: made.orderId, assigned_size: "M", assigned_tier: "premium" });
    expect(h.db.order_payment_links).toEqual([
      expect.objectContaining({ order_id: made.orderId, created_by_email: STAFF.email }),
    ]);
    expect(h.db.inventory_transactions).toEqual([]);
    expect(h.emails).not.toHaveBeenCalled();
  });

  it("the buyer is the Result's Customer, never the Staff member signed in", async () => {
    seed([pillowResult()]);
    const made = await make();
    expect(orderOf(made.orderId)).toMatchObject({ customer_id: BUYER, email: "ada@example.com" });
    expect(h.findOrCreate).not.toHaveBeenCalled();
  });

  it("a Result with only the typed email finds or makes that email's Customer", async () => {
    seed([pillowResult({ customer_id: null, customer_email: " New@Example.com " })]);
    const made = await make();
    expect(h.findOrCreate).toHaveBeenCalledWith("new@example.com", expect.objectContaining({ first_name: "Ada" }));
    expect(h.findOrCreate).not.toHaveBeenCalledWith(STAFF.email, expect.anything());
    expect(orderOf(made.orderId)).toMatchObject({ customer_id: "cust-2", email: "new@example.com" });
  });

  it.each([
    ["a card hold", { payment_intent_id: "pi_hold" }],
    ["a card hold being taken", { authorized_amount: 444 }],
    ["an Order already", { order_id: "order-x", status: "awaiting_payment" }],
    ["an Assisted customisation", { source: "staff_assisted" }],
    ["a Partner-assisted customisation", { attribution_source: "assist" }],
    ["a Draft", { status: null }],
    ["an assigned Result", { status: "assigned" }],
  ])("refuses %s, and makes nothing", async (_why, extra) => {
    seed([pillowResult(extra)]);
    const made = await createOrderFromResult(supabaseAdmin() as never, PILLOW, STAFF);
    expect(made.ok).toBe(false);
    expect(h.db.orders).toEqual([]);
    expect(h.db.order_payment_links).toEqual([]);
  });

  it("two presses at once make one Order: the loser's Order is removed", async () => {
    seed([pillowResult()]);
    const [a, b] = await Promise.all([
      createOrderFromResult(supabaseAdmin() as never, PILLOW, STAFF),
      createOrderFromResult(supabaseAdmin() as never, PILLOW, STAFF),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const winner = (a.ok ? a : b) as { orderId: string };
    expect(h.db.orders.map((o) => o.id)).toEqual([winner.orderId]);
    expect(result(PILLOW).order_id).toBe(winner.orderId);
  });

  it("an Order cancelled before it takes the customisation leaves the customisation payable", async () => {
    seed([pillowResult()]);
    const base = supabaseAdmin() as unknown as {
        from: (t: string) => Record<string, (...a: unknown[]) => unknown>;
        rpc: (fn: string, args?: Record<string, unknown>) => Promise<unknown>;
      };
    const racing = {
      ...base,
      from(table: string) {
        const q = base.from(table);
        if (table !== "mp_config_responses") return q;
        const update = q.update.bind(q);
        q.update = (patch: unknown) => {
          if ((patch as Row).status === "awaiting_payment") for (const o of h.db.orders) o.status = "cancelled";
          return update(patch);
        };
        return q;
      },
    };
    const made = await createOrderFromResult(racing as never, PILLOW, STAFF);
    expect(made).toMatchObject({ ok: false, status: 409 });
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null, assigned_at: null });
  });

  it("a Result unlinked to someone else while its Order is being made is not claimed: the Order made for the old buyer is removed", async () => {
    seed([pillowResult()]);
    const base = supabaseAdmin() as unknown as {
        from: (t: string) => Record<string, (...a: unknown[]) => unknown>;
        rpc: (fn: string, args?: Record<string, unknown>) => Promise<unknown>;
      };
    const racing = {
      ...base,
      from(table: string) {
        const q = base.from(table);
        if (table !== "order_payment_links") return q;
        const insert = q.insert.bind(q);
        q.insert = (row: unknown) => {
          Object.assign(result(PILLOW), { customer_id: null, customer_email: "earlier@example.com" });
          return insert(row);
        };
        return q;
      },
    };
    const made = await createOrderFromResult(racing as never, PILLOW, STAFF);
    expect(made).toMatchObject({ ok: false, status: 409 });
    expect(h.db.orders).toEqual([]);
    expect(result(PILLOW)).toMatchObject({ status: "held", order_id: null, customer_email: "earlier@example.com" });
  });

  it("a Paired build whose other build ends just before the claim leaves the first Result as it was: no Order, no assigned_at, still To do", async () => {
    seed([pillowResult({ paired_build_id: PILLOW }), bolsterResult(COMPANION, { paired_build_id: PILLOW })]);
    const base = supabaseAdmin() as unknown as {
        from: (t: string) => Record<string, (...a: unknown[]) => unknown>;
        rpc: (fn: string, args?: Record<string, unknown>) => Promise<unknown>;
      };
    let claims = 0;
    const racing = {
      ...base,
      from(table: string) {
        const q = base.from(table);
        if (table !== "mp_config_responses") return q;
        const update = q.update.bind(q);
        q.update = (patch: unknown) => {
          if ((patch as Row).status === "awaiting_payment" && ++claims === 1) {
            for (const r of h.db.mp_config_responses) if (r.id !== PILLOW && r.order_id == null) r.status = "cancelled";
          }
          return update(patch);
        };
        return q;
      },
    };
    const made = await createOrderFromResult(racing as never, PILLOW, STAFF);
    expect(made).toMatchObject({ ok: false, status: 409 });
    expect(claims).toBe(1);
    expect(h.db.orders).toEqual([]);
    const first = result(PILLOW);
    expect(first).toMatchObject({ status: "held", order_id: null, final_amount: null, assigned_at: null });
    const row = first as unknown as Parameters<typeof resultStage>[0] & { assigned_at: string | null };
    expect(bucketFor({ ...row, ...resultStage(row) })).toBe("to_do");
  });

  it("Self-collect charges no shipping, and is handed over at payment", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const made = await make();
    expect(orderOf(made.orderId)).toMatchObject({ shipping_amount: 0, total: 436, tax_amount: 36, hand_over_on_payment: true });
    expect(await stripeCharges(made.orderId)).toBe(436);
    expect(made.handOverOnPayment).toBe(true);
  });

  it.each([
    ["short of the filling", 1],
    ["out of the filling", 0],
    ["counted below zero", -4],
  ])("Self-collect %s, the Result not saved as a Pre-order: still handed over at payment", async (_why, onHand) => {
    seed([pillowResult(SELF_COLLECT)]);
    h.db.inventory_balances = ITEMS.map((i) => ({ item_id: i.id, on_hand: i.id === 55 ? onHand : 50 }));
    const made = await make();
    expect(made.handOverOnPayment).toBe(true);
    expect(orderOf(made.orderId).hand_over_on_payment).toBe(true);
    expect(result(PILLOW).status).toBe("awaiting_payment");
  });

  it("a Self-collect Pre-order is made, but not to be handed over at payment", async () => {
    seed([pillowResult({ ...SELF_COLLECT, is_pre_order: true })]);
    const made = await make();
    expect(made.handOverOnPayment).toBe(false);
    expect(orderOf(made.orderId).hand_over_on_payment).toBe(false);
    expect(result(PILLOW).status).toBe("awaiting_payment");
  });

  it("a Paired build with a Pre-order Mbolster is not handed over at payment", async () => {
    seed([
      pillowResult({ ...SELF_COLLECT, paired_build_id: PILLOW }),
      bolsterResult(COMPANION, { ...SELF_COLLECT, paired_build_id: PILLOW, is_pre_order: true }),
    ]);
    const made = await make();
    expect(made.handOverOnPayment).toBe(false);
  });

  it("Ship is never handed over at payment", async () => {
    seed([pillowResult()]);
    const made = await make();
    expect(made.handOverOnPayment).toBe(false);
    expect(orderOf(made.orderId).hand_over_on_payment).toBe(false);
  });
});

async function payByLink(orderId: string, pi = "pi_link") {
  const order = orderOf(orderId);
  order.order_items = itemsOf(orderId);
  h.event = {
    id: `evt_${pi}`,
    created: 1_797_000_000,
    type: "checkout.session.completed",
    data: {
      object: {
        id: `cs_${pi}`,
        metadata: { order_id: orderId, purpose: "staff_order" },
        payment_status: "paid",
        payment_intent: pi,
        amount_total: Math.round(Number(order.total) * 100),
        total_details: { amount_tax: 0 },
      },
    },
  };
  const res = await webhook(
    new Request("https://x.test/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": "sig" }, body: "{}" }),
  );
  expect(res.status).toBe(200);
}

async function markPaid(orderId: string) {
  orderOf(orderId).order_items = itemsOf(orderId);
  const marked = await markStaffOrderPaid(supabaseAdmin() as never, orderId, { kind: "outside", method: "bank_transfer" }, STAFF);
  if (!marked.ok) throw new Error(marked.error);
  return marked;
}

const settlements = [
  ["link payment", payByLink],
  ["Mark as paid", markPaid],
] as const;

describe.each(settlements)("settled by %s, every step Accept runs after capture runs once", (_how, settle) => {
  it("records the charge in the money ledger", async () => {
    seed([pillowResult()]);
    const made = await make();
    await settle(made.orderId);
    const charges = h.db.order_payments.filter((p) => p.order_id === made.orderId && p.type === "charge");
    expect(charges).toHaveLength(1);
    expect(charges[0].amount).toBe(444);
    expect(orderOf(made.orderId).paid_at).toBeTruthy();
  });

  it("takes the build's stock: one sale row per frozen build line, tagged with the Result", async () => {
    seed([pillowResult({ paired_build_id: PILLOW }), bolsterResult(COMPANION, { paired_build_id: PILLOW })]);
    const made = await make();
    await settle(made.orderId);
    const rows = h.db.inventory_transactions;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.reason === "sale" && (r.metadata as Row).order_id === made.orderId)).toBe(true);
    expect(new Set(rows.map((r) => (r.metadata as Row).result_id))).toEqual(new Set([PILLOW, COMPANION]));
    const sold = (id: number) => rows.filter((r) => r.item_id === id).reduce((t, r) => t + Number(r.quantity_signed), 0);
    expect(sold(55)).toBe(-3);
    expect(sold(61)).toBe(-1);
    expect(sold(22)).toBe(-1);
    expect(sold(21)).toBe(0);
    expect(sold(41)).toBe(-1);
    expect(orderOf(made.orderId).inventory_deducted_at).toBeTruthy();
  });

  it("counts the Discount code once", async () => {
    seed([pillowResult()]);
    const made = await make();
    await settle(made.orderId);
    expect(h.coupon).toHaveBeenCalledTimes(1);
    expect(h.coupon).toHaveBeenCalledWith("coupon-10");
  });

  it("updates the Result's Customer", async () => {
    seed([pillowResult()]);
    const made = await make();
    await settle(made.orderId);
    expect(h.stats).toHaveBeenCalledWith(BUYER);
  });

  it("writes the Sleepers for each build line against the Result's Customer", async () => {
    seed([pillowResult({ paired_build_id: PILLOW }), bolsterResult(COMPANION, { paired_build_id: PILLOW })]);
    const made = await make();
    await settle(made.orderId);
    expect(h.sleepers).toHaveBeenCalledTimes(1);
    const builds = itemsOf(made.orderId).filter((i) => i.kind !== "service");
    expect(h.sleepers).toHaveBeenCalledWith(expect.anything(), {
      customerId: BUYER,
      lines: builds.map((b) => ({ orderItemId: b.id, resultId: (b.customization_snapshot as Row).result_id, quantity: 1 })),
    });
  });

  it("captures the Result(s) on their Order", async () => {
    seed([pillowResult({ paired_build_id: PILLOW }), bolsterResult(COMPANION, { paired_build_id: PILLOW })]);
    const made = await make();
    await settle(made.orderId);
    for (const id of [PILLOW, COMPANION]) expect(result(id)).toMatchObject({ status: "captured", order_id: made.orderId });
  });

  const soldOf = (id: number) =>
    h.db.inventory_transactions.filter((r) => r.item_id === id).reduce((t, r) => t + Number(r.quantity_signed), 0);

  it("Ship: confirmed into normal fulfilment, label scheduled, stock taken once", async () => {
    seed([pillowResult()]);
    const made = await make();
    await settle(made.orderId);
    expect(orderOf(made.orderId)).toMatchObject({ status: "confirmed" });
    expect(orderOf(made.orderId).delivered_at).toBeFalsy();
    expect(h.labels).toHaveBeenCalledTimes(1);
    expect(h.labels).toHaveBeenCalledWith(expect.anything(), made.orderId);
    expect(soldOf(55)).toBe(-2);
    expect(soldOf(22)).toBe(-1);
  });

  it("Self-collect: delivered at the paid time, stock taken once, no label", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const made = await make();
    await settle(made.orderId);
    const order = orderOf(made.orderId);
    expect(order).toMatchObject({ status: "delivered" });
    expect(order.delivered_at).toBe(order.paid_at);
    expect(h.labels).not.toHaveBeenCalled();
    expect(soldOf(55)).toBe(-2);
    expect(soldOf(22)).toBe(-1);
    expect(order.inventory_deducted_at).toBeTruthy();
    expect(h.db.order_timeline.filter((t) => t.event_type === "result_captured")).toHaveLength(1);
  });

  it("Self-collect short of stock, the Result not saved as a Pre-order: delivered at the paid time, stock taken below zero, not flagged", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    h.db.inventory_balances = ITEMS.map((i) => ({ item_id: i.id, on_hand: i.id === 55 ? 1 : 50 }));
    const made = await make();
    await settle(made.orderId);
    const order = orderOf(made.orderId);
    expect(order).toMatchObject({ status: "delivered" });
    expect(order.paid_at).toBeTruthy();
    expect(order.delivered_at).toBe(order.paid_at);
    expect(order.inventory_deducted_at).toBeTruthy();
    expect(order.needs_attention ?? false).toBe(false);
    expect(soldOf(55)).toBe(-2);
    expect(1 + soldOf(55)).toBe(-1);
    expect(h.db.order_timeline.some((t) => t.event_type === "stock_not_deducted")).toBe(false);
    expect(h.db.order_payments.filter((p) => p.order_id === made.orderId && p.type === "charge")).toHaveLength(1);
    expect(result(PILLOW).status).toBe("captured");
    expect(h.labels).not.toHaveBeenCalled();
  });

  it("Self-collect Paired build: both builds handed over with the one Order", async () => {
    seed([
      pillowResult({ ...SELF_COLLECT, paired_build_id: PILLOW }),
      bolsterResult(COMPANION, { ...SELF_COLLECT, paired_build_id: PILLOW }),
    ]);
    const made = await make();
    await settle(made.orderId);
    expect(orderOf(made.orderId)).toMatchObject({ status: "delivered", shipping_amount: 0 });
    for (const id of [PILLOW, COMPANION]) expect(result(id).status).toBe("captured");
    expect(h.labels).not.toHaveBeenCalled();
  });

  it("Self-collect Pre-order: confirmed, not delivered, waits to be collected", async () => {
    seed([pillowResult({ ...SELF_COLLECT, is_pre_order: true })]);
    const made = await make();
    await settle(made.orderId);
    expect(orderOf(made.orderId)).toMatchObject({ status: "confirmed" });
    expect(orderOf(made.orderId).delivered_at).toBeFalsy();
    expect(result(PILLOW).status).toBe("captured");
  });

  it("the hand-over decision is the one made with the Order, not re-derived at payment", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const made = await make();
    result(PILLOW).is_pre_order = true;
    await settle(made.orderId);
    expect(orderOf(made.orderId)).toMatchObject({ status: "delivered" });
  });

  it("links the paid Order to the shopper's visit", async () => {
    seed([pillowResult()]);
    const made = await make();
    await settle(made.orderId);
    expect(h.visit).toHaveBeenCalledTimes(1);
    expect(h.visit).toHaveBeenCalledWith(expect.anything(), { orderId: made.orderId, customerId: BUYER, email: "ada@example.com" });
  });

  it("sends the confirmation email once", async () => {
    seed([pillowResult()]);
    const made = await make();
    await settle(made.orderId);
    expect(h.emails).toHaveBeenCalledTimes(1);
    expect(h.emails.mock.calls[0][0]).toBe(made.orderId);
  });

  it("a referred sale gets its partner's commission at the rate fixed on the Result", async () => {
    seed([pillowResult({ partner_id: "partner-1", ref_code: "DRLIM", attribution_source: "typed", partner_commission: 55 })]);
    h.commissions.mockResolvedValue(true);
    const made = await make();
    expect(orderOf(made.orderId).partner_id).toBeUndefined();
    await settle(made.orderId);
    expect(h.commissions).toHaveBeenCalledTimes(1);
    expect(h.commissions).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ orderId: made.orderId, partnerId: "partner-1", amount: 55 }),
    );
    expect(h.milestones).toHaveBeenCalledWith(expect.anything(), "partner-1");
    expect(h.referral).toHaveBeenCalledTimes(1);
    expect(orderOf(made.orderId)).toMatchObject({ partner_id: "partner-1", ref_code: "DRLIM", attribution_source: "typed" });
  });
});

describe("one settlement only", () => {
  it("a link payment after Mark as paid is flagged paid twice and settles nothing again", async () => {
    seed([pillowResult()]);
    const made = await make();
    await markPaid(made.orderId);
    const stockRows = h.db.inventory_transactions.length;
    await payByLink(made.orderId, "pi_late");
    expect(h.db.inventory_transactions).toHaveLength(stockRows);
    expect(h.sleepers).toHaveBeenCalledTimes(1);
    expect(h.coupon).toHaveBeenCalledTimes(1);
    expect(h.emails).toHaveBeenCalledTimes(1);
    expect(orderOf(made.orderId).needs_attention).toBe(true);
    expect(h.db.order_timeline.some((t) => t.event_type === "paid_twice")).toBe(true);
  });

  it("Mark as paid after a link payment is refused", async () => {
    seed([pillowResult()]);
    const made = await make();
    await payByLink(made.orderId);
    const marked = await markStaffOrderPaid(supabaseAdmin() as never, made.orderId, { kind: "outside", method: "cash" }, STAFF);
    expect(marked).toMatchObject({ ok: false, status: 409 });
    expect(h.sleepers).toHaveBeenCalledTimes(1);
  });

  it("the webhook delivered twice captures and writes Sleepers once", async () => {
    seed([pillowResult()]);
    const made = await make();
    await payByLink(made.orderId);
    await payByLink(made.orderId);
    expect(h.sleepers).toHaveBeenCalledTimes(1);
    expect(h.db.order_payments.filter((p) => p.type === "charge")).toHaveLength(1);
    expect(h.db.order_timeline.filter((t) => t.event_type === "result_captured")).toHaveLength(1);
  });

  it("an unpaid Order captures nothing", async () => {
    seed([pillowResult()]);
    const made = await make();
    const { settleResultOrder } = await import("@/lib/staff-orders/result-settlement");
    expect(await settleResultOrder(supabaseAdmin() as never, made.orderId)).toMatchObject({ settled: false });
    expect(result(PILLOW).status).toBe("awaiting_payment");
  });
});

const setStatus = (orderId: string, status: string) =>
  patchOrder(
    new Request(`https://x.test/api/shop/orders/${orderId}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    { params: Promise.resolve({ id: orderId }) },
  );

const shipOrder = (orderId: string) =>
  fulfil(new Request(`https://x.test/api/shop/orders/${orderId}/fulfill`, { method: "POST", body: "{}" }), {
    params: Promise.resolve({ id: orderId }),
  });

const cancelLikeTheDatabase = (orderId: string) => {
  orderOf(orderId).status = "cancelled";
  for (const r of h.db.mp_config_responses) {
    if (r.order_id === orderId && r.status === "awaiting_payment") Object.assign(r, { status: "held", order_id: null, final_amount: null });
  }
};

describe("a manual status change on an in-person Order", () => {
  it.each(["confirmed", "processing", "delivered"])("cannot move an unpaid Order to %s: it is paid by link or Mark as paid", async (to) => {
    seed([pillowResult()]);
    const made = await make();
    const res = await setStatus(made.orderId, to);
    expect(res.status).toBe(409);
    expect(orderOf(made.orderId).status).toBe("pending");
    expect(h.db.inventory_transactions).toEqual([]);
    expect(result(PILLOW).status).toBe("awaiting_payment");
    await markPaid(made.orderId);
    expect(result(PILLOW).status).toBe("captured");
  });

  it("cannot confirm an unpaid Order by hand even before it has taken its customisation", async () => {
    seed([pillowResult()]);
    const made = await make();
    Object.assign(result(PILLOW), { status: "held", order_id: null });
    expect((await setStatus(made.orderId, "confirmed")).status).toBe(409);
    expect(h.db.inventory_transactions).toEqual([]);
  });

  it("can still cancel an unpaid Order", async () => {
    seed([pillowResult()]);
    const made = await make();
    expect((await setStatus(made.orderId, "cancelled")).status).toBe(200);
    expect(orderOf(made.orderId).status).toBe("cancelled");
  });

  it("cannot re-open a cancelled Order once its customisation has a new Order", async () => {
    seed([pillowResult()]);
    const first = await make();
    cancelLikeTheDatabase(first.orderId);
    const second = await make();
    const res = await setStatus(first.orderId, "pending");
    expect(res.status).toBe(409);
    expect(orderOf(first.orderId).status).toBe("cancelled");
    expect(result(PILLOW).order_id).toBe(second.orderId);
  });

  it("cannot re-open a cancelled Order whose customisation was freed", async () => {
    seed([pillowResult()]);
    const made = await make();
    cancelLikeTheDatabase(made.orderId);
    expect((await setStatus(made.orderId, "pending")).status).toBe(409);
  });

  it("cannot re-open a cancelled Order whose customisation was deleted", async () => {
    seed([pillowResult()]);
    const made = await make();
    cancelLikeTheDatabase(made.orderId);
    h.db.mp_config_responses = [];
    expect((await setStatus(made.orderId, "pending")).status).toBe(409);
  });

  it("Mark as shipped cannot ship an unpaid Order", async () => {
    seed([pillowResult()]);
    const made = await make();
    const res = await shipOrder(made.orderId);
    expect(res.status).toBe(409);
    expect(orderOf(made.orderId).status).toBe("pending");
    expect(h.db.inventory_transactions).toEqual([]);
    await markPaid(made.orderId);
    expect(result(PILLOW).status).toBe("captured");
  });

  it("Mark as shipped ships a paid in-person Order", async () => {
    seed([pillowResult()]);
    const made = await make();
    await markPaid(made.orderId);
    expect((await shipOrder(made.orderId)).status).toBe(200);
    expect(orderOf(made.orderId).status).toBe("shipped");
  });

  it("a paid in-person Order moves through fulfilment as any Order", async () => {
    seed([pillowResult()]);
    const made = await make();
    await markPaid(made.orderId);
    expect((await setStatus(made.orderId, "shipped")).status).toBe(200);
    expect(orderOf(made.orderId).status).toBe("shipped");
  });

  it("an Order with no customisation is unchanged", async () => {
    seed([]);
    h.db.orders.push({ id: "shop-1", status: "pending", order_number: "1001", total: 30 });
    expect((await setStatus("shop-1", "confirmed")).status).toBe(200);
    expect(orderOf("shop-1").status).toBe("confirmed");
  });
});

describe("settlement that goes wrong is flagged, never retried into a lost count", () => {
  it("the webhook flags the Order and still counts the Discount code and confirms the payment when the customisation can't be settled", async () => {
    seed([pillowResult()]);
    const made = await make();
    h.broken = (table, op) => table === "mp_config_responses" && op === "read";
    await payByLink(made.orderId);
    h.broken = null;
    const order = orderOf(made.orderId);
    expect(order.needs_attention).toBe(true);
    expect(h.db.order_timeline.some((t) => t.event_type === "result_not_captured")).toBe(true);
    expect(h.db.order_timeline.some((t) => t.event_type === "payment_confirmed")).toBe(true);
    expect(h.coupon).toHaveBeenCalledTimes(1);
  });

  it.each(settlements)("by %s, a hand-over that can't be recorded is flagged and not reported handed over", async (_how, settle) => {
    seed([pillowResult(SELF_COLLECT)]);
    const made = await make();
    h.broken = (table, op, patch) => table === "orders" && op === "update" && patch?.status === "delivered";
    await settle(made.orderId);
    h.broken = null;
    const order = orderOf(made.orderId);
    expect(order.status).toBe("confirmed");
    expect(order.needs_attention).toBe(true);
    expect(h.db.order_timeline.some((t) => t.event_type === "handover_not_recorded")).toBe(true);
    expect(h.labels).toHaveBeenCalledWith(expect.anything(), made.orderId);
    expect(h.commissions).not.toHaveBeenCalled();
  });
});

describe("a Self-collect Paired build not saved as a Pre-order is handed over even when the count is short", () => {
  it.each([2, 3])("%i fillings on hand, the Mpillow needs 2 and the Mbolster 1: handed over", async (onHand) => {
    seed([
      pillowResult({ ...SELF_COLLECT, paired_build_id: PILLOW }),
      bolsterResult(COMPANION, { ...SELF_COLLECT, paired_build_id: PILLOW }),
    ]);
    h.db.inventory_balances = ITEMS.map((i) => ({ item_id: i.id, on_hand: i.id === 55 ? onHand : 50 }));
    expect((await make()).handOverOnPayment).toBe(true);
  });
});

describe("Pay in-store: the Order is made, and Mark as paid settles it", () => {
  const STUDIO_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const press = (pay: "link" | "in_store") =>
    fromResult(
      new Request("https://x.test/api/staff-orders/from-result", {
        method: "POST",
        body: JSON.stringify({
          responseId: PILLOW,
          email: "ada@example.com",
          phone: "91234567",
          discoverySource: "instagram",
          suggestedSize: "M",
          suggestedTier: "premium",
          preferenceLines: [{ item_id: 22, quantity: 1, category: "cover" }],
          collectLocationId: STUDIO_ID,
          pay,
        }),
      }),
    );
  const markPaidOnOrderPage = (orderId: string, method = "bank_transfer") => {
    orderOf(orderId).order_items = itemsOf(orderId);
    return markPaidRoute(
      new Request(`https://x.test/api/staff-orders/${orderId}/mark-paid`, {
        method: "POST",
        body: JSON.stringify({ kind: "outside", method }),
      }),
      { params: Promise.resolve({ id: orderId }) },
    );
  };
  const charges = () => h.db.order_payments.filter((p) => p.type === "charge");

  beforeEach(() => {
    h.sendLink.mockResolvedValue({ ok: true, sentTo: "ada@example.com" });
    h.invoice.mockResolvedValue({ filename: "invoice.pdf", content: Buffer.from("pdf") });
  });

  it("makes one unpaid Order and sends, settles, deducts and emails nothing before Mark as paid", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const res = await press("in_store");
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.link).toBeNull();
    expect(json.emailed).toBeNull();
    expect(h.sendLink).not.toHaveBeenCalled();
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ after: expect.objectContaining({ pay: "in_store" }) }));

    const order = orderOf(json.order.id);
    expect(order).toMatchObject({ status: "pending", hand_over_on_payment: true });
    expect(order.paid_at).toBeFalsy();
    expect(order.points_spent ?? 0).toBe(0);
    expect(result(PILLOW)).toMatchObject({ status: "awaiting_payment", order_id: json.order.id });
    expect(h.db.order_payments).toEqual([]);
    expect(h.db.inventory_transactions).toEqual([]);
    expect(h.emails).not.toHaveBeenCalled();
    expect(h.coupon).not.toHaveBeenCalled();
    expect(h.sleepers).not.toHaveBeenCalled();
    expect(h.stats).not.toHaveBeenCalled();
  });

  it("Mark as paid outside Stripe settles once, hands the Self-collect over, and sends the receipt with the invoice", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const { order: made } = await (await press("in_store")).json();

    const res = await markPaidOnOrderPage(made.id);
    expect(res.status).toBe(200);
    const order = orderOf(made.id);
    expect(order.status).toBe("delivered");
    expect(order.paid_at).toBeTruthy();
    expect(order.delivered_at).toBe(order.paid_at);
    expect(order.payment_method).toBe("bank_transfer");
    expect(charges()).toHaveLength(1);
    expect(charges()[0]).toMatchObject({ amount: made.total, stripe_object_id: null });
    expect((charges()[0].metadata as Row).source).toBe("outside_stripe");
    expect(result(PILLOW)).toMatchObject({ status: "captured", order_id: made.id });
    expect(h.labels).not.toHaveBeenCalled();
    expect(h.coupon).toHaveBeenCalledTimes(1);
    expect(h.sleepers).toHaveBeenCalledTimes(1);

    expect(h.emails).toHaveBeenCalledTimes(1);
    const [emailedOrder, , client, attach] = h.emails.mock.calls[0];
    expect(emailedOrder).toBe(made.id);
    expect(typeof attach).toBe("function");
    await attach(client);
    expect(h.invoice).toHaveBeenCalledWith(client, made.id);

    expect((await markPaidOnOrderPage(made.id, "cash")).status).toBe(409);
    expect(charges()).toHaveLength(1);
    expect(h.emails).toHaveBeenCalledTimes(1);
  });

  it("a late payment on the Order's link after Mark as paid does not settle again", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const { order: made } = await (await press("in_store")).json();
    await markPaidOnOrderPage(made.id);
    const stock = h.db.inventory_transactions.length;

    await payByLink(made.id, "pi_late");
    expect(charges()).toHaveLength(1);
    expect(h.db.inventory_transactions).toHaveLength(stock);
    expect(h.emails).toHaveBeenCalledTimes(1);
    expect(h.coupon).toHaveBeenCalledTimes(1);
    expect(h.sleepers).toHaveBeenCalledTimes(1);
    expect(orderOf(made.id)).toMatchObject({ status: "delivered", needs_attention: true });
  });

  it("a double press makes one Order: the second is sent to the first", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const first = await press("in_store");
    const second = await press("in_store");
    const made = (await first.json()).order;
    expect(second.status).toBe(409);
    expect((await second.json()).orderId).toBe(made.id);
    expect(h.db.orders).toHaveLength(1);
  });

  it.each([
    ["Pay then Pay in-store", "link", "in_store"],
    ["Pay in-store then Pay", "in_store", "link"],
  ] as const)("%s makes one Order", async (_name, a, b) => {
    seed([pillowResult(SELF_COLLECT)]);
    const made = (await (await press(a)).json()).order;
    const late = await press(b);
    expect(late.status).toBe(409);
    expect((await late.json()).orderId).toBe(made.id);
    expect(h.db.orders.map((o) => o.id)).toEqual([made.id]);
    expect(h.db.order_payment_links).toHaveLength(1);
    expect(h.sendLink).toHaveBeenCalledTimes(a === "link" ? 1 : 0);
  });

  it.each([
    ["two Pay in-store presses", "in_store", "in_store"],
    ["Pay and Pay in-store", "link", "in_store"],
    ["Pay in-store and Pay", "in_store", "link"],
  ] as const)("%s at once make one Order, and the loser is sent to it", async (_name, a, b) => {
    seed([pillowResult(SELF_COLLECT)]);
    const answers = await Promise.all([press(a), press(b)]);
    expect(answers.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(h.db.orders).toHaveLength(1);
    const winner = h.db.orders[0].id;
    const loser = answers.find((r) => r.status === 409)!;
    expect((await loser.json()).orderId).toBe(winner);
    expect(result(PILLOW).order_id).toBe(winner);
    const linkWon = (answers[0].status === 201 ? a : b) === "link";
    expect(h.sendLink).toHaveBeenCalledTimes(linkWon ? 1 : 0);
  });

  it("Pay, then Pay in-store, then the link is paid: Mark as paid on the Order page is refused and nothing settles twice", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const made = (await (await press("link")).json()).order;
    expect((await press("in_store")).status).toBe(409);
    await payByLink(made.id);
    expect((await markPaidOnOrderPage(made.id)).status).toBe(409);
    expect(charges()).toHaveLength(1);
    expect(h.emails).toHaveBeenCalledTimes(1);
    expect(h.sleepers).toHaveBeenCalledTimes(1);
  });

  it("Ship to an address applies to Pay in-store too: confirmed into fulfilment on Mark as paid", async () => {
    seed([pillowResult()]);
    const { order: made } = await (await press("in_store")).json();
    expect(orderOf(made.id).hand_over_on_payment).toBe(false);
    await markPaidOnOrderPage(made.id);
    expect(orderOf(made.id)).toMatchObject({ status: "confirmed" });
    expect(orderOf(made.id).delivered_at).toBeFalsy();
    expect(h.labels).toHaveBeenCalledTimes(1);
  });
});

describe("points: a customisation Order earns as a shop Order does, with no step by Staff or the Customer", () => {
  const inStore = async () => {
    const res = await fromResult(
      new Request("https://x.test/api/staff-orders/from-result", {
        method: "POST",
        body: JSON.stringify({
          responseId: PILLOW,
          email: "ada@example.com",
          phone: "91234567",
          discoverySource: "instagram",
          suggestedSize: "M",
          suggestedTier: "premium",
          preferenceLines: [{ item_id: 22, quantity: 1, category: "cover" }],
          collectLocationId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          pay: "in_store",
        }),
      }),
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { order: { id: string } }).order.id;
  };
  const markPaidOnOrderPage = async (orderId: string) => {
    orderOf(orderId).order_items = itemsOf(orderId);
    const res = await markPaidRoute(
      new Request(`https://x.test/api/staff-orders/${orderId}/mark-paid`, {
        method: "POST",
        body: JSON.stringify({ kind: "outside", method: "cash" }),
      }),
      { params: Promise.resolve({ id: orderId }) },
    );
    expect(res.status).toBe(200);
  };

  beforeEach(() => {
    h.sendLink.mockResolvedValue({ ok: true, sentTo: "ada@example.com" });
    h.invoice.mockResolvedValue({ filename: "invoice.pdf", content: Buffer.from("pdf") });
  });

  it.each([
    ["Pay, Ship", pillowResult(), payByLink],
    ["Pay, Self-collect", pillowResult(SELF_COLLECT), payByLink],
    ["Mark as paid on a Pay Order", pillowResult(), markPaid],
  ] as const)("%s: unpaid it earns nothing; paid, it is the buyer's Pending points", async (_how, row, settle) => {
    seed([row]);
    const made = await make();
    expect(whyNotPendingPoints(orderOf(made.orderId), BUYER)).toEqual(expect.arrayContaining(["paid_at is not set", "status is pending"]));
    await settle(made.orderId);
    expect(whyNotPendingPoints(orderOf(made.orderId), BUYER)).toEqual([]);
  });

  it("Pay in-store, then Mark as paid: the buyer's Pending points, usable 30 days after the hand-over", async () => {
    seed([pillowResult(SELF_COLLECT)]);
    const orderId = await inStore();
    expect(whyNotPendingPoints(orderOf(orderId), BUYER)).not.toEqual([]);
    await markPaidOnOrderPage(orderId);
    const order = orderOf(orderId);
    expect(whyNotPendingPoints(order, BUYER)).toEqual([]);
    expect(order.delivered_at).toBe(order.paid_at);
  });

  it("Pay in-store, Ship: pending once Mark as paid, and its window starts when it is marked delivered, as any Order", async () => {
    seed([pillowResult()]);
    const orderId = await inStore();
    await markPaidOnOrderPage(orderId);
    expect(whyNotPendingPoints(orderOf(orderId), BUYER)).toEqual([]);
    expect(orderOf(orderId).delivered_at).toBeFalsy();
    expect((await setStatus(orderId, "delivered")).status).toBe(200);
    expect(orderOf(orderId).delivered_at).toBeTruthy();
    expect(whyNotPendingPoints(orderOf(orderId), BUYER)).toEqual([]);
  });

  it.each(settlements)("the buyer is the typed email's Customer, never the Staff member who pressed Pay (%s)", async (_how, settle) => {
    seed([pillowResult({ customer_id: null, customer_email: "New@Example.com" })]);
    const made = await make();
    await settle(made.orderId);
    const buyer = h.db.customers.find((c) => c.email === "new@example.com")!.id as string;
    expect(buyer).not.toBe(STAFF_ID);
    expect(whyNotPendingPoints(orderOf(made.orderId), buyer)).toEqual([]);
    expect(whyNotPendingPoints(orderOf(made.orderId), STAFF_ID)).not.toEqual([]);
  });
});
