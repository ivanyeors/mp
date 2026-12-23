import { beforeEach, describe, expect, it, vi } from "vitest";
import { whyNotPendingPoints } from "@/lib/points/__tests__/earns-points";
import { tick } from "./result-db.fake";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  writes: [] as Array<{ table: string; op: string }>,
  failCustomers: false,
  failSleepers: false,
  failInsert: new Set<string>(),
  failUpdate: null as null | ((table: string, patch: Row) => string | null),
  onInsert: null as null | ((table: string) => void),
  atSleeperWrite: null as null | { stockRows: number; resultOrderId: unknown },
  piStatus: "requires_capture",
  retrieves: 0,
  failRetrieveAt: null as number | null,
  captureHold: vi.fn(),
  createHeldCommissionsForOrder: vi.fn(),
  applyMilestoneProgress: vi.fn(),
  loadAssignedBuild: vi.fn(),
  sessionsRetrieve: vi.fn(),
  incrementCouponUsage: vi.fn(),
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeFrom, fakeRpc } = await import("./result-db.fake");
  return { supabaseAdmin: () => ({ from: fakeFrom(h), rpc: fakeRpc(h) }) };
});
vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({
    paymentIntents: {
      retrieve: async (id: string) => {
        h.retrieves += 1;
        if (h.retrieves === h.failRetrieveAt) throw new Error("Stripe timed out");
        return { id, status: h.piStatus };
      },
    },
    checkout: { sessions: { retrieve: h.sessionsRetrieve } },
  }),
}));
vi.mock("@/lib/authorization-hold", async (orig) => ({
  ...(await orig<typeof import("@/lib/authorization-hold")>()),
  captureHold: h.captureHold,
  createTopUpCheckout: vi.fn(),
}));
vi.mock("@/lib/results/access", () => ({
  authorizeResultAccess: async () => true,
  resultEmailForCaller: async (row: { customer_email: string | null }) => row.customer_email,
}));
vi.mock("@/lib/results/assigned-build", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/results/assigned-build")>()),
  loadAssignedBuild: h.loadAssignedBuild,
}));
vi.mock("@/lib/commissions/ledger", () => ({
  createHeldCommissionsForOrder: h.createHeldCommissionsForOrder,
}));
vi.mock("@/lib/milestones/ledger", () => ({ applyMilestoneProgress: h.applyMilestoneProgress }));
vi.mock("@/lib/ecommerce/money-ledger", () => ({
  recordLedgerEntry: vi.fn(),
  rollupOrderMoney: vi.fn(),
}));
vi.mock("@/lib/email/partner", () => ({ sendReferralEarnedEmail: vi.fn() }));
vi.mock("@/lib/ecommerce/discounts", () => ({ incrementCouponUsage: h.incrementCouponUsage }));

