import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { CUSTOMER, EAR_PAD, STUDIO, seedStaffOrderDb, staffOrderAdmin } from "./harness";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  coupon: null as null | Row,
  couponOff: 0,
  partner: false,
  pointsDown: false,
  reserve: null as null | string,
  loseReserveAnswer: false,
  reserveDown: false,
  sent: [] as Array<{ text: string; html: string }>,
}));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => admin() }));
vi.mock("@/lib/locations", () => ({
  getLocation: async (id: string) => ({ id, name: "Mpillow Studio", type: "own", address: "200 Middle Road", postalCode: "188980", visible: false, bookable: true }),
  getLocations: async () => [],
}));
vi.mock("@/lib/ecommerce/discounts", () => ({
  findActiveCoupon: async () => h.coupon,
  checkCoupon: async () => ({ valid: true, discount_amount: h.couponOff, coupon: h.coupon }),
}));
vi.mock("@/lib/ecommerce/tax", async (orig) => ({
  ...(await orig<typeof import("@/lib/ecommerce/tax")>()),
  resolveTaxRuleForRegion: async () => null,
}));
vi.mock("@/lib/shipping/quote", () => ({ quoteShippingMethods: vi.fn() }));
vi.mock("@/lib/shipping/settings", () => ({ readShippingSettings: vi.fn() }));
vi.mock("@/lib/ecommerce/order-line-cost", () => ({
  orderLinesCosts: async (_: unknown, lines: Row[]) => lines.map(() => ({ unit_cost: 10, total_cost: 10 })),
}));
vi.mock("@/lib/stripe/client", () => ({ getStripe: () => ({}) }));

const { quoteStaffOrder } = await import("@/lib/staff-orders/quote");
const { createStaffOrder } = await import("@/lib/staff-orders/create");
const { loadStaffOrderOptions } = await import("@/lib/staff-orders/options");
const { pointsBase } = await import("@/lib/staff-orders/order-points");
const { buildsPointsNote } = await import("@/lib/staff-orders/shared");
const { releaseCancelledOrderPoints } = await import("@/lib/staff-orders/points");
const { whyStatusChangeRefused } = await import("@/lib/staff-orders/result-status-guard");
const { sendPaymentRequest } = await import("@/lib/staff-orders/send");
const { markStaffOrderPaid } = await import("@/lib/staff-orders/mark-paid");
const { openStaffOrderCheckout } = await import("@/lib/staff-orders/checkout");
const { setEmailTransport } = await import("@/lib/email");

const NOW = new Date("2026-12-25T04:00:00Z");
const ACTOR = { userId: "user-1", email: "staff@mpillow.test" };
const balance = () => (h.db.points_ledger ?? []).reduce((t, r) => t + Number(r.points), 0);
const ledger = (kind: string) => h.db.points_ledger.filter((r) => r.kind === kind);

function rpc(fn: string, args: Row) {
  const ok = (data: unknown) => Promise.resolve({ data, error: null });
  const order = h.db.orders.find((o) => o.id === args.p_order_id);
  if (h.pointsDown) return Promise.resolve({ data: null, error: { message: "down" } });
  if (fn === "points_balance") return ok([{ available: balance(), pending: 0 }]);
  if (fn === "is_partner_customer") return ok(h.partner);
  if (fn === "reserve_points") {
    if (h.reserveDown) return Promise.resolve({ data: null, error: { message: "no connection" } });
    if (h.reserve) return ok(h.reserve);
    if (!order || order.status !== "pending" || order.points_spent !== args.p_points) return ok("order");
    if (balance() < Number(args.p_points)) return ok("insufficient");
    h.db.points_ledger.push({ id: "spend-1", customer_id: CUSTOMER, order_id: order.id, kind: "spend", points: -Number(args.p_points) });
    return h.loseReserveAnswer ? Promise.resolve({ data: null, error: { message: "timed out" } }) : ok("reserved");
  }
  if (fn === "release_points") {
    const spend = ledger("spend").find((r) => r.order_id === order?.id);
    if (order?.status !== "cancelled" || !spend || ledger("spend_release").length) return ok(false);
    h.db.points_ledger.push({ ...spend, id: "release-1", kind: "spend_release", points: -Number(spend.points) });
    return ok(true);
  }
  return Promise.resolve({ data: null, error: { message: `no ${fn}` } });
}
const admin = () => ({ ...staffOrderAdmin(h.db), rpc }) as never;

