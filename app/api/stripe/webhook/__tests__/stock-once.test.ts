import { beforeEach, describe, expect, it, vi } from "vitest";

const f = await import("@/app/api/results/__tests__/paired-build.fakes");

const h = vi.hoisted(() => ({ emails: vi.fn() }));

vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({ webhooks: { constructEvent: (body: string) => JSON.parse(body) } }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const fakes = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => fakes.fakeAdmin };
});
vi.mock("@/lib/ecommerce/mp-config-sync", () => ({ createMpConfigFromCustomization: vi.fn() }));
vi.mock("@/lib/ecommerce/customers", () => ({ updateCustomerStats: vi.fn() }));
vi.mock("@/lib/ecommerce/money-ledger", () => ({
  recordLedgerEntry: vi.fn(async () => ({ recorded: true })),
  rollupOrderMoney: vi.fn(),
}));
vi.mock("@/lib/analytics/journey/identity", () => ({ recordPaidOrderVisit: vi.fn() }));
vi.mock("@/lib/invoice/receipt", () => ({ sendPaidOrderEmails: h.emails }));
vi.mock("@/lib/telegram/notify", () => ({ sendTelegram: vi.fn().mockResolvedValue("sent") }));
vi.mock("@/lib/shipping/schedule-labels", () => ({ scheduleAutoLabel: vi.fn(), scheduleLabelCancel: vi.fn() }));

const { POST } = await import("@/app/api/stripe/webhook/route");
const { deductOrderStock } = await import("@/lib/ecommerce/order-stock");

const ORDER = "0b0b0b0b-0000-4000-8000-000000000001";
const OTHER_ORDER = "0b0b0b0b-0000-4000-8000-000000000002";
const PAD = "0c0c0c0c-0000-4000-8000-000000000001";
const GIFT_BOX = "0c0c0c0c-0000-4000-8000-000000000002";
const NECK_VARIANT = "0c0c0c0c-0000-4000-8000-000000000004";
const POSTCARD = "0c0c0c0c-0000-4000-8000-000000000003";

const reset = { code: "XX000", message: "connection reset" };

function deliver(type = "checkout.session.completed") {
  const event = {
    id: `evt_${type}`,
    type,
    created: 1766400000,
    data: {
      object: {
        id: "cs_once",
        status: "complete",
        payment_status: "paid",
        payment_intent: "pi_once",
        amount_total: 8000,
        amount_subtotal: 8000,
        total_details: { amount_tax: 0, amount_discount: 0, amount_shipping: 0 },
        metadata: { order_id: ORDER },
      },
    },
  };
  return POST(
    new Request("https://x.test/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "sig" },
      body: JSON.stringify(event),
    }),
  );
}

const order = () => f.row("orders", ORDER)!;
const sales = () => f.rows("inventory_transactions").map((t) => [t.item_id, t.quantity_signed]);
const left = (variant: string) => f.row("product_variants", variant)!.stock_quantity;
const oversoldNotes = () => f.rows("order_timeline").filter((t) => t.event_type === "oversold");

const allTakenOnce = () => {
  expect(sales()).toEqual([[900, -2]]);
  expect([left(GIFT_BOX), left(POSTCARD)]).toEqual([9, 7]);
  expect(order().inventory_deducted_at).toBeTruthy();
};
const nothingTaken = () => {
  expect(sales()).toEqual([]);
  expect([left(GIFT_BOX), left(POSTCARD)]).toEqual([10, 10]);
  expect(order().inventory_deducted_at ?? null).toBeNull();
};

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = "whsec";
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.emails.mockReset();
  const line = (id: string, variant_id: string, quantity: number, order_id = ORDER) => ({ id, order_id, kind: "goods", variant_id, quantity });
  const manual = (id: string) => ({ id, pillow_product_id: null, item_id: null, track_inventory: true, stock_quantity: 10, option1: null });
  f.resetDb({
    orders: [
      {
        id: ORDER,
        order_number: "MP-ONCE",
        email: "wei.ling@example.com",
        currency: "SGD",
        status: "pending",
        paid_at: null,
        inventory_deducted_at: null,
        needs_attention: false,
        subtotal: 80,
        discount_amount: 0,
        shipping_amount: 0,
        tax_amount: 0,
        total: 80,
        points_spent: 0,
        shipping_address: {},
      },
      { id: OTHER_ORDER, status: "confirmed", inventory_deducted_at: null },
    ],
    order_items: [line("l1", PAD, 2), line("l2", GIFT_BOX, 1), line("l3", POSTCARD, 3), line("l4", GIFT_BOX, 4, OTHER_ORDER)],
    product_variants: [
      { id: PAD, pillow_product_id: null, item_id: 900, track_inventory: true, stock_quantity: 0, option1: null },
      manual(GIFT_BOX),
      manual(POSTCARD),
    ],
  });
});