const { POST } = await import("@/app/api/results/[id]/accept/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN = "11111111-1111-4111-8111-111111111111";

const accept = (body: Row = {}) =>
  POST(
    new Request(`https://x.test/api/results/${ID}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: TOKEN, ...body }),
    }),
    { params: Promise.resolve({ id: ID }) },
  );

const count = (table: string) => h.db[table]?.length ?? 0;
const result = () => h.db.mp_config_responses[0];

const assignedRow = (extra: Row = {}): Row => ({
  id: ID,
  status: "assigned",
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
  customer_id: null,
  access_token: TOKEN,
  order_id: null,
  partner_id: "partner-1",
  ref_code: "REF1",
  attribution_source: "link",
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.db = { mp_config_responses: [assignedRow()] };
  h.writes = [];
  h.failCustomers = false;
  h.failSleepers = false;
  h.failInsert = new Set();
  h.failUpdate = null;
  h.onInsert = null;
  h.retrieves = 0;
  h.failRetrieveAt = null;
  h.atSleeperWrite = null;
  h.piStatus = "requires_capture";
  h.incrementCouponUsage.mockResolvedValue(true);
  h.captureHold.mockImplementation(async () => {
    await tick();
    h.piStatus = "succeeded";
  });
  h.loadAssignedBuild.mockResolvedValue({
    ok: true,
    lines: [
      { item_id: 1, quantity: 1, role: "composed" },
      { item_id: 2, quantity: 2, role: "filling" },
    ],
    cogs: 30,
    pricing: { goods: 100, services: 0, subtotal: 100, lineDiscounts: 0, discount: 0, shipping: 10, tax: 0, total: 110 },
    serviceLines: [],
    basePrice: 90,
    shortages: [],
    nameByItem: new Map(),
    fillingPlacements: [],
  });
});

describe("POST /api/results/[id]/accept — exactly once", () => {
  it("writes the discount code onto the Order and counts its use once (ADR 0033)", async () => {
    h.db.mp_config_responses = [assignedRow({ coupon_id: "coupon-10", coupon_code: "SAVE10" })];
    h.loadAssignedBuild.mockResolvedValue({
      ok: true,
      lines: [{ item_id: 1, quantity: 1, role: "composed" }],
      cogs: 30,
      pricing: { goods: 100, services: 0, subtotal: 100, lineDiscounts: 0, discount: 10, shipping: 10, tax: 0, total: 100 },
      serviceLines: [],
      basePrice: 90,
      shortages: [],
      nameByItem: new Map(),
      fillingPlacements: [],
    });
    await Promise.all([accept(), accept()]);
    expect(count("orders")).toBe(1);
    expect(h.db.orders[0]).toMatchObject({
      subtotal: 100,
      discount_amount: 10,
      shipping_amount: 10,
      total: 100,
      coupon_id: "coupon-10",
      coupon_code: "SAVE10",
    });
    expect(h.incrementCouponUsage).toHaveBeenCalledTimes(1);
    expect(h.incrementCouponUsage).toHaveBeenCalledWith("coupon-10");
  });

  it("MONEY: Staff's add-on discounts come off the Order, and the hold captures the discounted total", async () => {
    h.loadAssignedBuild.mockResolvedValue({
      ok: true,
      lines: [{ item_id: 1, quantity: 1, role: "composed" }],
      cogs: 30,
      pricing: { goods: 100, services: 0, subtotal: 100, lineDiscounts: 25, discount: 0, shipping: 10, tax: 0, total: 85 },
      serviceLines: [],
      basePrice: 90,
      shortages: [],
      nameByItem: new Map(),
      fillingPlacements: [],
    });
    await accept();
    expect(h.db.orders[0]).toMatchObject({ subtotal: 100, discount_amount: 25, shipping_amount: 10, total: 85, coupon_code: null });
    expect(h.db.order_items[0]).toMatchObject({ total_price: 100, discount_amount: 25 });
    expect(h.captureHold).toHaveBeenCalledExactlyOnceWith(expect.anything(), 85);
  });

  it("writes no coupon and counts nothing for a Result without a code", async () => {
    await accept();
    expect(h.db.orders[0]).toMatchObject({ discount_amount: 0, coupon_id: null, coupon_code: null });
    expect(h.incrementCouponUsage).not.toHaveBeenCalled();
  });

  it("two concurrent accepts make one Order, one stock deduction and one commission", async () => {
    const responses = await Promise.all([accept(), accept()]);

    expect(count("orders")).toBe(1);
    expect(count("inventory_transactions")).toBe(2);
    expect(h.createHeldCommissionsForOrder).toHaveBeenCalledOnce();
    expect(h.applyMilestoneProgress).toHaveBeenCalledOnce();
    expect(h.captureHold).toHaveBeenCalledOnce();

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect(result()).toMatchObject({ status: "captured", order_id: "orders-1" });
  });

  it("two concurrent accepts on a no-hold Result settled by a top-up make one Order", async () => {
    h.db.mp_config_responses = [assignedRow({ payment_intent_id: null, authorized_amount: null })];
    h.sessionsRetrieve.mockResolvedValue({
      metadata: { result_id: ID, purpose: "result_topup" },
      payment_status: "paid",
      amount_total: 11000,
      payment_intent: "pi_topup",
    });

    await Promise.all([accept({ topupSessionId: "cs_1" }), accept({ topupSessionId: "cs_1" })]);

    expect(count("orders")).toBe(1);
    expect(count("inventory_transactions")).toBe(2);
    expect(h.createHeldCommissionsForOrder).toHaveBeenCalledOnce();
    expect(h.captureHold).not.toHaveBeenCalled();
  });

  it("a quote with no card behind it is not credited: the whole total is a Balance payment", async () => {
    h.db.mp_config_responses = [assignedRow({ payment_intent_id: null, authorized_amount: 100 })];
    h.sessionsRetrieve.mockResolvedValue({
      metadata: { result_id: ID, purpose: "result_topup" },
      payment_status: "paid",
      amount_total: 1000,
      payment_intent: "pi_short",
    });
    expect((await accept({ topupSessionId: "cs_short" })).status).not.toBe(200);
    expect(count("orders")).toBe(0);

    h.sessionsRetrieve.mockResolvedValue({
      metadata: { result_id: ID, purpose: "result_topup" },
      payment_status: "paid",
      amount_total: 11000,
      payment_intent: "pi_full",
    });
    expect((await accept({ topupSessionId: "cs_full" })).status).toBe(200);
    expect(count("orders")).toBe(1);
    expect(h.captureHold).not.toHaveBeenCalled();
  });

  it("a second accept after success returns the same Order and writes nothing", async () => {
    const first = await accept();
    const { orderId } = await first.json();
    expect(orderId).toBe("orders-1");

    const writesBefore = h.writes.length;
    vi.clearAllMocks();

    const second = await accept();
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ ok: true, orderId });
    expect(h.writes.length).toBe(writesBefore);
    expect(count("orders")).toBe(1);
    expect(h.captureHold).not.toHaveBeenCalled();
    expect(h.createHeldCommissionsForOrder).not.toHaveBeenCalled();
  });

  it("when capture fails the claim is handed back and a later accept succeeds", async () => {
    h.captureHold.mockRejectedValueOnce(new Error("card_declined"));

    const failed = await accept();
    expect(failed.status).toBe(502);
    expect(count("orders")).toBe(0);
    expect(result()).toMatchObject({ status: "assigned", order_id: null });

    const retry = await accept();
    expect(retry.status).toBe(200);
    expect(count("orders")).toBe(1);
    expect(result()).toMatchObject({ status: "captured", order_id: "orders-1" });
  });
});

describe("POST /api/results/[id]/accept — Service fee lines (ADR 0024)", () => {
  it("writes the Measurement service as its own line, so the Order's lines sum to its subtotal", async () => {
    h.db.mp_config_responses = [assignedRow({ authorized_amount: 170 })];
    h.loadAssignedBuild.mockResolvedValue({
      ok: true,
      lines: [
        { item_id: 1, quantity: 1, role: "composed" },
        { item_id: 2, quantity: 2, role: "filling" },
      ],
      cogs: 30,
      pricing: { goods: 100, services: 50, subtotal: 150, lineDiscounts: 0, discount: 0, shipping: 10, tax: 0, total: 160 },
      serviceLines: [
        { key: "measurement_premium", label: "Measurement service (Premium)", msrp: 50, costPrice: null },
      ],
      basePrice: 90,
      shortages: [],
      nameByItem: new Map(),
      fillingPlacements: [],
    });

    const res = await accept();
    expect(res.status).toBe(200);

    const order = h.db.orders[0];
    const items = h.db.order_items;
    expect(items).toHaveLength(2);
    const [build, service] = items;
    expect(build).toMatchObject({ unit_price: 100, total_price: 100 });
    expect(build.kind).toBeUndefined();
    expect(service).toMatchObject({
      kind: "service",
      service_key: "measurement_premium",
      sku: "SERVICE-MEASUREMENT-PREMIUM",
      product_title: "Measurement service (Premium)",
      variant_id: null,
      quantity: 1,
      unit_price: 50,
      total_price: 50,
    });
    const lineSum = items.reduce((s, r) => s + Number(r.total_price), 0);
    expect(lineSum).toBe(order.subtotal);
    expect(order).toMatchObject({ subtotal: 150, total: 160 });
    expect(count("inventory_transactions")).toBe(2);
  });

  it("writes no fee line for a Result whose stored total was priced before the fee existed", async () => {
    h.db.mp_config_responses = [assignedRow({ authorized_amount: 170, final_amount: 110 })];
    h.loadAssignedBuild.mockResolvedValue({
      ok: true,
      lines: [{ item_id: 1, quantity: 1, role: "composed" }],
      cogs: 30,
      pricing: { goods: 100, services: 50, subtotal: 150, lineDiscounts: 0, discount: 0, shipping: 10, tax: 0, total: 160 },
      serviceLines: [
        { key: "measurement_premium", label: "Measurement service (Premium)", msrp: 50, costPrice: 8 },
      ],
      basePrice: 90,
      shortages: [],
      nameByItem: new Map(),
      fillingPlacements: [],
    });

    expect((await accept()).status).toBe(200);
    expect(h.db.order_items).toHaveLength(1);
    expect(h.db.orders[0]).toMatchObject({ subtotal: 100, total: 110 });
  });

  it("never writes a service's cost into the customer-readable snapshot", async () => {
    h.db.mp_config_responses = [assignedRow({ authorized_amount: 170 })];
    h.loadAssignedBuild.mockResolvedValue({
      ok: true,
      lines: [{ item_id: 1, quantity: 1, role: "composed" }],
      cogs: 30,
      pricing: { goods: 100, services: 50, subtotal: 150, lineDiscounts: 0, discount: 0, shipping: 10, tax: 0, total: 160 },
      serviceLines: [
        { key: "measurement_premium", label: "Measurement service (Premium)", msrp: 50, costPrice: 8 },
      ],
      basePrice: 90,
      shortages: [],
      nameByItem: new Map(),
      fillingPlacements: [],
    });
    await accept();
    const build = h.db.order_items[0];
    expect(build.customization_snapshot).not.toHaveProperty("cogs");
    expect(build.customization_snapshot).toMatchObject({
      service_lines: [{ key: "measurement_premium", label: "Measurement service (Premium)", msrp: 50 }],
    });
    expect(JSON.stringify(build.customization_snapshot)).not.toMatch(/cost|cogs/i);
    expect(build).toMatchObject({ unit_cost: 30, total_cost: 30 });
  });

  it("writes exactly one line for a self-measured build, as before", async () => {
    await accept();
    expect(h.db.order_items).toHaveLength(1);
    expect(h.db.order_items[0]).toMatchObject({ unit_price: 100, total_price: 100 });
  });
});

describe("POST /api/results/[id]/accept — Paired build (ADR 0026)", () => {
  const BOLSTER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const companionRow = (extra: Row = {}): Row =>
    assignedRow({
      id: BOLSTER,
      product_type: "bolster",
      assigned_size: null,
      assigned_tier: null,
      assigned_length: "medium",
      authorized_amount: 60,
      paired_build_id: ID,
      ...extra,
    });

  const bolsterBuild = {
    ok: true,
    lines: [{ item_id: 9, quantity: 1, role: "composed" }],
    cogs: 12,
    pricing: { goods: 60, services: 0, subtotal: 60, lineDiscounts: 0, discount: 0, shipping: 0, tax: 0, total: 60 },
    serviceLines: [],
    basePrice: 50,
    shortages: [],
    nameByItem: new Map(),
    fillingPlacements: [],
  };

  const row = (id: string) => h.db.mp_config_responses.find((r) => r.id === id)!;

  beforeEach(() => {
    h.db.mp_config_responses = [assignedRow({ paired_build_id: ID }), companionRow()];
    h.loadAssignedBuild.mockImplementation(async (_admin: unknown, r: Row) =>
      r.product_type === "bolster"
        ? bolsterBuild
        : {
            ok: true,
            lines: [
              { item_id: 1, quantity: 1, role: "composed" },
              { item_id: 2, quantity: 2, role: "filling" },
            ],
            cogs: 30,
            pricing: { goods: 100, services: 0, subtotal: 100, lineDiscounts: 0, discount: 0, shipping: 10, tax: 0, total: 110 },
            serviceLines: [],
            basePrice: 90,
            shortages: [],
            nameByItem: new Map(),
            fillingPlacements: [],
          },
    );
  });

  it("captures the pair once into one Order with a line per build", async () => {
    const res = await accept();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ finalAmount: 170, capturedHold: 170 });

    expect(h.captureHold).toHaveBeenCalledOnce();
    expect(h.captureHold).toHaveBeenCalledWith("pi_hold", 170);
    expect(count("orders")).toBe(1);
    expect(h.db.orders[0]).toMatchObject({ subtotal: 160, shipping_amount: 10, total: 170 });
    expect(h.db.order_items.map((i) => i.sku)).toEqual(["RESULT-M-premium", "RESULT-BOLSTER-medium"]);
    expect(h.db.inventory_transactions.map((t) => (t.metadata as Row).result_id)).toEqual([ID, ID, BOLSTER]);
    expect(h.createHeldCommissionsForOrder.mock.calls[0][1].items).toHaveLength(2);

    expect(row(ID)).toMatchObject({ status: "captured", order_id: "orders-1", final_amount: 110 });
    expect(row(BOLSTER)).toMatchObject({ status: "captured", order_id: "orders-1", final_amount: 60 });
  });

  it("accepting from the Mbolster's page accepts the pair on its Mpillow", async () => {
    const res = await POST(
      new Request(`https://x.test/api/results/${BOLSTER}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: TOKEN }),
      }),
      { params: Promise.resolve({ id: BOLSTER }) },
    );
    expect(res.status).toBe(200);
    expect(count("orders")).toBe(1);
    expect(row(BOLSTER).status).toBe("captured");
  });

  it("refuses while the Mbolster is still being built, and changes nothing", async () => {
    row(BOLSTER).status = "held";
    const res = await accept();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "pair_pending" });
    expect(h.captureHold).not.toHaveBeenCalled();
    expect(count("orders")).toBe(0);
    expect(row(ID).status).toBe("assigned");
  });

  it("a dropped Mbolster is left out: only the Mpillow is captured", async () => {
    row(BOLSTER).status = "declined";
    const res = await accept();
    expect(res.status).toBe(200);
    expect(h.captureHold).toHaveBeenCalledWith("pi_hold", 110);
    expect(h.db.order_items).toHaveLength(1);
    expect(row(BOLSTER)).toMatchObject({ status: "declined", order_id: null });
  });

  it("two concurrent pair accepts make one Order and one capture", async () => {
    const responses = await Promise.all([accept(), accept()]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(count("orders")).toBe(1);
    expect(h.db.order_items).toHaveLength(2);
    expect(h.captureHold).toHaveBeenCalledOnce();
  });

  it("hands both claims back when capture fails", async () => {
    h.captureHold.mockRejectedValueOnce(new Error("card_declined"));
    expect((await accept()).status).toBe(502);
    expect(row(ID).status).toBe("assigned");
    expect(row(BOLSTER).status).toBe("assigned");
  });
});