const quote = (extra: Row = {}) =>
  quoteStaffOrder(
    admin(),
    {
      customer_id: CUSTOMER,
      goods: [{ variant_id: EAR_PAD, quantity: 2 }],
      builds: [],
      services: [],
      delivery: { kind: "studio", location_id: STUDIO },
      ...extra,
    } as Parameters<typeof quoteStaffOrder>[1],
    NOW,
  );
async function quoted(extra: Row = {}) {
  const out = await quote(extra);
  if (!out.ok) throw new Error(out.error);
  return out.quote;
}
const make = async (extra: Row = {}) => createStaffOrder(admin(), await quoted(extra), ACTOR, NOW);
const setting = (key: string, value: string) => {
  h.db.site_settings = [...h.db.site_settings.filter((r) => r.key !== key), { key, value }];
};

beforeEach(() => {
  h.db = seedStaffOrderDb();
  h.db.site_settings = [
    { key: "points_enabled", value: "true" },
    { key: "points_launch_at", value: "2026-11-16T00:00:00Z" },
    { key: "points_min_redeem", value: "100" },
    { key: "points_max_share", value: "0.5" },
    { key: "points_in_person_notice_at", value: "2026-12-17" },
  ];
  h.db.points_ledger = [{ id: "l-1", customer_id: CUSTOMER, order_id: null, kind: "adjust", points: 5000 }];
  h.coupon = null;
  h.couponOff = 0;
  h.partner = false;
  h.pointsDown = false;
  h.reserve = null;
  h.loseReserveAnswer = false;
  h.reserveDown = false;
  h.sent = [];
  setEmailTransport({
    name: "test",
    send: async (email) => {
      h.sent.push(email);
      return { id: "m-1" };
    },
  });
});

describe("points on a Staff order: the price", () => {
  it("offers the most the order can take, and takes nothing off until asked", async () => {
    expect(await quoted()).toMatchObject({ total: 78, discountAmount: 0, points: { spent: 0, discount: 0, max: 3900 } });
  });

  it("takes them off with the total, beside the line and code discounts", async () => {
    h.coupon = { id: "c-1", code: "WELCOME10", discount_type: "fixed_amount" };
    h.couponOff = 8;
    const q = await quoted({
      goods: [{ variant_id: EAR_PAD, quantity: 2, discount: { kind: "amount", value: 10 } }],
      code: "WELCOME10",
      points: 1000,
    });
    expect(q.points).toEqual({ spent: 1000, discount: 10, max: 3000 });
    expect(q).toMatchObject({ lineDiscountAmount: 10, codeDiscountAmount: 8, discountAmount: 28, total: 50 });
  });

  it("never counts a service fee towards the cap", async () => {
    const q = await quoted({ services: [{ key: "readjustment", quantity: 5 }] });
    expect(q.points?.max).toBe(3900);
    const only = await quote({ goods: [], services: [{ key: "readjustment", quantity: 1 }], points: 100 });
    expect(only).toMatchObject({ ok: false, error: "This order is too small to use points." });
  });

  it.each([
    ["more than the cap", 4000, "This order can take at most 3,900 points (S$39.00)."],
    ["more than the customer has", 6000, "Ada Tan has 5,000 points (S$50.00) to use."],
    ["not whole dollars", 150, "Points are used in steps of 100 (S$1)."],
  ])("refuses %s", async (_, points, error) => {
    expect(await quote({ points })).toEqual({ ok: false, status: 400, error });
  });

  it("refuses points below the minimum", async () => {
    setting("points_min_redeem", "500");
    expect(await quote({ points: 100 })).toMatchObject({ ok: false, error: "Use at least 500 points (S$5.00)." });
  });

  it("offers none to a partner or while points are off, and refuses them if asked", async () => {
    h.partner = true;
    expect((await quoted()).points).toBeNull();
    expect(await quote({ points: 100 })).toMatchObject({ ok: false, error: "Partners can't use points." });
    h.partner = false;
    setting("points_enabled", "false");
    expect((await quoted()).points).toBeNull();
    expect(await quote({ points: 100 })).toMatchObject({ ok: false, error: "Points can't be used right now." });
  });

  it("still prices an order without points when the balance cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.pointsDown = true;
    expect(await quoted()).toMatchObject({ total: 78, points: null });
    expect(await quote({ points: 100 })).toMatchObject({ ok: false, status: 503 });
    expect((await loadStaffOrderOptions(admin(), CUSTOMER)).points).toBeNull();
  });

  it("leaves a built pillow out until the day the points terms give", () => {
    const line = (unitPrice: number, build?: object) => ({ kind: "goods", unitPrice, quantity: 1, build }) as never;
    const lines = [line(40), line(200, {})];
    expect(pointsBase(lines, 0, false)).toBe(40);
    expect(pointsBase(lines, 50, false)).toBe(0);
    expect(pointsBase(lines, 50, true)).toBe(190);
    expect(buildsPointsNote({ buildsLive: true, buildsFrom: null })).toBeNull();
    expect(buildsPointsNote({ buildsLive: false, buildsFrom: "2027-01-15T16:00:00.000Z" })).toContain("until 16 Jan 2027");
  });
});

