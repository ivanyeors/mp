import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const ORDER = "0e0e0e0e-0000-4000-8000-000000000001";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  event: null as unknown,
  rpc: [] as string[],
  timeline: vi.fn(),
  deduct: vi.fn(),
  emails: vi.fn(),
  ledger: vi.fn(),
  rollup: vi.fn(),
  finalize: vi.fn(),
  release: vi.fn(),
  link: vi.fn(),
  stats: vi.fn(),
}));

vi.mock("@/lib/stripe/client", () => ({ getStripe: () => ({ webhooks: { constructEvent: () => h.event } }) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => ({
      ...fakeSupabaseAdmin(h.db),
      async rpc(fn: string) {
        h.rpc.push(fn);
        return { data: false, error: null };
      },
    }),
  };
});
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: h.timeline }));
vi.mock("@/lib/ecommerce/inventory-deduction", () => ({ deductInventoryForOrder: h.deduct }));
vi.mock("@/lib/ecommerce/mp-config-sync", () => ({ createMpConfigFromCustomization: vi.fn() }));
vi.mock("@/lib/ecommerce/customers", () => ({ updateCustomerStats: h.stats }));
vi.mock("@/lib/ecommerce/money-ledger", () => ({ recordLedgerEntry: h.ledger, rollupOrderMoney: h.rollup }));
vi.mock("@/lib/rma/transition", () => ({ applyRmaTransition: vi.fn() }));
vi.mock("@/lib/commissions/ledger", () => ({
  createHeldCommissionsForOrder: vi.fn(),
  voidCommissionsForOrder: vi.fn(),
}));
vi.mock("@/lib/milestones/ledger", () => ({ applyMilestoneProgress: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendOrderConfirmedEmails: h.emails, sendRefundEmail: vi.fn() }));
vi.mock("@/lib/email/partner", () => ({ sendReferralEarnedEmail: vi.fn() }));
vi.mock("@/lib/shipping/schedule-labels", () => ({ scheduleAutoLabel: vi.fn(), scheduleLabelCancel: vi.fn() }));

vi.mock("@/lib/appointments/home-visit-payment", () => ({
  HOME_VISIT_PURPOSE: "home_visit",
  finalizeHomeVisitBooking: h.finalize,
  linkHomeVisitCustomer: h.link,
  releaseHomeVisitHold: h.release,
}));

const { POST } = await import("@/app/api/stripe/webhook/route");

function deliver(type: string, session: Record<string, unknown>) {
  h.event = {
    id: `evt_${type}`,
    type,
    data: {
      object: {
        id: "cs_home",
        metadata: { order_id: ORDER, purpose: "home_visit", calendar_event_id: "ev-1" },
        ...session,
      },
    },
  };
  return POST(
    new Request("https://x.test/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "sig" },
      body: "{}",
    }),
  );
}

const order = () => h.db.orders.find((o) => o.id === ORDER)!;

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = "whsec";
  vi.clearAllMocks();
  h.ledger.mockResolvedValue({ recorded: true });
  h.link.mockResolvedValue("cust-1");
  h.rpc = [];
  h.db = {
    orders: [
      {
        id: ORDER,
        order_number: "MP-20261107-0042",
        email: "ada@example.com",
        customer_id: null,
        currency: "SGD",
        status: "pending",
        paid_at: null,
        stripe_session_id: "cs_home",
        subtotal: 40,
        discount_amount: 0,
        shipping_amount: 0,
        tax_amount: 0,
        total: 40,
        coupon_id: null,
        partner_id: null,
        delivered_at: null,
        shipping_address: { recipient: "Ada Tan", line1: "Home visit" },
        points_spent: 0,
        order_items: [],
      },
    ],
    order_items: [],
    stripe_webhook_failures: [],
    inventory_transactions: [],
    carts: [],
  };
});

