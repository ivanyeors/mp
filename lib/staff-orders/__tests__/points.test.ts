import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { computeOrderTotal, computeTax, type TaxRule } from "@/lib/ecommerce/tax";
import { validatePointsRequest } from "@/lib/points/spend";
import { reconcileOrderTotal, sessionTotals } from "@/lib/stripe/reconcile";
import { staffOrderAdmin } from "./harness";

type Row = Record<string, unknown>;
type Session = { id: string; status: string; url: string | null; amount_total?: number; payment_status?: string; payment_intent?: { id: string; status: string } };

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  sessions: new Map<string, Session>(),
  created: [] as Row[],
  expired: [] as string[],
  rpcCalls: [] as Array<{ fn: string; args: Row }>,
  onExpire: null as null | ((id: string) => void),
  notUsableYet: 0,
}));

vi.mock("@/lib/supabase/server", async () => {
  const { staffOrderAdmin: admin } = await import("./harness");
  return { supabaseAdmin: () => admin(h.db) };
});
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    checkout: {
      sessions: {
        create: async (params: Row) => {
          const id = `cs_${h.created.length + 1}`;
          h.created.push(params);
          const lines = (params.line_items as Array<{ quantity: number; price_data: { unit_amount: number } }>).reduce(
            (t, l) => t + l.quantity * l.price_data.unit_amount,
            0,
          );
          const off = ((params.discounts as Array<{ coupon: string }> | undefined) ?? []).reduce(
            (t, d) => t + Number(h.db.__coupons?.find((c) => c.id === d.coupon)?.amount_off ?? 0),
            0,
          );
          const session = { id, status: "open", url: `https://checkout.stripe.com/c/pay/${id}`, amount_total: lines - off };
          h.sessions.set(id, session);
          return session;
        },
        retrieve: async (id: string, params?: { expand?: string[] }) => {
          const s = h.sessions.get(id) ?? { id, status: "expired", url: null };
          const expanded = params?.expand?.includes("payment_intent");
          return s.payment_intent && !expanded ? { ...s, payment_intent: s.payment_intent.id } : s;
        },
        expire: async (id: string) => {
          h.expired.push(id);
          const s = h.sessions.get(id);
          if (s) s.status = "expired";
          h.onExpire?.(id);
          return s;
        },
      },
    },
    coupons: {
      create: async (params: Row) => {
        const list = (h.db.__coupons ??= []);
        const coupon = { id: `co_${list.length + 1}`, ...params };
        list.push(coupon);
        return coupon;
      },
    },
  }),
}));

const { applyPayLinkPoints, removePayLinkPoints, payPointsView, readPayPointsView, releaseCancelledOrderPoints, repriceForPoints } =
  await import("@/lib/staff-orders/points");
const { openStaffOrderCheckout } = await import("@/lib/staff-orders/checkout");
const { expireStaffOrderLinks } = await import("@/lib/staff-orders/expire");
const { loadPayLinkByToken } = await import("@/lib/staff-orders/link");

const ANN = "0a0a0a0a-0000-4000-8000-000000000001";
const BO = "0a0a0a0a-0000-4000-8000-000000000002";
const NOW = new Date("2027-02-01T04:00:00Z");
const GST: TaxRule = { region: "SG", name: "GST", rate: 0.09, mode: "exclusive", appliesToShipping: false };
const ORIGIN = "https://mpillow.test";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const order = (id: string) => h.db.orders.find((o) => o.id === id)!;
const ledger = (orderId: string, kind: string) => h.db.points_ledger.filter((l) => l.order_id === orderId && l.kind === kind);
const balance = (customerId: string) =>
  h.db.points_ledger.filter((l) => l.customer_id === customerId).reduce((t, l) => t + Number(l.points), 0);