describe("POST /api/results/[id]/accept — the Order's Customer (PRD-loyalty-points slice 03)", () => {
  it("a guest Result with an email gets a Customer, as shop checkout does", async () => {
    h.db.mp_config_responses = [assignedRow({ customer_id: null, customer_email: "  Ada@X.test " })];
    expect((await accept()).status).toBe(200);
    expect(h.db.customers).toHaveLength(1);
    expect(h.db.customers[0]).toMatchObject({ email: "ada@x.test" });
    expect(h.db.orders[0]).toMatchObject({ customer_id: h.db.customers[0].id });
  });

  it("counts the Order in its Customer's orders and spend, as a shop Order does", async () => {
    h.db.mp_config_responses = [assignedRow({ customer_id: null, customer_email: "ada@x.test" })];
    expect((await accept()).status).toBe(200);
    const total = Number(h.db.orders[0].total);
    expect(total).toBeGreaterThan(0);
    expect(h.db.customers[0]).toMatchObject({ total_orders: 1, total_spent: total });
  });

  it("finds the Customer an earlier guest Order made, rather than a second one", async () => {
    h.db.customers = [{ id: "cust-ada", email: "ada@x.test" }];
    h.db.mp_config_responses = [assignedRow({ customer_id: null, customer_email: "ADA@x.test" })];
    expect((await accept()).status).toBe(200);
    expect(h.db.customers).toHaveLength(1);
    expect(h.db.orders[0]).toMatchObject({ customer_id: "cust-ada" });
  });

  it("keeps the Customer a signed-in Result already names, and counts the Order on that Customer only", async () => {
    h.db.customers = [{ id: "cust-signed-in", email: "other@x.test" }, { id: "cust-ada", email: "ada@x.test" }];
    h.db.mp_config_responses = [assignedRow({ customer_id: "cust-signed-in" })];
    expect((await accept()).status).toBe(200);
    expect(h.db.orders[0]).toMatchObject({ customer_id: "cust-signed-in" });
    expect(h.writes.some((w) => w.table === "customers" && w.op !== "update")).toBe(false);
    expect(h.db.customers).toEqual([
      { id: "cust-signed-in", email: "other@x.test", total_orders: 1, total_spent: Number(h.db.orders[0].total) },
      { id: "cust-ada", email: "ada@x.test" },
    ]);
  });

  it("never fails the sale when the Customer's totals cannot be refreshed", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    h.failCustomers = true;
    h.db.mp_config_responses = [assignedRow({ customer_id: "cust-signed-in" })];
    expect((await accept()).status).toBe(200);
    expect(count("orders")).toBe(1);
    expect(result()).toMatchObject({ status: "captured", order_id: "orders-1" });
    quiet.mockRestore();
  });

  it.each([
    ["no email", null],
    ["the fallback address", "unknown@example.com"],
    ["something that is not an address", "walk-in"],
  ])("makes no Customer for %s", async (_name, email) => {
    h.db.mp_config_responses = [assignedRow({ customer_id: null, customer_email: email })];
    expect((await accept()).status).toBe(200);
    expect(h.db.customers).toBeUndefined();
    expect(h.db.orders[0]).toMatchObject({ customer_id: null, email: email ?? "unknown@example.com" });
  });

  it("never fails the sale when the Customer cannot be resolved: the Order is written without one", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    h.failCustomers = true;
    h.db.mp_config_responses = [assignedRow({ customer_id: null })];
    const res = await accept();
    expect(res.status).toBe(200);
    expect(h.captureHold).toHaveBeenCalledOnce();
    expect(count("orders")).toBe(1);
    expect(h.db.orders[0]).toMatchObject({ customer_id: null, email: "ada@x.test" });
    expect(result()).toMatchObject({ status: "captured", order_id: "orders-1" });
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
  });

  it("two concurrent accepts of a guest Result make one Customer", async () => {
    await Promise.all([accept(), accept()]);
    expect(count("orders")).toBe(1);
    expect(h.db.customers).toHaveLength(1);
    expect(h.db.orders[0]).toMatchObject({ customer_id: h.db.customers[0].id });
  });
});

