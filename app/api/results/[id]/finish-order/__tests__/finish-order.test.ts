import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { tick } from "../../accept/__tests__/result-db.fake";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  writes: [] as Array<{ table: string; op: string }>,
  failCustomers: false,
  failSleepers: false,
  failInsert: new Set<string>(),
  atSleeperWrite: null as null | { stockRows: number; resultOrderId: unknown },
  intents: {} as Record<string, { status: string; amount_received?: number }>,
  denied: false,
  captureHold: vi.fn(),
  createHeldCommissionsForOrder: vi.fn(),
  applyMilestoneProgress: vi.fn(),
  loadAssignedBuild: vi.fn(),
  incrementCouponUsage: vi.fn(),
  sendReferralEarnedEmail: vi.fn(),
  recordAdminAction: vi.fn(),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeFrom } = await import("../../accept/__tests__/result-db.fake");
  return { supabaseAdmin: () => ({ from: fakeFrom(h) }) };
});
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    paymentIntents: {
      retrieve: async (id: string) => {
        await tick();
        return { id, ...(h.intents[id] ?? { status: "requires_capture" }) };
      },
    },
    checkout: { sessions: { retrieve: vi.fn() } },
  }),
}));
vi.mock("@/lib/authorization-hold", async (orig) => ({
  ...(await orig<typeof import("@/lib/authorization-hold")>()),
  captureHold: h.captureHold,
  createTopUpCheckout: vi.fn(),
}));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async () => (h.denied ? NextResponse.json({ error: "Forbidden" }, { status: 403 }) : null),
  getAdminContext: async () => ({ userId: "u-staff", email: "staff@x.test" }),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.recordAdminAction }));
vi.mock("@/lib/results/access", () => ({ authorizeResultAccess: async () => true }));
vi.mock("@/lib/results/assigned-build", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/results/assigned-build")>()),
  loadAssignedBuild: h.loadAssignedBuild,
}));
vi.mock("@/lib/commissions/ledger", () => ({ createHeldCommissionsForOrder: h.createHeldCommissionsForOrder }));
vi.mock("@/lib/milestones/ledger", () => ({ applyMilestoneProgress: h.applyMilestoneProgress }));
vi.mock("@/lib/ecommerce/money-ledger", () => ({ recordLedgerEntry: vi.fn(), rollupOrderMoney: vi.fn() }));
vi.mock("@/lib/email/partner", () => ({ sendReferralEarnedEmail: h.sendReferralEarnedEmail }));
vi.mock("@/lib/ecommerce/discounts", () => ({ incrementCouponUsage: h.incrementCouponUsage }));

const { POST: FINISH } = await import("@/app/api/results/[id]/finish-order/route");
const { POST: ACCEPT } = await import("@/app/api/results/[id]/accept/route");
const { resultStage, bucketFor } = await import("@/lib/results/result-stage");
const { listAdminOrders } = await import("@/lib/ecommerce/admin/orders-list");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BOLSTER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TOKEN = "11111111-1111-4111-8111-111111111111";
const LONG_AGO = "2026-12-01T00:00:00Z";