function fakeRpc(fn: string, args: Row): { data: unknown; error: null } {
  h.rpcCalls.push({ fn, args });
  const o = h.db.orders.find((r) => r.id === args.p_order_id);
  const spend = o && h.db.points_ledger.find((l) => l.order_id === o.id && l.kind === "spend");
  const released = o && h.db.points_ledger.some((l) => l.order_id === o.id && l.kind === "spend_release");
  const link = o && h.db.order_payment_links.find((l) => l.order_id === o.id);
  switch (fn) {
    case "points_balance":
      return { data: [{ available: balance(String(args.p_customer_id)), pending: h.notUsableYet }], error: null };
    case "is_partner_customer":
      return { data: false, error: null };
    case "apply_order_points": {
      if (!o) return { data: "order", error: null };
      if (o.customer_id !== args.p_customer_id) return { data: "owner", error: null };
      if (o.paid_at) return { data: "paid", error: null };
      if (spend) return { data: released ? "used" : -Number(spend.points) === args.p_points ? "already" : "changed", error: null };
      if (Number(o.total) !== args.p_expect_total || (o.stripe_session_id ?? null) !== args.p_expect_session) {
        return { data: "changed", error: null };
      }
      if (balance(String(args.p_customer_id)) < Number(args.p_points)) return { data: "insufficient", error: null };
      const d = Number(args.p_points) / 100;
      h.db.points_ledger.push({ id: `pl-${h.db.points_ledger.length + 1}`, customer_id: o.customer_id, kind: "spend", points: -Number(args.p_points), order_id: o.id });
      Object.assign(o, {
        points_spent: args.p_points,
        points_discount: d,
        discount_amount: round2(Number(o.discount_amount) + d),
        tax_amount: args.p_tax_amount,
        total: args.p_total,
        stripe_session_id: null,
      });
      return { data: "reserved", error: null };
    }
    case "remove_order_points": {
      if (!o || !spend || released) return { data: "none", error: null };
      if (o.paid_at) return { data: "paid", error: null };
      if (Number(o.total) !== args.p_expect_total || (o.stripe_session_id ?? null) !== args.p_expect_session) {
        return { data: "changed", error: null };
      }
      h.db.points_ledger.push({ id: `pl-${h.db.points_ledger.length + 1}`, customer_id: o.customer_id, kind: "spend_release", points: -Number(spend.points), order_id: o.id });
      Object.assign(o, {
        discount_amount: round2(Number(o.discount_amount) - Number(o.points_discount)),
        points_spent: 0,
        points_discount: 0,
        tax_amount: args.p_tax_amount,
        total: args.p_total,
        stripe_session_id: null,
      });
      return { data: "removed", error: null };
    }
    case "release_points": {
      if (!o || o.paid_at || !spend || released) return { data: false, error: null };
      if (o.status !== "cancelled" && link) return { data: false, error: null };
      h.db.points_ledger.push({ id: `pl-${h.db.points_ledger.length + 1}`, customer_id: o.customer_id, kind: "spend_release", points: -Number(spend.points), order_id: o.id });
      return { data: true, error: null };
    }
  }
  throw new Error(`unexpected rpc ${fn}`);
}

const admin = () => ({ ...staffOrderAdmin(h.db), rpc: async (fn: string, args: Row) => fakeRpc(fn, args) }) as never;
const deps = (rule: TaxRule | null = null) => ({ taxRule: async () => rule });

function settings(over: Record<string, string | null> = {}) {
  const rows: Record<string, string | null> = {
    points_enabled: "true",
    points_launch_at: "2026-12-01T00:00:00+08:00",
    points_min_redeem: "500",
    points_max_share: "0.5",
    points_in_person_notice_at: "2026-12-20",
    ...over,
  };
  h.db.site_settings = Object.entries(rows)
    .filter(([, v]) => v !== null)
    .map(([key, value]) => ({ key, value }));
}