describe("POST /api/results/[id]/accept — points: the captured hold is the buyer's Pending points, as a shop Order", () => {
  it("a guest Result: the Order is its email's Customer's, paid and confirmed", async () => {
    expect((await accept()).status).toBe(200);
    const order = h.db.orders[0];
    expect(whyNotPendingPoints(order, h.db.customers[0].id as string)).toEqual([]);
    expect(order).toMatchObject({ status: "confirmed", delivered_at: null });
  });

  it("a signed-in Result handed over in store: delivered at once, so its window starts now", async () => {
    h.db.mp_config_responses = [assignedRow({ customer_id: "cust-signed-in", shipping_method: null, shipping_address: null })];
    expect((await accept()).status).toBe(200);
    const order = h.db.orders[0];
    expect(whyNotPendingPoints(order, "cust-signed-in")).toEqual([]);
    expect(order.status).toBe("delivered");
    expect(order.delivered_at).toBeTruthy();
  });

  it("a referred Result still earns for its buyer: the partner is credited, not the Customer's points", async () => {
    h.db.mp_config_responses = [assignedRow({ customer_id: "cust-signed-in" })];
    expect((await accept()).status).toBe(200);
    expect(h.db.orders[0]).toMatchObject({ partner_id: "partner-1" });
    expect(whyNotPendingPoints(h.db.orders[0], "cust-signed-in")).toEqual([]);
  });
});