describe("points on a Staff order: making it", () => {
  it("holds the points and writes them on the order", async () => {
    const made = await make({ points: 1000 });
    if (!made.ok) throw new Error(made.error);
    expect(h.db.orders[0]).toMatchObject({ points_spent: 1000, points_discount: 10, discount_amount: 10, total: 68 });
    expect(balance()).toBe(4000);
    expect(h.db.order_timeline[0].message).toContain("staff@mpillow.test used 1,000 points (S$10.00) of the customer's points.");
  });

  it("shows them apart from a discount in the payment request", async () => {
    const made = await make({ points: 1000 });
    if (!made.ok) throw new Error(made.error);
    await sendPaymentRequest(admin(), made.orderId, { origin: "https://x.test", actorEmail: ACTOR.email, now: NOW });
    expect(h.sent[0].text).toContain("Points used (1,000): ");
    expect(h.sent[0].text).not.toContain("Discount:");
  });

  it("makes no order when the balance was spent meanwhile", async () => {
    const q = await quoted({ points: 1000 });
    h.db.points_ledger.push({ id: "l-2", customer_id: CUSTOMER, order_id: "other", kind: "spend", points: -4500 });
    expect(await createStaffOrder(admin(), q, ACTOR, NOW)).toMatchObject({ ok: false, status: 409, error: expect.stringContaining("balance has changed") });
    expect(h.db.orders).toHaveLength(0);
    expect(balance()).toBe(500);
  });

  it("gives the points back when the answer to holding them is lost, and leaves nothing payable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.loseReserveAnswer = true;
    expect(await make({ points: 1000 })).toMatchObject({ ok: false, status: 500 });
    expect(h.db.orders[0].status).toBe("cancelled");
    expect(balance()).toBe(5000);
  });

  it("never lets an order whose points were never taken be re-opened, marked paid or paid by its link", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.reserveDown = true;
    expect(await make({ points: 1000 })).toMatchObject({ ok: false, status: 500 });
    const order = h.db.orders[0];
    expect(balance()).toBe(5000);
    expect(await whyStatusChangeRefused(admin(), String(order.id), "cancelled", "pending")).toMatch(/can't be re-opened/);

    order.status = "pending";
    const cash = { kind: "outside", method: "cash" } as const;
    expect(await markStaffOrderPaid(admin(), String(order.id), cash, ACTOR, NOW)).toMatchObject({ ok: false, status: 409 });
    const token = String(h.db.order_payment_links[0].token);
    expect(await openStaffOrderCheckout(admin(), token, { origin: "https://x.test", now: NOW })).toMatchObject({ ok: false, status: 409 });
  });

  it("asks nothing of the ledger for an order without points", async () => {
    h.reserve = "order";
    expect((await make()).ok).toBe(true);
    expect(h.db.orders[0]).not.toHaveProperty("points_spent");
  });

  it("returns them on cancel, once, and then refuses to re-open the order", async () => {
    const made = await make({ points: 1000 });
    if (!made.ok) throw new Error(made.error);
    h.db.orders[0].status = "cancelled";
    expect(await whyStatusChangeRefused(admin(), made.orderId, "cancelled", "pending")).toBeNull();
    await releaseCancelledOrderPoints(admin(), made.orderId);
    await releaseCancelledOrderPoints(admin(), made.orderId);
    expect(balance()).toBe(5000);
    expect(await whyStatusChangeRefused(admin(), made.orderId, "cancelled", "pending")).toMatch(/went back to the customer/);
  });
});