let seq = 0;
function inPersonOrder(p: { goods: number; services?: number; coupon?: number; rule?: TaxRule | null; customer?: string; linkLive?: boolean }) {
  const id = `0e0e0e0e-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
  const services = p.services ?? 0;
  const subtotal = p.goods + services;
  const discount = p.coupon ?? 0;
  const tax = computeTax({ subtotal, shippingAmount: 0, discountAmount: discount }, p.rule ?? null);
  const total = computeOrderTotal({ subtotal, shippingAmount: 0, discountAmount: discount }, tax);
  h.db.orders.push({
    id,
    order_number: `MP-IP-${seq}`,
    customer_id: p.customer ?? ANN,
    email: "ann@example.com",
    status: "pending",
    paid_at: null,
    currency: "SGD",
    subtotal,
    shipping_amount: 0,
    discount_amount: discount,
    points_spent: 0,
    points_discount: 0,
    coupon_code: discount ? "TEN" : null,
    tax_amount: tax.taxAmount,
    total,
    shipping_address: { recipient: "Ann", line1: "Studio", country: "SG", collect_location: { id: "s", name: "Studio" } },
    shipping_courier: null,
    notes: null,
    locale: "en-SG",
    stripe_session_id: null,
    created_at: NOW.toISOString(),
  });
  h.db.order_items.push({
    id: `${id}-goods`,
    order_id: id,
    variant_id: null,
    kind: "goods",
    service_key: null,
    sku: "RESULT-M-premium",
    product_title: "Custom Mpillow M premium",
    variant_title: "M · premium tier",
    image_url: null,
    quantity: 1,
    unit_price: p.goods,
    total_price: p.goods,
    customization_snapshot: { result_id: `res-${seq}`, product_type: "pillow", build_lines: [] },
    created_at: NOW.toISOString(),
  });
  if (services) {
    h.db.order_items.push({
      id: `${id}-service`,
      order_id: id,
      variant_id: null,
      kind: "service",
      service_key: "measurement_premium",
      sku: "SVC-MEASURE",
      product_title: "Measurement",
      variant_title: null,
      image_url: null,
      quantity: 1,
      unit_price: services,
      total_price: services,
      customization_snapshot: null,
      created_at: NOW.toISOString(),
    });
  }
  const token = crypto.randomUUID();
  h.db.order_payment_links.push({
    order_id: id,
    token,
    expires_at: p.linkLive === false ? "2027-01-01T00:00:00Z" : "2099-01-01T00:00:00Z",
    created_by_email: "staff@mpillow.test",
    last_sent_at: null,
    last_sent_to: null,
    send_count: 1,
    created_at: NOW.toISOString(),
  });
  return { id, token };
}

beforeEach(() => {
  h.db = {
    orders: [],
    order_items: [],
    order_payment_links: [],
    order_timeline: [],
    points_ledger: [
      { id: "seed-ann", customer_id: ANN, kind: "adjust", points: 5000, order_id: null },
      { id: "seed-bo", customer_id: BO, kind: "adjust", points: 5000, order_id: null },
    ],
    migrated_customers: [],
    customers: [
      { id: ANN, email: "ann@example.com" },
      { id: BO, email: "bo@example.com" },
    ],
    variant_stock: [],
  };
  settings();
  h.sessions.clear();
  h.created = [];
  h.expired = [];
  h.rpcCalls = [];
  h.onExpire = null;
  h.notUsableYet = 0;
  seq = 0;
});

const apply = (token: string, points: number, who: string | null = ANN, rule: TaxRule | null = null) =>
  applyPayLinkPoints(admin(), token, { sessionCustomerId: who, points, now: NOW }, deps(rule));

describe("the total with points is the shop checkout's for the same goods", () => {
  it.each([
    ["no tax, no code", { goods: 389, coupon: 0 }, null, 5000],
    ["GST added on top", { goods: 389, coupon: 0 }, GST, 5000],
    ["GST and a discount code", { goods: 389, coupon: 38.9 }, GST, 5000],
  ] as const)("%s", async (_why, goods, rule, points) => {
    const { id, token } = inPersonOrder({ ...goods, rule });
    const out = await apply(token, points, ANN, rule);
    expect(out).toMatchObject({ ok: true });

    const coupon = goods.coupon;
    const shopCheck = validatePointsRequest(points, { available: 5000, productsAfterCoupon: goods.goods - coupon, minRedeem: 500, maxShare: 0.5 });
    if (!shopCheck.ok) throw new Error(shopCheck.error);
    const shopDiscount = round2(coupon + shopCheck.discount);
    const shopTax = computeTax({ subtotal: goods.goods, shippingAmount: 0, discountAmount: shopDiscount }, rule);
    const shopTotal = computeOrderTotal({ subtotal: goods.goods, shippingAmount: 0, discountAmount: shopDiscount }, shopTax);

    expect(order(id)).toMatchObject({ total: shopTotal, tax_amount: shopTax.taxAmount, discount_amount: shopDiscount, points_spent: points });
    expect(balance(ANN)).toBe(0);
  });

  it("leaves Service fee lines out of the cap", async () => {
    const { token } = inPersonOrder({ goods: 20, services: 40 });
    const view = await readPayPointsView(admin(), (await loadPayLinkByToken(admin(), token))!, ANN, NOW);
    expect(view).toEqual({ kind: "offer", available: 5000, points: 1000 });
    expect(await apply(token, 1100)).toMatchObject({ ok: false, code: "invalid" });
    expect(await apply(token, 1000)).toMatchObject({ ok: true, total: 50 });
  });

  it("offers and takes usable points only, however many are not usable yet", async () => {
    h.notUsableYet = 90000;
    h.db.points_ledger.find((l) => l.id === "seed-ann")!.points = 800;
    const { token } = inPersonOrder({ goods: 1000 });
    const view = await readPayPointsView(admin(), (await loadPayLinkByToken(admin(), token))!, ANN, NOW);
    expect(view).toEqual({ kind: "offer", available: 800, points: 800 });
    expect(await apply(token, 900)).toMatchObject({ ok: false, code: "invalid" });
    expect(h.rpcCalls.filter((c) => c.fn === "apply_order_points")).toHaveLength(0);
  });

  it("repricing and taking points off again are exact inverses", () => {
    const o = { subtotal: 389, shipping_amount: 0, discount_amount: 38.9, tax_amount: 31.51, total: 381.61 };
    const on = repriceForPoints(o, 50, GST);
    const off = repriceForPoints({ ...o, discount_amount: on.discount, tax_amount: on.tax, total: on.total }, -50, GST);
    expect(off).toEqual({ discount: 38.9, tax: 31.51, total: 381.61 });
  });
});

describe("who may spend", () => {
  it("refuses another signed-in account, and writes nothing", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    expect(await apply(token, 1000, BO)).toMatchObject({ ok: false, status: 403, code: "owner" });
    expect(await apply(token, 1000, null)).toMatchObject({ ok: false, status: 401, code: "sign_in" });
    expect(h.rpcCalls.map((c) => c.fn)).not.toContain("apply_order_points");
    expect(order(id).total).toBe(389);
    expect(balance(BO)).toBe(5000);
  });

  it("refuses an Order that does not carry a Result (another Staff order)", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    h.db.order_items.find((i) => i.order_id === id)!.customization_snapshot = null;
    expect(await apply(token, 1000)).toMatchObject({ ok: false, code: "order" });
  });

  it("is refused before the notice's 30 days have run, and while no notice is set", async () => {
    const { token } = inPersonOrder({ goods: 389 });
    settings({ points_in_person_notice_at: null });
    expect(await apply(token, 1000)).toMatchObject({ ok: false, code: "not_yet" });
    settings({ points_in_person_notice_at: "2027-01-05" });
    expect(await apply(token, 1000)).toMatchObject({ ok: false, code: "not_yet" });
    settings({ points_in_person_notice_at: "2027-01-01" });
    expect(await apply(token, 1000)).toMatchObject({ ok: true });
  });
});

describe("one reservation", () => {
  it("two presses at once reserve once", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    const [a, b] = await Promise.all([apply(token, 1000), apply(token, 1000)]);
    expect(a.ok && b.ok).toBe(true);
    expect(ledger(id, "spend")).toHaveLength(1);
    expect(balance(ANN)).toBe(4000);
    expect(order(id).total).toBe(379);
  });

  it("is refused once the Order is paid", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    order(id).paid_at = NOW.toISOString();
    order(id).status = "confirmed";
    expect(await apply(token, 1000)).toMatchObject({ ok: false, code: "paid" });
    expect(ledger(id, "spend")).toHaveLength(0);
  });

  it("taking the points off before paying restores the total and the balance, once; they can't go on again", async () => {
    const { id, token } = inPersonOrder({ goods: 389, coupon: 38.9, rule: GST });
    const before = { ...order(id) };
    await apply(token, 2000, ANN, GST);
    expect(order(id).total).not.toBe(before.total);

    expect(await removePayLinkPoints(admin(), token, { sessionCustomerId: BO, now: NOW }, deps(GST))).toMatchObject({ code: "owner" });
    expect(await removePayLinkPoints(admin(), token, { sessionCustomerId: ANN, now: NOW }, deps(GST))).toMatchObject({ ok: true, total: before.total });
    expect(order(id)).toMatchObject({ total: before.total, tax_amount: before.tax_amount, discount_amount: before.discount_amount, points_spent: 0 });
    expect(balance(ANN)).toBe(5000);
    expect(await removePayLinkPoints(admin(), token, { sessionCustomerId: ANN, now: NOW }, deps(GST))).toMatchObject({ code: "none" });
    expect(await apply(token, 2000, ANN, GST)).toMatchObject({ ok: false, code: "used" });
    expect(ledger(id, "spend_release")).toHaveLength(1);
  });
});

describe("a Checkout opened before points cannot settle at the old amount", () => {
  it("closes the open Checkout, and the next one is for the new total", async () => {
    const { id, token } = inPersonOrder({ goods: 389, rule: GST });
    const opened = await openStaffOrderCheckout(admin(), token, { origin: ORIGIN, now: NOW });
    expect(opened).toMatchObject({ ok: true });
    const old = h.sessions.get("cs_1")!;
    expect(old.amount_total).toBe(Math.round(Number(order(id).total) * 100));

    await apply(token, 5000, ANN, GST);
    expect(h.expired).toEqual(["cs_1"]);
    expect(order(id).stripe_session_id).toBeNull();

    const paidOld = reconcileOrderTotal(
      {
        subtotal: Number(order(id).subtotal),
        discount_amount: Number(order(id).discount_amount),
        shipping_amount: 0,
        tax_amount: Number(order(id).tax_amount),
      },
      sessionTotals({ amount_total: old.amount_total, total_details: { amount_tax: 0 } }),
    );
    expect(paidOld.ok).toBe(false);

    await openStaffOrderCheckout(admin(), token, { origin: ORIGIN, now: NOW });
    expect(h.sessions.get("cs_2")!.amount_total).toBe(Math.round(Number(order(id).total) * 100));
  });

  it("refuses while the customer's earlier payment is completing", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    await openStaffOrderCheckout(admin(), token, { origin: ORIGIN, now: NOW });
    h.sessions.get("cs_1")!.status = "complete";
    expect(await apply(token, 1000)).toMatchObject({ ok: false, code: "confirming" });
    expect(order(id).total).toBe(389);
  });

  it("never reuses an open Checkout whose amount is not the Order's total", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    h.sessions.set("cs_old", { id: "cs_old", status: "open", url: "https://checkout.stripe.com/c/pay/cs_old", amount_total: 38900 });
    order(id).stripe_session_id = "cs_old";
    order(id).total = 379;
    order(id).discount_amount = 10;
    const out = await openStaffOrderCheckout(admin(), token, { origin: ORIGIN, now: NOW });
    expect(out).toEqual({ ok: true, url: "https://checkout.stripe.com/c/pay/cs_1" });
    expect(h.expired).toContain("cs_old");
    expect(h.sessions.get("cs_1")!.amount_total).toBe(37900);
  });

  it("does not claim a Checkout made at a total that changed meanwhile", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    const real = h.sessions.set.bind(h.sessions);
    h.sessions.set = (key: string, value: Session) => {
      order(id).total = 379;
      return real(key, value);
    };
    const out = await openStaffOrderCheckout(admin(), token, { origin: ORIGIN, now: NOW });
    h.sessions.set = real;
    expect(out).toMatchObject({ ok: false, status: 409 });
    expect(order(id).stripe_session_id).toBeNull();
    expect(h.expired).toEqual(["cs_1"]);
  });
});

describe("points come back on cancel and expiry, once", () => {
  it("expiry cancels and returns them once; a second sweep or cancel returns nothing", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    await apply(token, 1000);
    expect(balance(ANN)).toBe(4000);
    h.db.order_payment_links.find((l) => l.order_id === id)!.expires_at = "2027-01-01T00:00:00Z";

    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 1 });
    expect(order(id).status).toBe("cancelled");
    expect(balance(ANN)).toBe(5000);
    await expireStaffOrderLinks(admin(), NOW);
    await releaseCancelledOrderPoints(admin(), id);
    expect(ledger(id, "spend_release")).toHaveLength(1);
    expect(balance(ANN)).toBe(5000);
  });

  it("reaches an expired unpaid Order behind more than a batch of settled Orders with expired links", async () => {
    for (let i = 0; i < 205; i++) {
      const settledId = `0f0f0f0f-0000-4000-8000-${String(i).padStart(12, "0")}`;
      h.db.orders.push({ id: settledId, status: i % 2 ? "cancelled" : "delivered", paid_at: i % 2 ? null : "2026-11-01T00:00:00Z" });
      h.db.order_payment_links.push({ order_id: settledId, token: `old-${i}`, expires_at: "2026-11-08T00:00:00Z" });
    }
    const { id, token } = inPersonOrder({ goods: 389 });
    await apply(token, 1000);
    h.db.order_payment_links.find((l) => l.order_id === id)!.expires_at = "2027-01-01T00:00:00Z";

    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 1 });
    expect(order(id).status).toBe("cancelled");
    expect(ledger(id, "spend_release")).toHaveLength(1);
    expect(balance(ANN)).toBe(5000);
    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 0 });
    expect(ledger(id, "spend_release")).toHaveLength(1);
  });

  it("a cancel returns them once", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    await apply(token, 1000);
    await releaseCancelledOrderPoints(admin(), id);
    expect(ledger(id, "spend_release")).toHaveLength(0);
    order(id).status = "cancelled";
    await releaseCancelledOrderPoints(admin(), id);
    await releaseCancelledOrderPoints(admin(), id);
    expect(ledger(id, "spend_release")).toHaveLength(1);
    expect(balance(ANN)).toBe(5000);
  });
});

describe("a delayed payment that failed (Checkout complete, unpaid)", () => {
  function failedDelayedPayment(id: string, sessionId = "cs_delayed") {
    h.sessions.set(sessionId, {
      id: sessionId,
      status: "complete",
      payment_status: "unpaid",
      payment_intent: { id: `pi_${sessionId}`, status: "requires_payment_method" },
      url: null,
      amount_total: 37900,
    });
    Object.assign(order(id), { status: "payment_failed", stripe_session_id: sessionId });
  }

  function processingAfterAnEarlierFailure(id: string, sessionId = "cs_again") {
    failedDelayedPayment(id, `${sessionId}_first`);
    h.sessions.set(sessionId, {
      id: sessionId,
      status: "complete",
      payment_status: "unpaid",
      payment_intent: { id: `pi_${sessionId}`, status: "processing" },
      url: null,
      amount_total: 37900,
    });
    order(id).stripe_session_id = sessionId;
  }

  it("lets the customer open a fresh Checkout and pay again", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    await apply(token, 1000);
    failedDelayedPayment(id);
    const out = await openStaffOrderCheckout(admin(), token, { origin: ORIGIN, now: NOW });
    expect(out).toMatchObject({ ok: true });
    expect(order(id).stripe_session_id).toBe("cs_1");
  });

  it("says confirming, and makes no new Checkout, while a later delayed payment is processing", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    processingAfterAnEarlierFailure(id);
    const out = await openStaffOrderCheckout(admin(), token, { origin: ORIGIN, now: NOW });
    expect(out).toMatchObject({ ok: false, status: 409, state: "confirming" });
    expect(h.created).toHaveLength(0);
  });

  it("refuses points on while a later delayed payment is processing", async () => {
    const on = inPersonOrder({ goods: 389 });
    processingAfterAnEarlierFailure(on.id);
    expect(await apply(on.token, 1000)).toMatchObject({ ok: false, code: "confirming" });
    expect(order(on.id).stripe_session_id).toBe("cs_again");
  });

  it("refuses points off while a later delayed payment is processing", async () => {
    const off = inPersonOrder({ goods: 389, customer: BO });
    await apply(off.token, 1000, BO);
    processingAfterAnEarlierFailure(off.id, "cs_again_2");
    expect(await removePayLinkPoints(admin(), off.token, { sessionCustomerId: BO, now: NOW }, deps())).toMatchObject({
      ok: false,
      code: "confirming",
    });
    expect(order(off.id).points_spent).toBe(1000);
  });

  it("does not cancel on expiry, or return the points, while a later delayed payment is processing", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    await apply(token, 1000);
    processingAfterAnEarlierFailure(id);
    h.db.order_payment_links.find((l) => l.order_id === id)!.expires_at = "2027-01-01T00:00:00Z";
    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 0, skipped: 1 });
    expect(order(id).status).toBe("payment_failed");
    expect(ledger(id, "spend_release")).toHaveLength(0);
  });

  it("lets the customer put points on", async () => {
    const first = inPersonOrder({ goods: 389 });
    failedDelayedPayment(first.id);
    expect(await apply(first.token, 1000)).toMatchObject({ ok: true });
  });

  it("lets the customer take points off", async () => {
    const second = inPersonOrder({ goods: 389, customer: BO });
    await apply(second.token, 1000, BO);
    failedDelayedPayment(second.id, "cs_delayed_2");
    expect(await removePayLinkPoints(admin(), second.token, { sessionCustomerId: BO, now: NOW }, deps())).toMatchObject({
      ok: true,
    });
  });

  it("is cancelled when its link expires, and its points come back once", async () => {
    const { id, token } = inPersonOrder({ goods: 389 });
    await apply(token, 1000);
    failedDelayedPayment(id);
    h.db.order_payment_links.find((l) => l.order_id === id)!.expires_at = "2027-01-01T00:00:00Z";
    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 1 });
    expect(order(id).status).toBe("cancelled");
    expect(ledger(id, "spend_release")).toHaveLength(1);
  });

  it("an expiry run reaches an Order behind more than a batch of Orders it must skip every run", async () => {
    for (let i = 0; i < 205; i++) {
      const waiting = `0d0d0d0d-0000-4000-8000-${String(i).padStart(12, "0")}`;
      h.sessions.set(`cs_wait_${i}`, { id: `cs_wait_${i}`, status: "complete", payment_status: "unpaid", url: null });
      h.db.orders.push({ id: waiting, status: "pending", paid_at: null, stripe_session_id: `cs_wait_${i}` });
      h.db.order_payment_links.push({ order_id: waiting, token: `wait-${i}`, expires_at: "2026-11-08T00:00:00Z" });
    }
    const { id, token } = inPersonOrder({ goods: 389 });
    await apply(token, 1000);
    h.db.order_payment_links.find((l) => l.order_id === id)!.expires_at = "2027-01-01T00:00:00Z";
    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 1, skipped: 205 });
    expect(order(id).status).toBe("cancelled");
    expect(ledger(id, "spend_release")).toHaveLength(1);
  });
});

describe("an expiry run's pages", () => {
  it("does not step past an Order because one ahead of it left the list mid-run", async () => {
    for (let i = 0; i < 199; i++) {
      const waiting = `0d0d0d0d-0000-4000-8000-${String(i).padStart(12, "0")}`;
      h.sessions.set(`cs_wait_${i}`, { id: `cs_wait_${i}`, status: "complete", payment_status: "paid", url: null });
      h.db.orders.push({ id: waiting, status: "pending", paid_at: null, stripe_session_id: `cs_wait_${i}` });
      h.db.order_payment_links.push({ order_id: waiting, token: `wait-${i}`, expires_at: "2027-01-01T00:00:00Z" });
    }
    const paidMeanwhile = inPersonOrder({ goods: 389, linkLive: false });
    h.sessions.set("cs_meanwhile", { id: "cs_meanwhile", status: "open", url: "https://checkout.stripe.com/x" });
    order(paidMeanwhile.id).stripe_session_id = "cs_meanwhile";
    h.onExpire = (id) => {
      if (id === "cs_meanwhile") order(paidMeanwhile.id).paid_at = "2027-02-01T03:59:00Z";
    };
    const due = inPersonOrder({ goods: 389, linkLive: false });

    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 1, skipped: 200 });
    expect(order(due.id).status).toBe("cancelled");
  });
});

describe("an expiry run racing Staff and the customer", () => {
  function expiredWithOpenCheckout() {
    const { id, token } = inPersonOrder({ goods: 389, linkLive: false });
    h.sessions.set("cs_open", { id: "cs_open", status: "open", url: "https://checkout.stripe.com/x" });
    order(id).stripe_session_id = "cs_open";
    return { id, token };
  }

  it("does not cancel an Order whose link Staff renewed while the run was closing its Checkout", async () => {
    const { id } = expiredWithOpenCheckout();
    h.onExpire = () => {
      h.db.order_payment_links.find((l) => l.order_id === id)!.expires_at = "2099-01-01T00:00:00Z";
    };
    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 0 });
    expect(order(id).status).toBe("pending");
    expect(h.rpcCalls.filter((c) => c.fn === "release_points")).toHaveLength(0);
  });

  it("does not cancel an Order on which a new Checkout was claimed while the run was closing the old one", async () => {
    const { id } = expiredWithOpenCheckout();
    h.onExpire = () => {
      h.sessions.set("cs_new", { id: "cs_new", status: "open", url: "https://checkout.stripe.com/y" });
      order(id).stripe_session_id = "cs_new";
    };
    expect(await expireStaffOrderLinks(admin(), NOW)).toMatchObject({ ok: true, cancelled: 0 });
    expect(order(id).status).toBe("pending");
    expect(h.rpcCalls.filter((c) => c.fn === "release_points")).toHaveLength(0);
  });
});

describe("the prompt", () => {
  const facts = (over: Partial<Parameters<typeof payPointsView>[0]> = {}): Parameters<typeof payPointsView>[0] => ({
    live: true,
    inPerson: true,
    payable: true,
    pointsSpent: 0,
    removed: false,
    ownerId: ANN,
    ownerEmail: "ann@example.com",
    sessionCustomerId: null,
    ownerIsPartner: false,
    ownerUnclaimedMigrated: false,
    ownerAvailable: 5000,
    allowance: 5000,
    ...over,
  });

  it("asks a signed-out customer with points to sign in", () => {
    expect(payPointsView(facts())).toEqual({ kind: "signIn", email: "ann@example.com" });
  });

  it("shows no prompt when the Customer has nothing to spend", () => {
    expect(payPointsView(facts({ allowance: null, ownerAvailable: 300 }))).toEqual({ kind: "none" });
    expect(payPointsView(facts({ allowance: null, ownerAvailable: 300, sessionCustomerId: BO }))).toEqual({ kind: "none" });
  });

  it("asks an unclaimed Migrated customer to sign in, even with no balance yet", () => {
    expect(payPointsView(facts({ allowance: null, ownerAvailable: 0, ownerUnclaimedMigrated: true }))).toMatchObject({ kind: "signIn" });
  });

  it("tells another account the points belong to a different email", () => {
    expect(payPointsView(facts({ sessionCustomerId: BO }))).toEqual({ kind: "otherAccount" });
  });

  it("offers the owner their allowance, and shows applied points with Take off to the owner only", () => {
    expect(payPointsView(facts({ sessionCustomerId: ANN }))).toEqual({ kind: "offer", available: 5000, points: 5000 });
    expect(payPointsView(facts({ sessionCustomerId: ANN, pointsSpent: 1000 }))).toEqual({ kind: "applied", points: 1000, canRemove: true });
    expect(payPointsView(facts({ sessionCustomerId: BO, pointsSpent: 1000 }))).toEqual({ kind: "applied", points: 1000, canRemove: false });
  });

  it("shows nothing before the effective date, for a partner, a paid Order or another Staff order", () => {
    expect(payPointsView(facts({ live: false }))).toEqual({ kind: "none" });
    expect(payPointsView(facts({ ownerIsPartner: true }))).toEqual({ kind: "none" });
    expect(payPointsView(facts({ payable: false }))).toEqual({ kind: "none" });
    expect(payPointsView(facts({ inPerson: false }))).toEqual({ kind: "none" });
  });

  it("reads the facts from the Order and the settings", async () => {
    const { token } = inPersonOrder({ goods: 389 });
    const loaded = async () => (await loadPayLinkByToken(admin(), token))!;
    expect(await readPayPointsView(admin(), await loaded(), null, NOW)).toEqual({ kind: "signIn", email: "ann@example.com" });
    settings({ points_in_person_notice_at: "2027-01-10" });
    expect(await readPayPointsView(admin(), await loaded(), null, NOW)).toEqual({ kind: "none" });
    settings();
    h.db.points_ledger = h.db.points_ledger.filter((l) => l.customer_id !== ANN);
    expect(await readPayPointsView(admin(), await loaded(), null, NOW)).toEqual({ kind: "none" });
    h.db.migrated_customers.push({ customer_id: ANN, claimed_at: null });
    expect(await readPayPointsView(admin(), await loaded(), null, NOW)).toMatchObject({ kind: "signIn" });
  });
});

describe("re-opening a cancelled Order", () => {
  it("is refused once its points went back, so it can't be paid at the lower total", async () => {
    const { whyStatusChangeRefused } = await import("@/lib/staff-orders/result-status-guard");
    const { id, token } = inPersonOrder({ goods: 389 });
    h.db.mp_config_responses = [{ id: "res-1", order_id: id }];
    await apply(token, 1000);
    order(id).status = "cancelled";
    expect(await whyStatusChangeRefused(admin(), id, "cancelled", "pending")).toBeNull();
    await releaseCancelledOrderPoints(admin(), id);
    expect(await whyStatusChangeRefused(admin(), id, "cancelled", "pending")).toMatch(/points used on this order went back/);
  });
});