const finish = (id = ID, body: unknown = {}) =>
  FINISH(
    new Request(`https://x.test/api/results/${id}/finish-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

const count = (table: string) => h.db[table]?.length ?? 0;
const row = (id: string) => h.db.mp_config_responses.find((r) => r.id === id)!;
const timeline = () => h.db.order_timeline ?? [];

const pillowBuild = {
  ok: true,
  lines: [
    { item_id: 1, quantity: 1, role: "composed" },
    { item_id: 2, quantity: 2, role: "filling" },
  ],
  cogs: 30,
  pricing: { goods: 100, services: 0, subtotal: 100, discount: 0, shipping: 10, tax: 0, total: 110 },
  serviceLines: [],
  basePrice: 90,
  shortages: [],
  nameByItem: new Map(),
  fillingPlacements: [],
};
const bolsterBuild = {
  ...pillowBuild,
  lines: [{ item_id: 9, quantity: 1, role: "composed" }],
  cogs: 12,
  pricing: { goods: 60, services: 0, subtotal: 60, discount: 0, shipping: 0, tax: 0, total: 60 },
};

const resultRow = (extra: Row = {}): Row => ({
  id: ID,
  status: "accepted",
  source: "online_purchase",
  product_type: "pillow",
  assigned_size: "M",
  assigned_tier: "premium",
  assigned_length: null,
  filling_template_id: 7,
  preference_lines: [],
  addon_lines: [],
  shipping_method: "standard",
  shipping_address: { line1: "1 Road", city: "Singapore", postal_code: "000001", country: "SG" },
  authorized_amount: 120,
  final_amount: null,
  currency: "SGD",
  payment_intent_id: "pi_hold",
  topup_payment_intent_id: null,
  topup_paid_at: null,
  customer_email: "ada@x.test",
  customer_id: "cust-ada",
  access_token: TOKEN,
  order_id: null,
  partner_id: "partner-1",
  ref_code: "REF1",
  attribution_source: "link",
  coupon_id: null,
  coupon_code: null,
  paired_build_id: null,
  last_moved_at: LONG_AGO,
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.db = { mp_config_responses: [resultRow()] };
  h.writes = [];
  h.failCustomers = false;
  h.failSleepers = false;
  h.failInsert = new Set();
  h.atSleeperWrite = null;
  h.denied = false;
  h.intents = { pi_hold: { status: "succeeded", amount_received: 11000 } };
  h.incrementCouponUsage.mockResolvedValue(true);
  h.createHeldCommissionsForOrder.mockResolvedValue(true);
  h.loadAssignedBuild.mockImplementation(async (_admin: unknown, r: Row) =>
    r.product_type === "bolster" ? bolsterBuild : pillowBuild,
  );
});

describe("Finish this Order: nothing was taken", () => {
  it("hands the Result back to the customer as assigned, makes no Order and says so", async () => {
    h.intents = { pi_hold: { status: "requires_capture", amount_received: 0 } };
    const res = await finish();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ outcome: "released" });
    expect(row(ID)).toMatchObject({ status: "assigned", order_id: null });
    expect(count("orders")).toBe(0);
    expect(h.captureHold).not.toHaveBeenCalled();
  });
});

describe("Finish this Order: an Order already carries the payment", () => {
  it("links the Result to that Order and creates nothing", async () => {
    h.db.orders = [{ id: "order-early", order_number: "MP-1", payment_reference: "pi_hold", status: "confirmed" }];
    h.db.order_items = [{ id: "oi-1", order_id: "order-early" }];
    const res = await finish();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ outcome: "linked", orderId: "order-early" });
    expect(row(ID)).toMatchObject({ status: "captured", order_id: "order-early", final_amount: 110 });
    expect(count("orders")).toBe(1);
    expect(count("order_items")).toBe(1);
    expect(count("inventory_transactions")).toBe(0);
    expect(h.createHeldCommissionsForOrder).not.toHaveBeenCalled();
    expect(h.sendReferralEarnedEmail).not.toHaveBeenCalled();
    expect(timeline()).toHaveLength(1);
    expect(timeline()[0]).toMatchObject({ order_id: "order-early" });
    expect(String(timeline()[0].message)).toContain("staff@x.test");
    expect(h.captureHold).not.toHaveBeenCalled();
  });

  it("links the Order an interrupted accept had already put on the Result", async () => {
    h.db.mp_config_responses = [resultRow({ order_id: "order-early" })];
    h.db.orders = [{ id: "order-early", order_number: "MP-1", payment_reference: "pi_hold", status: "confirmed" }];
    h.db.order_items = [{ id: "oi-1", order_id: "order-early" }];
    expect(await (await finish()).json()).toMatchObject({ outcome: "linked", orderId: "order-early" });
    expect(row(ID)).toMatchObject({ status: "captured", order_id: "order-early" });
    expect(count("orders")).toBe(1);
  });

  it("refuses to link an Order that has no lines, and changes nothing", async () => {
    h.db.orders = [{ id: "order-early", order_number: "MP-1", payment_reference: "pi_hold", status: "confirmed" }];
    const res = await finish();
    expect(res.status).toBe(409);
    expect(row(ID)).toMatchObject({ status: "accepted", order_id: null });
    expect(timeline()).toHaveLength(0);
  });
});

describe("Finish this Order: the money was taken and there is no Order", () => {
  it("creates the Order as accept does, without a second capture", async () => {
    const res = await finish();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ outcome: "created", orderId: "orders-1" });
    expect(h.captureHold).not.toHaveBeenCalled();
    expect(count("orders")).toBe(1);
    expect(h.db.orders[0]).toMatchObject({
      status: "confirmed",
      total: 110,
      subtotal: 100,
      shipping_amount: 10,
      payment_reference: "pi_hold",
      amount_captured: 110,
      customer_id: "cust-ada",
      partner_id: "partner-1",
    });
    expect(h.db.order_items).toHaveLength(1);
    expect(count("inventory_transactions")).toBe(2);
    expect(h.createHeldCommissionsForOrder).toHaveBeenCalledOnce();
    expect(h.sendReferralEarnedEmail).toHaveBeenCalledOnce();
    expect(row(ID)).toMatchObject({ status: "captured", order_id: "orders-1", final_amount: 110 });
    expect(timeline()).toHaveLength(1);
    expect(String(timeline()[0].message)).toContain("staff@x.test");
  });

  it("counts the discount code once", async () => {
    h.db.mp_config_responses = [resultRow({ coupon_id: "coupon-10", coupon_code: "SAVE10" })];
    await Promise.all([finish(), finish()]);
    expect(h.incrementCouponUsage).toHaveBeenCalledTimes(1);
  });

  it("pressed twice at once makes one Order, one stock deduction, one timeline line and one referral email", async () => {
    const responses = await Promise.all([finish(), finish()]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(count("orders")).toBe(1);
    expect(h.db.order_items).toHaveLength(1);
    expect(count("inventory_transactions")).toBe(2);
    expect(timeline()).toHaveLength(1);
    expect(h.createHeldCommissionsForOrder).toHaveBeenCalledOnce();
    expect(h.sendReferralEarnedEmail).toHaveBeenCalledOnce();
    expect(row(ID)).toMatchObject({ status: "captured", order_id: h.db.orders[0].id });
    expect(h.captureHold).not.toHaveBeenCalled();
  });

  it("pressed again after it finished returns the same Order and writes nothing", async () => {
    await finish();
    const writes = h.writes.length;
    vi.clearAllMocks();
    const again = await finish();
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ outcome: "already_finished", orderId: "orders-1" });
    expect(h.writes.length).toBe(writes);
    expect(count("orders")).toBe(1);
    expect(h.recordAdminAction).not.toHaveBeenCalled();
  });

  it("refuses when Stripe took a different total, and creates nothing", async () => {
    h.intents = { pi_hold: { status: "succeeded", amount_received: 9000 } };
    const res = await finish();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "capture_mismatch" });
    expect(count("orders")).toBe(0);
    expect(row(ID)).toMatchObject({ status: "accepted", order_id: null });
  });

  it("the finished Result is Done and its Order is listed under Custom builds", async () => {
    await finish();
    const r = row(ID);
    const order = h.db.orders[0];
    const facts = r as unknown as Parameters<typeof resultStage>[0];
    const stage = resultStage({ ...facts, order: { status: order.status as string, delivered_at: null } });
    expect(bucketFor({ ...stage, status: r.status as string, order_id: r.order_id as string, order: { status: order.status as string, paid_at: order.paid_at as string } })).toBe("done");
    const listed = await listAdminOrders({ custom: "1", limit: "100" }, { canSeeCost: false });
    expect(listed.status).toBe(200);
    expect((listed.body as { rows: Array<{ id: string }> }).rows.map((o) => o.id)).toEqual([order.id]);
  });
});

describe("Finish this Order: a Paired build", () => {
  beforeEach(() => {
    h.db.mp_config_responses = [
      resultRow({ paired_build_id: ID }),
      resultRow({
        id: BOLSTER,
        product_type: "bolster",
        assigned_size: null,
        assigned_tier: null,
        assigned_length: "medium",
        authorized_amount: 60,
        paired_build_id: ID,
      }),
    ];
    h.intents = { pi_hold: { status: "succeeded", amount_received: 17000 } };
  });

  it("finishes both members into one Order with a line each", async () => {
    expect(await (await finish()).json()).toMatchObject({ outcome: "created" });
    expect(count("orders")).toBe(1);
    expect(h.db.orders[0]).toMatchObject({ total: 170, amount_captured: 170 });
    expect(h.db.order_items).toHaveLength(2);
    expect(row(ID)).toMatchObject({ status: "captured", order_id: "orders-1", final_amount: 110 });
    expect(row(BOLSTER)).toMatchObject({ status: "captured", order_id: "orders-1", final_amount: 60 });
    expect(h.captureHold).not.toHaveBeenCalled();
  });

  it("pressed on the Mbolster's page finishes the pair on its Mpillow", async () => {
    expect((await finish(BOLSTER)).status).toBe(200);
    expect(count("orders")).toBe(1);
    expect(row(ID).status).toBe("captured");
    expect(row(BOLSTER).status).toBe("captured");
  });

  it("hands both back when nothing was taken", async () => {
    h.intents = { pi_hold: { status: "requires_capture" } };
    expect(await (await finish()).json()).toMatchObject({ outcome: "released" });
    expect(row(ID).status).toBe("assigned");
    expect(row(BOLSTER).status).toBe("assigned");
  });

  it("links both members to an Order that already carries the payment", async () => {
    h.db.orders = [{ id: "order-early", order_number: "MP-1", payment_reference: "pi_hold", status: "confirmed" }];
    h.db.order_items = [{ id: "oi-1", order_id: "order-early" }];
    expect(await (await finish()).json()).toMatchObject({ outcome: "linked" });
    expect(row(ID)).toMatchObject({ status: "captured", order_id: "order-early", final_amount: 110 });
    expect(row(BOLSTER)).toMatchObject({ status: "captured", order_id: "order-early", final_amount: 60 });
  });
});

describe("Finish this Order: who may press it, and when", () => {
  it("needs the Results permission", async () => {
    h.denied = true;
    expect((await finish()).status).toBe(403);
    expect(row(ID)).toMatchObject({ status: "accepted", order_id: null });
    expect(h.writes).toEqual([]);
  });

  it("refuses an id that is not a Result id, and a body it does not expect", async () => {
    expect((await finish("not-a-uuid")).status).toBe(400);
    expect((await finish(ID, { amount: 1 })).status).toBe(400);
    expect(h.writes).toEqual([]);
  });

  it("refuses a Result that is not accepted", async () => {
    h.db.mp_config_responses = [resultRow({ status: "assigned" })];
    expect((await finish()).status).toBe(409);
    expect(h.writes).toEqual([]);
  });

  it("waits while an accept may still be running", async () => {
    h.db.mp_config_responses = [resultRow({ last_moved_at: new Date().toISOString() })];
    const res = await finish();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "accept_may_be_running" });
    expect(h.writes).toEqual([]);
  });
});

describe("Accept and Finish this Order together make one Order", () => {
  it("an accept that failed after the capture is finished once, with every side effect once", async () => {
    h.db.mp_config_responses = [resultRow({ status: "assigned", customer_id: null })];
    h.intents = { pi_hold: { status: "requires_capture" } };
    h.captureHold.mockImplementation(async () => {
      h.intents.pi_hold = { status: "succeeded", amount_received: 11000 };
    });
    h.failInsert.add("orders");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const accepted = await ACCEPT(
      new Request(`https://x.test/api/results/${ID}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: TOKEN }),
      }),
      { params: Promise.resolve({ id: ID }) },
    );
    quiet.mockRestore();
    expect(accepted.status).toBe(500);
    expect(row(ID)).toMatchObject({ status: "accepted", order_id: null });
    expect(h.captureHold).toHaveBeenCalledOnce();

    h.failInsert.clear();
    expect(await (await finish()).json()).toMatchObject({ outcome: "created" });
    expect(await (await finish()).json()).toMatchObject({ outcome: "already_finished" });

    expect(h.captureHold).toHaveBeenCalledOnce();
    expect(count("orders")).toBe(1);
    expect(count("customers")).toBe(1);
    expect(count("inventory_transactions")).toBe(2);
    expect(h.createHeldCommissionsForOrder).toHaveBeenCalledOnce();
    expect(h.sendReferralEarnedEmail).toHaveBeenCalledOnce();
    expect(timeline()).toHaveLength(1);
    expect(row(ID)).toMatchObject({ status: "captured", order_id: "orders-1" });
  });
});
