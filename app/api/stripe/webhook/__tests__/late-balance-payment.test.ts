import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  failures: [] as Array<Record<string, unknown>>,
  event: null as unknown,
  cancel: vi.fn(),
}));

vi.mock("@/lib/stripe/client", () => ({
  getStripe: () => ({ webhooks: { constructEvent: () => h.event }, paymentIntents: { cancel: h.cancel } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let patch: Record<string, unknown> | null = null;
      const hit = () => [...h.rows.values()].filter((r) => filters.every((f) => f(r)));
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
        update: (p: Record<string, unknown>) => ((patch = p), b),
        upsert: async (row: Record<string, unknown>) => {
          if (table === "stripe_webhook_failures") h.failures.push(row);
          return { error: null };
        },
        maybeSingle: async () => ({ data: table === "mp_config_responses" ? hit()[0] ?? null : null, error: null }),
        then: (resolve: (v: unknown) => unknown) => {
          const rows = table === "mp_config_responses" ? hit() : [];
          if (patch) for (const r of rows) h.rows.set(r.id as string, { ...r, ...patch });
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/ecommerce/orders", () => ({ addOrderTimelineEvent: vi.fn() }));
vi.mock("@/lib/ecommerce/inventory-deduction", () => ({ deductInventoryForOrder: vi.fn() }));
vi.mock("@/lib/ecommerce/mp-config-sync", () => ({ createMpConfigFromCustomization: vi.fn() }));
vi.mock("@/lib/ecommerce/customers", () => ({ updateCustomerStats: vi.fn() }));
vi.mock("@/lib/ecommerce/money-ledger", () => ({ recordLedgerEntry: vi.fn(), rollupOrderMoney: vi.fn() }));
vi.mock("@/lib/rma/transition", () => ({ applyRmaTransition: vi.fn() }));
vi.mock("@/lib/commissions/ledger", () => ({
  createHeldCommissionsForOrder: vi.fn(),
  voidCommissionsForOrder: vi.fn(),
}));
vi.mock("@/lib/milestones/ledger", () => ({ applyMilestoneProgress: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendOrderConfirmedEmails: vi.fn(), sendRefundEmail: vi.fn() }));
vi.mock("@/lib/email/partner", () => ({ sendReferralEarnedEmail: vi.fn() }));
vi.mock("@/lib/results/hold-authorised", () => ({ announceHoldAuthorised: vi.fn() }));

const { POST } = await import("@/app/api/stripe/webhook/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PAID_AT = 1_796_300_000;

const balancePaid = () => {
  h.event = {
    id: "evt_topup",
    type: "checkout.session.completed",
    created: PAID_AT,
    data: {
      object: {
        id: "cs_topup",
        status: "complete",
        metadata: { result_id: ID, purpose: "result_topup" },
        payment_intent: "pi_topup",
        payment_status: "paid",
        amount_total: 5000,
        currency: "sgd",
      },
    },
  };
  return POST(new Request("https://x.test/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": "sig" }, body: "{}" }));
};

const seed = (row: Record<string, unknown>) => {
  h.rows.clear();
  h.rows.set(ID, { id: ID, order_id: null, topup_payment_intent_id: null, topup_paid_at: null, ...row });
};

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = "whsec";
  h.failures.length = 0;
});

describe("Stripe webhook: a Balance payment that lands late", () => {
  it("still stamps a Result waiting on the customer, with no failure", async () => {
    seed({ status: "assigned" });
    expect((await balancePaid()).status).toBe(200);
    expect(h.rows.get(ID)).toMatchObject({ topup_payment_intent_id: "pi_topup" });
    expect(h.rows.get(ID)?.topup_paid_at).toBeTruthy();
    expect(h.failures).toEqual([]);
  });

  it.each(["cancelled", "declined", "expired"])(
    "MONEY: on a Result %s with no Order, marks it paid online so it can't be recorded as paid in store, and records a failure to settle",
    async (status) => {
      seed({ status });
      expect((await balancePaid()).status).toBe(200);
      expect(h.rows.get(ID)).toMatchObject({ status, topup_payment_intent_id: "pi_topup" });
      expect(h.rows.get(ID)?.topup_paid_at).toBeTruthy();
      expect(h.failures).toHaveLength(1);
      expect(String(h.failures[0]!.error)).toContain(`arrived after the Result had ended (${status})`);
    },
  );

  it("MONEY: on a Result whose Order this payment is not part of, says a paid Order means the customer paid twice and the online payment needs refunding", async () => {
    seed({ status: "captured", order_id: "order-77" });
    expect((await balancePaid()).status).toBe(200);
    expect(h.rows.get(ID)).toMatchObject({ topup_payment_intent_id: null, topup_paid_at: null });
    expect(h.failures).toHaveLength(1);
    expect(String(h.failures[0]!.error)).toBe(
      "Balance payment pi_topup for Result aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa arrived after the Result already had Order order-77, which this payment is not part of. If that Order is paid, the customer has paid twice: refund this online payment.",
    );
  });

  it("MONEY: never asks for a refund of the Balance payment the customer's own Accept already put on the Result and its Order", async () => {
    seed({ status: "captured", order_id: "order-77", topup_payment_intent_id: "pi_topup", topup_paid_at: "2026-12-01T00:00:00.000Z" });
    expect((await balancePaid()).status).toBe(200);
    expect(h.rows.get(ID)).toMatchObject({ topup_payment_intent_id: "pi_topup", topup_paid_at: "2026-12-01T00:00:00.000Z" });
    expect(h.failures).toEqual([]);
  });

  it("says the same thing when Stripe sends the late payment of an ended Result a second time", async () => {
    seed({ status: "cancelled" });
    await balancePaid();
    await balancePaid();
    expect(h.failures).toHaveLength(2);
    expect(String(h.failures[1]!.error)).toBe(String(h.failures[0]!.error));
  });

  it("does not overwrite a Balance payment already stamped on an ended Result", async () => {
    seed({ status: "cancelled", topup_payment_intent_id: "pi_first", topup_paid_at: "2026-12-01T00:00:00.000Z" });
    await balancePaid();
    expect(h.rows.get(ID)).toMatchObject({ topup_payment_intent_id: "pi_first" });
    expect(h.failures).toHaveLength(1);
  });
});