describe("Stripe webhook: a paid Order's stock leaves once", () => {
  it("the deduction fails (assert-once.sql proves the database undoes a part-written one): Stripe's retry takes each line once", async () => {
    f.db.faults.push({ table: "product_variants", op: "update", error: reset });
    expect((await deliver()).status).toBe(500);
    nothingTaken();
    expect(h.emails).not.toHaveBeenCalled();

    expect((await deliver()).status).toBe(200);
    allTakenOnce();
    expect((await deliver()).status).toBe(200);
    allTakenOnce();
    expect(h.emails).toHaveBeenCalled();
  });

  describe("the stock was saved but the answer was lost", () => {
    const NECK = 62;
    const neckNotes = () => f.rows("order_timeline").filter((t) => t.event_type === "filling_not_chosen");
    const answerLost = () =>
      f.db.faults.push({ table: "rpc:lost", op: "deduct_order_stock", error: { code: "", message: "fetch failed" } });

    beforeEach(() => {
      f.rows("items").push({ id: NECK, category: "accessories", name: "Cervical Neck Support", subtype: null, size: "M" });
      f.rows("product_variants").push({ id: NECK_VARIANT, pillow_product_id: null, item_id: NECK, track_inventory: true, option1: null });
      f.rows("order_items").push({ id: "l-neck", order_id: ORDER, kind: "goods", variant_id: NECK_VARIANT, quantity: 1 });
    });

    it("carries on as deducted: no oversold note or flag, and one Neck support note across a retry", async () => {
      answerLost();
      expect((await deliver()).status).toBe(200);
      expect((await deliver()).status).toBe(200);
      allTakenOnce();
      expect(oversoldNotes()).toEqual([]);
      expect(order().needs_attention).toBe(false);
      expect(neckNotes()).toHaveLength(1);
    });

    it("writes one Neck support note when another call for the Order runs at the same time", async () => {
      answerLost();
      f.db.faults.push({ table: "product_variants", op: "update", error: reset });
      await Promise.all([deliver(), deliver()]);
      await deliver();
      allTakenOnce();
      expect(neckNotes()).toHaveLength(1);
    });

    it("fails when the claim cannot be read back either, and the retry takes nothing more", async () => {
      answerLost();
      f.db.faults.push({ table: "orders", op: "select", error: reset, when: () => Boolean(order().inventory_deducted_at) });
      expect((await deliver()).status).toBe(500);
      allTakenOnce();
      expect((await deliver()).status).toBe(200);
      allTakenOnce();
    });
  });

  it("the same event delivered twice at once takes stock once", async () => {
    const answers = await Promise.all([deliver(), deliver()]);
    expect(answers.map((r) => r.status)).toEqual([200, 200]);
    allTakenOnce();
  });

  it("two event types for one payment, at once and with one failing, take stock once", async () => {
    f.db.faults.push({ table: "product_variants", op: "update", error: reset });
    await Promise.all([deliver(), deliver("checkout.session.async_payment_succeeded")]);
    expect(oversoldNotes()).toEqual([]);
    await deliver();
    await deliver("checkout.session.async_payment_succeeded");
    allTakenOnce();
  });

  it("Staff press Deduct stock between a failure and Stripe's retry: stock leaves once", async () => {
    f.db.faults.push({ table: "product_variants", op: "update", error: reset });
    expect((await deliver()).status).toBe(500);
    expect(await deductOrderStock(f.fakeAdmin as never, ORDER)).toBe("deducted");
    allTakenOnce();
    expect((await deliver()).status).toBe(200);
    allTakenOnce();
  });

  it("two Orders for one Variant at once both count", async () => {
    await Promise.all([deliver(), deductOrderStock(f.fakeAdmin as never, OTHER_ORDER)]);
    expect(left(GIFT_BOX)).toBe(5);
  });

  it("one Variant on two lines of an Order counts both lines", async () => {
    f.rows("order_items").push({ id: "l5", order_id: ORDER, kind: "goods", variant_id: GIFT_BOX, quantity: 2 });
    await deliver();
    expect(left(GIFT_BOX)).toBe(7);
  });
});

describe("Stripe webhook: the oversold flag", () => {
  it("is set, and noted once, however many retries fail", async () => {
    for (let i = 0; i < 3; i++) {
      f.db.faults.push({ table: "inventory_transactions", op: "insert", error: reset });
      expect((await deliver()).status).toBe(500);
    }
    expect(order().needs_attention).toBe(true);
    expect(oversoldNotes()).toEqual([
      expect.objectContaining({
        order_id: ORDER,
        message: "Paid order could not be fulfilled from stock: connection reset",
      }),
    ]);

    expect((await deliver()).status).toBe(200);
    allTakenOnce();
    expect(oversoldNotes()).toHaveLength(1);
  });

  it("is noted once per Order when two deliveries fail at the same time", async () => {
    f.db.faults.push(
      { table: "inventory_transactions", op: "insert", error: reset },
      { table: "inventory_transactions", op: "insert", error: reset },
    );
    await Promise.all([deliver(), deliver()]);
    expect(oversoldNotes()).toHaveLength(1);
  });

  it("a flag that cannot be written does not stop the retry from finishing", async () => {
    f.db.faults.push(
      { table: "inventory_transactions", op: "insert", error: reset },
      { table: "orders", op: "update", error: reset, when: (p) => (p as Record<string, unknown>).needs_attention === true },
      { table: "order_timeline", op: "upsert", error: reset },
    );
    expect((await deliver()).status).toBe(500);
    nothingTaken();
    expect((await deliver()).status).toBe(200);
    allTakenOnce();
  });
});