describe("POST /api/results/[id]/accept — Pillow for becomes who the pillow is for (ADR 0065)", () => {
  const CUSTOMER = "cust-1";
  const answered = () => h.db.order_item_sleepers ?? [];
  const withData = (data: Row, extra: Row = {}) => {
    h.db.mp_config_responses = [assignedRow({ customer_id: CUSTOMER, data, ...extra })];
  };

  it("ties a paid Result for someone else named Mum to the account's existing mum, and adds no name", async () => {
    withData({ name: "Mum", pillowFor: "other" });
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: CUSTOMER, name: "mum" }];
    expect((await accept()).status).toBe(200);
    expect(h.db.customer_sleepers).toHaveLength(1);
    expect(answered()).toEqual([
      { order_item_id: h.db.order_items[0].id, unit: 1, sleeper_id: "s-mum", answered_by: "result" },
    ]);
  });

  it("writes no row for a Result with no answer", async () => {
    withData({ name: "Ada" });
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: CUSTOMER, name: "Mum" }];
    expect((await accept()).status).toBe(200);
    expect(answered()).toHaveLength(0);
    expect(h.writes.filter((w) => w.table === "order_item_sleepers" || w.table === "customer_sleepers")).toEqual([]);
  });

  it("writes For me as a row with no name", async () => {
    withData({ name: "Ada", pillowFor: "self" });
    expect((await accept()).status).toBe(200);
    expect(answered()).toEqual([
      { order_item_id: h.db.order_items[0].id, unit: 1, sleeper_id: null, answered_by: "result" },
    ]);
  });

  it("adds a new name once and ties the pillow to it", async () => {
    withData({ name: "  Robin ", pillowFor: "other" });
    expect((await accept()).status).toBe(200);
    expect(h.db.customer_sleepers).toEqual([
      expect.objectContaining({ customer_id: CUSTOMER, name: "Robin", created_by: "customer" }),
    ]);
    expect(answered()[0]).toMatchObject({ sleeper_id: h.db.customer_sleepers[0].id, answered_by: "result" });
  });

  it("ties a picked name to that person", async () => {
    withData({ name: "Grandma", pillowFor: "other", sleeperId: "s-nana" });
    h.db.customer_sleepers = [
      { id: "s-mum", customer_id: CUSTOMER, name: "Mum" },
      { id: "s-nana", customer_id: CUSTOMER, name: "Nana" },
    ];
    expect((await accept()).status).toBe(200);
    expect(answered()[0]).toMatchObject({ sleeper_id: "s-nana" });
    expect(h.db.customer_sleepers).toHaveLength(2);
  });

  it("never ties the pillow to another Customer's person, even when the Result names their id", async () => {
    withData({ name: "Mum", pillowFor: "other", sleeperId: "s-theirs" });
    h.db.customer_sleepers = [{ id: "s-theirs", customer_id: "cust-2", name: "Mum" }];
    expect((await accept()).status).toBe(200);
    const ours = h.db.customer_sleepers.filter((s) => s.customer_id === CUSTOMER);
    expect(ours).toHaveLength(1);
    expect(answered()[0]).toMatchObject({ sleeper_id: ours[0].id });
    expect(answered()[0].sleeper_id).not.toBe("s-theirs");
  });

  it("never overwrites an answer the unit already has", async () => {
    withData({ name: "Mum", pillowFor: "other" });
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: CUSTOMER, name: "Mum" }];
    const staffAnswer = { order_item_id: "order_items-1", unit: 1, sleeper_id: null, answered_by: "staff" };
    h.db.order_item_sleepers = [{ ...staffAnswer }];
    expect((await accept()).status).toBe(200);
    expect(h.db.order_items[0].id).toBe("order_items-1");
    expect(answered()).toEqual([staffAnswer]);
  });

  it("writes the answer only after stock is deducted and the Result has its Order", async () => {
    withData({ name: "Mum", pillowFor: "other" });
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: CUSTOMER, name: "Mum" }];
    expect((await accept()).status).toBe(200);
    expect(h.atSleeperWrite).toEqual({ stockRows: 2, resultOrderId: "orders-1" });
    expect(answered()).toHaveLength(1);
  });

  it("ignores a Pillow for answer on a staff_assisted Result", async () => {
    withData({ name: "Mum", pillowFor: "other" }, { source: "staff_assisted" });
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: CUSTOMER, name: "Mum" }];
    expect((await accept()).status).toBe(200);
    expect(answered()).toHaveLength(0);
    expect(h.db.customer_sleepers).toHaveLength(1);
  });

  it("a failure to write the answer never fails the paid Order", async () => {
    withData({ name: "Mum", pillowFor: "other" });
    h.failSleepers = true;
    const res = await accept();
    expect(res.status).toBe(200);
    expect(count("orders")).toBe(1);
    expect(count("inventory_transactions")).toBe(2);
    expect(result()).toMatchObject({ status: "captured", order_id: "orders-1" });
    expect(answered()).toHaveLength(0);
  });
});

