import { describe, expect, it } from "vitest";
import type { PaymentReminderView } from "@/lib/payment-reminders";
import { resultStage } from "../result-stage";
import {
  reminderText,
  rowAction,
  rowAmount,
  rowBucket,
  rowChannel,
  rowStatus,
  type QueueRowFacts,
  type QueueRowInput,
} from "../queue-row";

const NOW = new Date("2026-12-17T08:00:00Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const ahead = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

const staged = (facts: Partial<QueueRowFacts>): QueueRowInput => {
  const row: QueueRowFacts = {
    status: "held",
    source: "online_purchase",
    payment_intent_id: "pi_1",
    created_at: ago(2 * DAY),
    order_id: null,
    authorized_amount: 320,
    customer_email: "c@example.com",
    order: null,
    ...facts,
  };
  const stage = resultStage(
    {
      status: row.status ?? null,
      source: row.source ?? null,
      payment_intent_id: row.payment_intent_id ?? null,
      created_at: row.created_at,
      order_id: row.order_id ?? null,
      topup_paid_at: null,
      authorized_amount: row.authorized_amount == null ? null : Number(row.authorized_amount),
      order: row.order ? { delivered_at: null, ...row.order } : null,
    },
    NOW,
  );
  return { ...row, ...stage };
};

const reminders = (over: Partial<PaymentReminderView> = {}): PaymentReminderView => ({
  via: "payment_reminder",
  canRemind: true,
  sent: 0,
  max: 3,
  lastSentAt: null,
  lastDaySentAt: null,
  nextDueAt: null,
  nextIsLastDay: false,
  ...over,
});

const view = (input: QueueRowInput) => ({
  bucket: rowBucket(input, NOW),
  ...rowStatus(input, NOW),
  action: rowAction(input, NOW),
});

describe("a row's status text and action, per tab", () => {
  it("To do: a held build to assign counts down the hold and offers Assign build", () => {
    expect(view(staged({ created_at: ago(2 * DAY) }))).toMatchObject({
      bucket: "to_do",
      text: "Hold ends in 5 days",
      tone: "plain",
      note: null,
      action: "assign_build",
    });
  });

  it("To do: an Assist link build with no hold says how long it has waited", () => {
    const input = staged({ source: "staff_assisted", payment_intent_id: null, authorized_amount: null, created_at: ago(3 * DAY + HOUR) });
    expect(view(input)).toMatchObject({ bucket: "to_do", text: "Waiting 3 days", action: "assign_build" });
  });

  it("To do: a Pay in-store Order waiting for Mark as paid opens the Order", () => {
    const input = staged({
      status: "awaiting_payment",
      source: "online_purchase",
      payment_intent_id: null,
      authorized_amount: null,
      order_id: "o1",
      order: { status: "pending", paid_at: null, payment_link_sent_at: null, total: 299, currency: "SGD" },
    });
    expect(view(input)).toMatchObject({
      bucket: "to_do",
      text: "Awaiting payment: Mark as paid on its Order, or send the Payment link",
      tone: "urgent",
      action: "open_order",
    });
  });

  it("To do: a payment that did not complete names the problem and opens the Result", () => {
    const input = { ...staged({ status: "assigned" }), stage: "stuck" as const, stuckReason: "topup_unsettled" as const };
    expect(view(input)).toMatchObject({
      bucket: "to_do",
      text: "Top-up paid — not settled into an Order",
      tone: "urgent",
      action: "open",
    });
  });

  it("Waiting on customer: the hold countdown turns red at 1 day left, not before", () => {
    const twoDays = view(staged({ status: "assigned", created_at: ago(5 * DAY) }));
    expect(twoDays).toMatchObject({ bucket: "waiting", text: "Hold ends in 2 days", tone: "plain" });

    const justOverADay = view(staged({ status: "assigned", created_at: ago(6 * DAY - HOUR) }));
    expect(justOverADay).toMatchObject({ text: "Hold ends in 2 days", tone: "plain" });

    const oneDay = view(staged({ status: "assigned", created_at: ago(6 * DAY) }));
    expect(oneDay).toMatchObject({ bucket: "waiting", text: "Hold ends in 1 day", tone: "urgent" });

    const hours = view(staged({ status: "assigned", created_at: ago(6 * DAY + 4 * HOUR) }));
    expect(hours).toMatchObject({ bucket: "waiting", text: "Hold ends in 20 hours", tone: "urgent", action: "request_payment" });
  });

  it("Waiting on customer: the hold clock starts when the card was authorised", () => {
    const input = staged({ status: "assigned", created_at: ago(10 * DAY), card_authorized_at: ago(2 * DAY) });
    expect(view(input)).toMatchObject({ text: "Hold ends in 5 days" });
  });

  it("Waiting on customer: an assigned build with no hold says how long since assignment", () => {
    const input = staged({
      status: "assigned",
      source: "staff_assisted",
      payment_intent_id: null,
      created_at: ago(9 * DAY),
      assigned_at: ago(3 * DAY + HOUR),
    });
    expect(view(input)).toMatchObject({ bucket: "waiting", text: "Waiting 3 days", action: "request_payment" });
  });

  it("Waiting on customer: shows the reminders under the wait", () => {
    const at = (r: PaymentReminderView) => view(staged({ status: "assigned", reminders: r })).note;
    expect(at(reminders({ sent: 1, nextDueAt: ahead(2 * DAY) }))).toEqual({
      text: "Reminder 1 of 3 sent · next in 2 days",
      tone: "muted",
    });
    expect(at(reminders({ sent: 3, lastDaySentAt: ago(HOUR) }))?.text).toBe("Last-day reminder sent");
    expect(at(reminders({ canRemind: false }))?.text).toBe("No email: cannot be reminded");
  });

  it("Waiting on customer: a live Payment link counts down to its end and opens the Order", () => {
    const input = staged({
      status: "awaiting_payment",
      source: "online_purchase",
      payment_intent_id: null,
      authorized_amount: null,
      order_id: "o1",
      order: {
        status: "pending",
        paid_at: null,
        payment_link_sent_at: ago(3 * DAY),
        payment_link_expires_at: ahead(4 * DAY),
        total: 299,
        currency: "SGD",
      },
      reminders: reminders({ via: "payment_link_reminder", sent: 1, nextDueAt: ahead(DAY - HOUR), nextIsLastDay: true }),
    });
    expect(view(input)).toMatchObject({
      bucket: "waiting",
      text: "Payment link sent · ends in 4 days",
      note: { text: "Reminder 1 of 3 sent · last-day reminder in 23 hours" },
      action: "open_order",
    });
  });

  it("Done: the Order number and the Order's own status, linking to it", () => {
    const input = staged({
      status: "captured",
      order_id: "o1",
      order: { status: "shipped", paid_at: ago(DAY), order_number: "MP-1042", total: 320, currency: "SGD" },
    });
    expect(view(input)).toMatchObject({
      bucket: "done",
      text: "Order MP-1042 · Shipped",
      linksOrder: true,
      note: null,
      action: "open_order",
    });
  });

  it("Done: an Order needing attention is flagged under the Order line", () => {
    const input = staged({
      status: "captured",
      order_id: "o1",
      order: { status: "confirmed", paid_at: ago(DAY), order_number: "MP-7", needs_attention: true },
    });
    expect(view(input)).toMatchObject({ bucket: "done", text: "Order MP-7 · Confirmed", note: { text: "Order needs attention", tone: "urgent" } });
  });

  it("Dropped: the reason, and Open (no Send continue link yet)", () => {
    expect(view(staged({ status: "declined" }))).toMatchObject({ bucket: "dropped", text: "Declined", tone: "muted", action: "open" });
    expect(view(staged({ status: "expired" })).text).toBe("Hold expired");
    expect(view(staged({ payment_intent_id: null })).text).toBe("Left at the card step");
    expect(view(staged({ source: null, payment_intent_id: null, authorized_amount: null })).text).toBe("Saved, not bought");
    expect(view(staged({ status: null, source: null, payment_intent_id: null, authorized_amount: null, data: {} })).text).toMatch(
      /^Stopped at |^Saw their recommendation$/,
    );
  });

  it("Dropped: says under the reason what marketing can do with it", () => {
    const declined = { status: "declined" } as const;
    expect(view(staged({ ...declined, dropped_marketing: { state: "reminders_sent", sent: 2, of: 3 } })).note).toEqual({
      text: "Reminder 2 of 3 sent",
      tone: "muted",
    });
    expect(view(staged({ ...declined, dropped_marketing: { state: "no_consent" } })).note).toEqual({ text: "No consent", tone: "muted" });
    expect(view(staged({ ...declined, dropped_marketing: { state: "no_email" } })).note).toEqual({ text: "No email", tone: "muted" });
    expect(view(staged({ ...declined, dropped_marketing: null })).note).toBeNull();
    expect(view(staged({ created_at: ago(2 * DAY), dropped_marketing: { state: "no_consent" } })).note).toBeNull();
  });
});

describe("reminder text", () => {
  it("is empty when the row is not waiting on a reminder", () => {
    expect(reminderText(null, NOW)).toBeNull();
    expect(reminderText(reminders(), NOW)).toBeNull();
  });

  it("names the first reminder before any is sent", () => {
    expect(reminderText(reminders({ nextDueAt: ahead(3 * DAY) }), NOW)).toBe("First reminder in 3 days");
    expect(reminderText(reminders({ nextDueAt: ahead(5 * HOUR), nextIsLastDay: true }), NOW)).toBe("Last-day reminder in 5 hours");
  });

  it("stops counting once all are sent and no last-day reminder is owed", () => {
    expect(reminderText(reminders({ sent: 3 }), NOW)).toBe("Reminder 3 of 3 sent");
  });
});

describe("channel", () => {
  it("reads Online for a customer's own customisation and Assist link for an Assist link one", () => {
    expect(rowChannel(staged({}))).toBe("Online");
    expect(rowChannel(staged({ status: "captured", order_id: "o1", has_payment_link: false }))).toBe("Online");
    expect(rowChannel(staged({ source: "staff_assisted", payment_intent_id: null }))).toBe("Assist link");
    expect(rowChannel(staged({ source: "staff_assisted", status: "awaiting_payment", order_id: "o1" }))).toBe("Assist link");
  });

  it("reads In store for a Staff-device Result, which submit writes as online_purchase with no hold", () => {
    const staffDevice = { source: "online_purchase", payment_intent_id: null, authorized_amount: null };
    expect(rowChannel(staged({ ...staffDevice, status: "awaiting_payment", order_id: "o1", has_payment_link: true }))).toBe("In store");
    expect(rowChannel(staged({ ...staffDevice, status: "captured", order_id: "o1", has_payment_link: true }))).toBe("In store");
    expect(rowChannel(staged({ ...staffDevice, status: "held", order_id: null, assigned_at: ago(5 * DAY) }))).toBe("In store");
  });

  it("stays Online for an online Result Staff linked to a Staff order", () => {
    const linked = { order_id: "o1", has_payment_link: true };
    expect(
      rowChannel(staged({ ...linked, status: null, payment_intent_id: null, authorized_amount: null, data: { configurator: "full" } })),
    ).toBe("Online");
    expect(rowChannel(staged({ ...linked, status: "assigned" }))).toBe("Online");
    expect(rowChannel(staged({ ...linked, status: "captured" }))).toBe("Online");
  });

  it("reads In store for a paid Staff-device Result", () => {
    expect(
      rowChannel(staged({ status: "captured", payment_intent_id: null, authorized_amount: null, order_id: "o1", has_payment_link: true })),
    ).toBe("In store");
  });

  it("reads In store for a Staff measurement that never went online", () => {
    expect(rowChannel(staged({ source: null, payment_intent_id: null, authorized_amount: null }))).toBe("In store");
  });
});

describe("amount", () => {
  const order = (over: Partial<NonNullable<QueueRowFacts["order"]>>) => ({
    status: "confirmed",
    paid_at: ago(DAY),
    total: 410,
    currency: "SGD",
    ...over,
  });

  it("is the Order total, Paid, once the Order is paid", () => {
    expect(rowAmount([staged({ status: "captured", order_id: "o1", order: order({}) })], NOW)).toEqual({
      amount: 410,
      currency: "SGD",
      kind: "paid",
    });
  });

  it("reads Refunded or Cancelled, not Paid, when the paid Order was refunded or cancelled, and the status line is red", () => {
    const refunded = staged({ status: "captured", order_id: "o1", order: order({ status: "refunded", order_number: "MP-9" }) });
    expect(rowAmount([refunded], NOW)?.kind).toBe("refunded");
    expect(rowStatus(refunded, NOW)).toMatchObject({ text: "Order MP-9 · Refunded", tone: "urgent" });
    const cancelled = staged({ status: "captured", order_id: "o1", order: order({ status: "cancelled", order_number: "MP-9" }) });
    expect(rowAmount([cancelled], NOW)?.kind).toBe("cancelled");
    expect(rowStatus(cancelled, NOW).tone).toBe("urgent");
    expect(rowStatus(staged({ status: "captured", order_id: "o1", order: order({ status: "shipped" }) }), NOW).tone).toBe("plain");
  });

  it("adds both builds of a pair, held", () => {
    expect(
      rowAmount([staged({ authorized_amount: 320, currency: "SGD" }), staged({ authorized_amount: "90", currency: "SGD" })], NOW),
    ).toEqual({ amount: 410, currency: "SGD", kind: "held" });
  });

  it("adds a half-assigned pair: the Mpillow's quote and the Mbolster's held amount", () => {
    const mpillow = staged({ status: "assigned", final_amount: 300, authorized_amount: 320, currency: "SGD" });
    const mbolster = staged({ status: "held", final_amount: null, authorized_amount: 90, currency: "SGD" });
    expect(rowAmount([mpillow, mbolster], NOW)).toEqual({ amount: 390, currency: "SGD", kind: "quoted" });
  });

  it("never reads Held on a Dropped row, even one still carrying its payment intent", () => {
    for (const status of ["declined", "expired", "cancelled"]) {
      expect(rowAmount([staged({ status, authorized_amount: 320 })], NOW)?.kind).toBe("quoted");
    }
    expect(rowAmount([staged({ payment_intent_id: null, authorized_amount: 320 })], NOW)?.kind).toBe("quoted");
  });

  it("is none when nothing was priced", () => {
    expect(rowAmount([staged({ authorized_amount: null })], NOW)).toBeNull();
  });
});

describe("Waiting on customer with no email", () => {
  it("opens the Result, where the link can be copied, instead of a disabled Request payment", () => {
    expect(view(staged({ status: "assigned", customer_email: null }))).toMatchObject({ bucket: "waiting", action: "open" });
    expect(view(staged({ status: "assigned", customer_email: "a@example.com" })).action).toBe("request_payment");
  });
});