const paid = (extra: Record<string, unknown> = {}) =>
  deliver("checkout.session.completed", {
    status: "complete",
    payment_status: "paid",
    payment_intent: "pi_home",
    amount_total: 4000,
    total_details: { amount_tax: 0 },
    ...extra,
  });

describe("Stripe webhook — a home visit fee", () => {
  it("paid: the order is confirmed and receipted like any other, then the held time becomes the booking", async () => {
    h.finalize.mockResolvedValue("booked");
    expect((await paid()).status).toBe(200);
    expect(order()).toMatchObject({ status: "confirmed", payment_method: "stripe", payment_reference: "pi_home" });
    expect(order().paid_at).toBeTruthy();
    expect(h.ledger).toHaveBeenCalledWith(expect.anything(), ORDER, expect.objectContaining({ type: "charge", amount: 40 }));
    expect(h.emails).toHaveBeenCalledTimes(1);
    expect(h.finalize).toHaveBeenCalledWith(expect.anything(), ORDER, "ev-1");
  });

  it("paid: only now is the customer record made and the order put under it", async () => {
    h.finalize.mockResolvedValue("booked");
    await paid({ metadata: { order_id: ORDER, purpose: "home_visit", calendar_event_id: "ev-1", marketing_email: "1" } });
    expect(h.link).toHaveBeenCalledExactlyOnceWith(expect.anything(), ORDER, true);
    expect(h.stats).toHaveBeenCalledWith("cust-1");

    h.link.mockClear();
    Object.assign(order(), { status: "pending", paid_at: null, customer_id: "cust-9" });
    await paid();
    expect(h.link).not.toHaveBeenCalled();
  });

  it("still confirms the payment and the booking when the customer record could not be made", async () => {
    h.finalize.mockResolvedValue("booked");
    h.link.mockResolvedValue(null);
    expect((await paid()).status).toBe(200);
    expect(order().status).toBe("confirmed");
    expect(h.stats).not.toHaveBeenCalled();
    expect(h.finalize).toHaveBeenCalled();
  });

  it("asks Stripe to send the event again when the booking could not be confirmed", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    h.finalize.mockRejectedValue(new Error("Google is down"));
    expect((await paid()).status).toBe(500);
    expect(order().status).toBe("confirmed");

    h.finalize.mockResolvedValue("booked");
    expect((await paid()).status).toBe(200);
    expect(h.finalize).toHaveBeenCalledTimes(2);
    quiet.mockRestore();
  });

  it("does not book a payment for the wrong amount", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await paid({ amount_total: 100 })).status).toBe(200);
    expect(h.link).not.toHaveBeenCalled();
    expect(order().status).toBe("pending");
    expect(h.finalize).not.toHaveBeenCalled();
    quiet.mockRestore();
  });

  it("does not book while a delayed payment has not settled", async () => {
    expect((await paid({ payment_status: "unpaid" })).status).toBe(200);
    expect(h.link).not.toHaveBeenCalled();
    expect(order().status).toBe("pending");
    expect(h.finalize).not.toHaveBeenCalled();
  });

  it("unpaid when the payment page closes: the held time is released and the order cancelled", async () => {
    expect((await deliver("checkout.session.expired", { status: "expired" })).status).toBe(200);
    expect(h.release).toHaveBeenCalledWith("ev-1");
    expect(order().status).toBe("cancelled");
    expect(h.finalize).not.toHaveBeenCalled();
    expect(h.link).not.toHaveBeenCalled();
  });

  it("a delayed payment that fails releases the held time too", async () => {
    expect((await deliver("checkout.session.async_payment_failed", {})).status).toBe(200);
    expect(h.release).toHaveBeenCalledWith("ev-1");
    expect(order().status).toBe("payment_failed");
  });

  it("leaves other orders' bookings alone", async () => {
    await paid({ metadata: { order_id: ORDER } });
    expect(h.finalize).not.toHaveBeenCalled();
    expect(h.release).not.toHaveBeenCalled();
  });
});