describe("POST /api/results/[id]/accept — money taken, Result not settled (PRD results-vs-orders slice 08)", () => {
  it("the Order insert fails after the capture: the Result stays accepted with no Order, never back to assigned", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    h.failInsert.add("orders");
    const res = await accept();
    expect(res.status).toBe(500);
    expect(h.captureHold).toHaveBeenCalledOnce();
    expect(count("orders")).toBe(0);
    expect(result()).toMatchObject({ status: "accepted", order_id: null });
    expect(result().status).not.toBe("assigned");
    quiet.mockRestore();
  });

  it("the Order's lines fail after the capture: the Order is rolled back and the Result stays accepted", async () => {
    h.failInsert.add("order_items");
    const res = await accept();
    expect(res.status).toBe(500);
    expect(h.captureHold).toHaveBeenCalledOnce();
    expect(count("orders")).toBe(0);
    expect(result()).toMatchObject({ status: "accepted", order_id: null });
  });

  it("the intent was already captured and the Order insert fails: the Result stays accepted", async () => {
    h.piStatus = "succeeded";
    h.failInsert.add("orders");
    expect((await accept()).status).toBe(500);
    expect(h.captureHold).not.toHaveBeenCalled();
    expect(result()).toMatchObject({ status: "accepted", order_id: null });
  });

  it("the capture itself fails: the Result is handed back as assigned, as before", async () => {
    h.captureHold.mockRejectedValueOnce(new Error("card_declined"));
    expect((await accept()).status).toBe(502);
    expect(count("orders")).toBe(0);
    expect(result()).toMatchObject({ status: "assigned", order_id: null });
  });

  it("a Paired build whose Order insert fails after the capture keeps both members accepted", async () => {
    const BOLSTER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    h.db.mp_config_responses = [
      assignedRow({ paired_build_id: ID }),
      assignedRow({ id: BOLSTER, product_type: "bolster", assigned_length: "medium", authorized_amount: 120, paired_build_id: ID }),
    ];
    h.failInsert.add("orders");
    expect((await accept()).status).toBe(500);
    expect(h.db.mp_config_responses.map((r) => r.status)).toEqual(["accepted", "accepted"]);
  });
});

