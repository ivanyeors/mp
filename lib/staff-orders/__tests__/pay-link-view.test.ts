import { describe, expect, it } from "vitest";

import {
  PAYMENT_EVENT_GRACE_MS,
  awaitsLinkPayment,
  payLinkView,
  paymentWatchSettled,
  type PayLinkTimelineEvent,
} from "@/lib/staff-orders/pay-link-view";

const NOW = new Date("2026-12-18T15:00:00Z");
const OPEN_LINK = { expires_at: "2026-12-25T15:25:00Z" };
const LAPSED_LINK = { expires_at: "2026-12-17T15:25:00Z" };
const PAID_AT = "2026-12-18T14:43:00Z";

const unpaid = { status: "pending", paid_at: null, payment_method: null };

const event = (metadata: Record<string, unknown>, created_at = PAID_AT): PayLinkTimelineEvent => ({
  event_type: "payment_confirmed",
  metadata,
  created_at,
});

const webhookConfirmed = event({ stripe_session_id: "cs_test_1", payment_intent: "pi_test_1" });
const staffMarked = (payment_method: string, marked_by = "staff@example.com") =>
  event({ source: "staff_mark_paid", marked_by, payment_method, payment_intent: null });

describe("payLinkView while the order is unpaid", () => {
  it("waits while the link is open", () => {
    expect(payLinkView(unpaid, [], OPEN_LINK, NOW)).toEqual({ kind: "waiting" });
    expect(payLinkView({ ...unpaid, status: "payment_failed" }, [], OPEN_LINK, NOW)).toEqual({ kind: "waiting" });
  });

  it("is expired once the link lapses, and closed once the order can't be paid", () => {
    expect(payLinkView(unpaid, [], LAPSED_LINK, NOW)).toEqual({ kind: "expired" });
    expect(payLinkView({ ...unpaid, status: "cancelled" }, [], OPEN_LINK, NOW)).toEqual({ kind: "closed" });
  });
});

describe("payLinkView once the order is paid", () => {
  const paid = (payment_method: string | null) => ({ status: "confirmed", paid_at: PAID_AT, payment_method });

  it("calls a Stripe webhook payment a payment through the link", () => {
    expect(payLinkView(paid("stripe"), [webhookConfirmed], OPEN_LINK, NOW)).toEqual({
      kind: "paidByLink",
      paidAt: PAID_AT,
    });
  });

  it("never calls a staff mark a payment through the link, even one matched to a Stripe payment", () => {
    for (const method of ["cash", "bank_transfer", "other", "stripe"]) {
      const view = payLinkView(paid(method), [staffMarked(method)], OPEN_LINK, NOW);
      expect(view).toEqual({ kind: "markedPaid", paidAt: PAID_AT, by: "staff@example.com", method });
    }
  });

  it("goes by the latest payment event when there are several", () => {
    const earlier = event({ stripe_session_id: "cs_old" }, "2026-12-18T10:00:00Z");
    const view = payLinkView(paid("cash"), [staffMarked("cash"), earlier], OPEN_LINK, NOW);
    expect(view.kind).toBe("markedPaid");
  });

  it("still says staff marked it when a cash payment has no event on record", () => {
    expect(payLinkView(paid("cash"), [], OPEN_LINK, NOW)).toEqual({
      kind: "markedPaid",
      paidAt: PAID_AT,
      by: null,
      method: "cash",
    });
  });

  it("does not claim the link from the payment method alone", () => {
    expect(payLinkView(paid("stripe"), [], OPEN_LINK, NOW)).toEqual({ kind: "paid", paidAt: PAID_AT, method: "stripe" });
    const unrelated = { event_type: "note", metadata: { stripe_session_id: "cs_x" }, created_at: PAID_AT };
    expect(payLinkView(paid("stripe"), [unrelated], OPEN_LINK, NOW).kind).toBe("paid");
  });

  it("reads a paid order as paid whatever the link's expiry", () => {
    expect(payLinkView(paid("stripe"), [webhookConfirmed], LAPSED_LINK, NOW).kind).toBe("paidByLink");
  });
});

describe("awaitsLinkPayment", () => {
  it("is true only for an unpaid order the link can still take money for", () => {
    expect(awaitsLinkPayment({ status: "pending", paid_at: null })).toBe(true);
    expect(awaitsLinkPayment({ status: "payment_failed", paid_at: null })).toBe(true);
    expect(awaitsLinkPayment({ status: "pending", paid_at: PAID_AT })).toBe(false);
    expect(awaitsLinkPayment({ status: "cancelled", paid_at: null })).toBe(false);
  });
});

describe("paymentWatchSettled", () => {
  const justPaid = { status: "confirmed", paid_at: "2026-12-18T14:59:55Z", payment_method: "stripe" };
  const NOW_AFTER = new Date(Date.parse(justPaid.paid_at) + 5_000);

  it("keeps watching while the order still waits for payment", () => {
    expect(paymentWatchSettled(unpaid, [], NOW)).toBe(false);
  });

  it("keeps watching a just-paid Stripe order until the webhook has written its payment event", () => {
    expect(paymentWatchSettled(justPaid, [], NOW_AFTER)).toBe(false);
    expect(paymentWatchSettled(justPaid, [webhookConfirmed], NOW_AFTER)).toBe(true);
  });

  it("stops for a staff mark, a cancelled order, or once the payment event is overdue", () => {
    expect(paymentWatchSettled({ ...justPaid, payment_method: "cash" }, [], NOW_AFTER)).toBe(true);
    expect(paymentWatchSettled({ ...justPaid, payment_method: "stripe" }, [staffMarked("stripe")], NOW_AFTER)).toBe(true);
    expect(paymentWatchSettled({ ...unpaid, status: "cancelled" }, [], NOW_AFTER)).toBe(true);
    const overdue = new Date(Date.parse(justPaid.paid_at) + PAYMENT_EVENT_GRACE_MS);
    expect(paymentWatchSettled(justPaid, [], overdue)).toBe(true);
  });
});