describe("POST /api/results/[id]/accept — money that may be taken keeps the claim (slice 08 review)", () => {
  const paidSession = (cents: number, intent: string) => ({
    metadata: { result_id: ID, purpose: "result_topup" },
    payment_status: "paid",
    amount_total: cents,
    payment_intent: intent,
  });

  it("no hold, paid in full by a Balance payment, the Order insert fails: accepted, and the payment is stamped for Finish", async () => {
    h.db.mp_config_responses = [assignedRow({ payment_intent_id: null, authorized_amount: null })];
    h.sessionsRetrieve.mockResolvedValue(paidSession(11000, "pi_balance"));
    h.failInsert.add("orders");
    expect((await accept({ topupSessionId: "cs_1" })).status).toBe(500);
    expect(result()).toMatchObject({ status: "accepted", order_id: null, topup_payment_intent_id: "pi_balance" });
    expect(result().topup_paid_at).toEqual(expect.any(String));
  });

  it("Balance paid, then the hold capture throws: accepted, not handed back", async () => {
    h.db.mp_config_responses = [assignedRow({ authorized_amount: 100 })];
    h.sessionsRetrieve.mockResolvedValue(paidSession(1000, "pi_balance"));
    h.captureHold.mockRejectedValueOnce(new Error("card_declined"));
    expect((await accept({ topupSessionId: "cs_1" })).status).toBe(502);
    expect(result()).toMatchObject({ status: "accepted", order_id: null });
  });

  it("the capture throws but Stripe took the money (a timeout): accepted", async () => {
    h.captureHold.mockImplementationOnce(async () => {
      h.piStatus = "succeeded";
      throw new Error("Request timed out");
    });
    expect((await accept()).status).toBe(502);
    expect(result()).toMatchObject({ status: "accepted", order_id: null });
    expect(count("orders")).toBe(0);
  });

  it("the capture throws and Stripe cannot be read again: accepted, since unknown is not unpaid", async () => {
    h.captureHold.mockRejectedValueOnce(new Error("Request timed out"));
    h.failRetrieveAt = 2;
    expect((await accept()).status).toBe(502);
    expect(result()).toMatchObject({ status: "accepted", order_id: null });
  });

  it("the capture throws and Stripe shows nothing taken: handed back as assigned", async () => {
    h.captureHold.mockRejectedValueOnce(new Error("card_declined"));
    expect((await accept()).status).toBe(502);
    expect(result()).toMatchObject({ status: "assigned", order_id: null });
  });

  it("an accept that loses the reserve removes its own Order and leaves the Result to the request that holds it", async () => {
    h.onInsert = (table) => {
      if (table === "orders") h.db.mp_config_responses[0].order_id = "order-other";
    };
    const res = await accept();
    expect(res.status).toBe(409);
    expect(count("orders")).toBe(0);
    expect(count("order_items")).toBe(0);
    expect(count("inventory_transactions")).toBe(0);
    expect(result()).toMatchObject({ status: "accepted", order_id: "order-other" });
    expect(h.createHeldCommissionsForOrder).not.toHaveBeenCalled();
  });

  it("a reserve that errors after the capture removes the Order and keeps the claim for Finish", async () => {
    h.failUpdate = (table, patch) =>
      table === "mp_config_responses" && Object.keys(patch).join() === "order_id" && patch.order_id ? "db offline" : null;
    const res = await accept();
    expect(res.status).toBe(500);
    expect(count("orders")).toBe(0);
    expect(result()).toMatchObject({ status: "accepted", order_id: null });
  });

  it("createResultOrder reports a reserve error as rolled back, so a caller with no money taken releases the claim", async () => {
    const { createResultOrder, resultOrderTotals } = await import("@/lib/results/result-order");
    const { supabaseAdmin } = await import("@/lib/supabase/server");
    const { settleResult } = await import("@/lib/results/settlement");
    h.db.mp_config_responses = [assignedRow({ status: "accepted" })];
    h.failUpdate = (table, patch) =>
      table === "mp_config_responses" && Object.keys(patch).join() === "order_id" && patch.order_id ? "db offline" : null;
    const out = await createResultOrder(supabaseAdmin(), {
      totals: resultOrderTotals({ row: result() as never, build: await h.loadAssignedBuild() }, null),
      settlement: settleResult({ holdCaptureAmount: 110, holdIntentId: "pi_hold", topUpPaid: 0, topUpIntentId: null }),
      finishedBy: null,
    });
    expect(out).toMatchObject({ ok: false, reason: "reserve", rolledBack: true });
    expect(count("orders")).toBe(0);
  });
});
