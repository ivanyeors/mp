import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";

import { updateCustomerStats } from "@/lib/ecommerce/customers";
import { incrementCouponUsage } from "@/lib/ecommerce/discounts";
import { deductInventoryForOrder } from "@/lib/ecommerce/inventory-deduction";
import { recordLedgerEntry, rollupOrderMoney } from "@/lib/ecommerce/money-ledger";
import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { sendPaidOrderEmails } from "@/lib/invoice/receipt";
import { scheduleAutoLabel } from "@/lib/shipping/schedule-labels";
import { getStripe } from "@/lib/stripe/client";
import { paymentIntentCapturedAt, stripeTime } from "@/lib/stripe/money-time";
import { loadPayLinkRow } from "@/lib/staff-orders/link";
import { pointsWereReturned } from "@/lib/staff-orders/points";
import { settleResultOrder } from "@/lib/staff-orders/result-settlement";
import {
  FREE_ORDER_METHOD,
  OUTSIDE_STRIPE_METHOD_LABELS,
  OUTSIDE_STRIPE_SOURCE,
} from "@/lib/ecommerce/outside-stripe";
import { PAYABLE_STATUSES, isFreeTotal, type PaidHow } from "@/lib/staff-orders/shared";
import { checkStripePayment, ledgerOwners } from "@/lib/staff-orders/stripe-payments";
import { checkoutState, retrieveCheckout } from "@/lib/stripe/close-checkout";

export type MarkPaidActor = { userId: string; email: string };

export type SettleHow = PaidHow | { kind: "free" };

export type MarkPaidOptions = {
  outsideDatedAt?: { at: Date; because: "result_created" };
  sendEmails?: boolean;
};

const DATED_BECAUSE: Record<NonNullable<MarkPaidOptions["outsideDatedAt"]>["because"], string> = {
  result_created: "when the customisation was made",
};

const sgDay = (at: Date) =>
  new Intl.DateTimeFormat("en-SG", { timeZone: "Asia/Singapore", day: "numeric", month: "short", year: "numeric" }).format(at);

export type MarkPaidOutcome =
  | { ok: true; paidAt: string; method: string; warnings: string[] }
  | { ok: false; status: number; error: string };

const ORDER_COLUMNS =
  "id, order_number, email, currency, subtotal, shipping_amount, tax_amount, discount_amount, points_spent, total, status, paid_at, payment_method, payment_reference, coupon_id, customer_id, shipping_address, stripe_session_id, order_items(*)";

type OrderRow = {
  id: string;
  order_number: string;
  email: string;
  currency: string | null;
  subtotal: number;
  shipping_amount: number;
  tax_amount: number;
  discount_amount: number;
  points_spent: number | null;
  total: number;
  status: string;
  paid_at: string | null;
  payment_method: string | null;
  payment_reference: string | null;
  coupon_id: string | null;
  customer_id: string | null;
  stripe_session_id: string | null;
  shipping_address: { recipient?: string } | null;
  order_items: Array<{
    variant_id: string;
    quantity: number;
    product_title: string;
    variant_title: string | null;
    total_price: number;
    kind: string | null;
  }> | null;
};

const refuse = (status: number, error: string): MarkPaidOutcome => ({ ok: false, status, error });

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function flag(admin: SupabaseClient, orderId: string, eventType: string, detail: string, warnings: string[]) {
  warnings.push(detail);
  await admin.from("orders").update({ needs_attention: true }).eq("id", orderId);
  await addOrderTimelineEvent(orderId, eventType, detail, {}).catch((err) =>
    console.error(`[staff-order] Could not note "${eventType}" on ${orderId}:`, err),
  );
}

type Payment = {
  paidAt: string;
  method: string;
  reference: string | null;
  ledgerMetadata: Record<string, unknown>;
  timeline: string;
};

async function stripePayment(
  admin: SupabaseClient,
  stripe: Stripe,
  order: OrderRow,
  paymentIntentId: string,
  actor: MarkPaidActor,
): Promise<Payment | MarkPaidOutcome> {
  const checked = await checkStripePayment(admin, stripe, paymentIntentId, {
    amount: Number(order.total),
    currency: order.currency ?? "SGD",
    orderId: order.id,
  });
  if (!checked.ok) return refuse(checked.status, checked.error);
  const { intent } = checked;
  const charge = typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  const paidAt = (await paymentIntentCapturedAt(stripe, intent.id)) ?? stripeTime(charge?.created ?? intent.created);
  return {
    paidAt,
    method: "stripe",
    reference: intent.id,
    ledgerMetadata: { source: "staff_mark_paid", marked_by: actor.email },
    timeline: `Marked paid by ${actor.email}: Stripe payment ${intent.id}.`,
  };
}

function outsidePayment(
  how: Extract<PaidHow, { kind: "outside" }>,
  actor: MarkPaidActor,
  now: Date,
  dated: MarkPaidOptions["outsideDatedAt"],
): Payment {
  const label = OUTSIDE_STRIPE_METHOD_LABELS[how.method];
  const at = dated && dated.at.getTime() < now.getTime() ? dated.at : now;
  const datedLine = dated ? ` Dated ${sgDay(at)}, ${DATED_BECAUSE[dated.because]}.` : "";
  return {
    paidAt: at.toISOString(),
    method: how.method,
    reference: null,
    ledgerMetadata: {
      source: OUTSIDE_STRIPE_SOURCE,
      method: how.method,
      note: how.note ?? null,
      marked_by: actor.email,
      ...(dated ? { dated_by: dated.because, marked_at: now.toISOString() } : {}),
    },
    timeline: `Marked paid by ${actor.email}, outside Stripe: ${label}.${how.note ? ` Note: ${how.note}` : ""}${datedLine}`,
  };
}

function freePayment(actor: MarkPaidActor, now: Date): Payment {
  return {
    paidAt: now.toISOString(),
    method: FREE_ORDER_METHOD,
    reference: null,
    ledgerMetadata: {},
    timeline: `Confirmed by ${actor.email} with nothing to pay: the order is free, so no money moved.`,
  };
}

async function closeOpenCheckout(
  order: OrderRow,
  how: SettleHow,
  stripe: () => Stripe,
): Promise<MarkPaidOutcome | null> {
  if (!order.stripe_session_id) return null;
  try {
    const session = await retrieveCheckout(stripe(), order.stripe_session_id);
    const was = session ? checkoutState(session) : "closed";
    if (session && was === "taking_money") {
      const paidWith = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
      if (how.kind === "stripe" && paidWith === how.payment_intent_id) return null;
      return refuse(409, "This order was just paid through its payment link. Refresh the page.");
    }
    if (was === "open") await stripe().checkout.sessions.expire(order.stripe_session_id);
    return null;
  } catch (err) {
    console.error(`[staff-order] Could not close the Checkout for ${order.id}:`, err);
    return refuse(502, "Could not close this order's open Stripe Checkout, so it was not marked paid. Try again in a moment.");
  }
}

async function closeCheckoutOpenedMeanwhile(
  admin: SupabaseClient,
  orderId: string,
  alreadyClosed: string | null,
  stripe: () => Stripe,
): Promise<void> {
  const { data } = await admin.from("orders").select("stripe_session_id").eq("id", orderId).maybeSingle();
  const sessionId = (data?.stripe_session_id as string | null | undefined) ?? null;
  if (!sessionId || sessionId === alreadyClosed) return;
  try {
    await stripe().checkout.sessions.expire(sessionId);
  } catch (err) {
    console.error(`[staff-order] Could not close the Checkout ${sessionId} opened while ${orderId} was marked paid:`, err);
  }
}

export async function markStaffOrderPaid(
  admin: SupabaseClient,
  orderId: string,
  how: SettleHow,
  actor: MarkPaidActor,
  now: Date = new Date(),
  opts: MarkPaidOptions = {},
): Promise<MarkPaidOutcome> {
  const link = await loadPayLinkRow(admin, orderId);
  if (!link) return refuse(404, "Only an order Staff made can be marked paid.");

  const { data, error } = await admin.from("orders").select(ORDER_COLUMNS).eq("id", orderId).maybeSingle();
  if (error) return refuse(500, error.message);
  if (!data) return refuse(404, "Order not found");
  const order = data as unknown as OrderRow;
  if (order.paid_at) return refuse(409, "This order is already paid.");
  if (!PAYABLE_STATUSES.has(order.status)) {
    return refuse(409, `This order is ${order.status.replace(/_/g, " ")}, so it can't be marked paid.`);
  }
  if (Number(order.points_spent ?? 0) > 0 && (await pointsWereReturned(admin, orderId))) {
    return refuse(409, "The points used on this order went back to the customer, so it can't be paid at this total. Make a new order.");
  }

  const free = isFreeTotal(Number(order.total));

  let stripeClient: Stripe | null = null;
  const stripe = () => (stripeClient ??= getStripe());

  let payment: Payment;
  if (free) {
    payment = freePayment(actor, now);
  } else if (how.kind === "stripe") {
    let client: Stripe;
    try {
      client = stripe();
    } catch {
      return refuse(503, "Stripe isn't connected here, so a Stripe payment can't be checked.");
    }
    const checked = await stripePayment(admin, client, order, how.payment_intent_id, actor);
    if ("ok" in checked) return checked;
    payment = checked;
  } else if (how.kind === "outside") {
    payment = outsidePayment(how, actor, now, opts.outsideDatedAt);
  } else {
    return refuse(409, "This order has something to pay, so it can't be confirmed as free.");
  }

  const stillOpen = await closeOpenCheckout(order, how, stripe);
  if (stillOpen) return stillOpen;

  const closedSession = order.stripe_session_id;
  const before = {
    status: order.status,
    payment_method: order.payment_method,
    payment_reference: order.payment_reference,
  };
  const { data: confirmed, error: confirmError } = await admin
    .from("orders")
    .update({
      status: "confirmed",
      paid_at: payment.paidAt,
      payment_method: payment.method,
      payment_reference: payment.reference,
    })
    .eq("id", orderId)
    .is("paid_at", null)
    .in("status", [...PAYABLE_STATUSES])
    .eq("total", order.total)
    .select("id");
  if (confirmError) return refuse(500, confirmError.message);
  if (!confirmed?.length) return refuse(409, "This order changed while you were marking it paid. Refresh the page.");

  const undo = async (status: number, message: string): Promise<MarkPaidOutcome> => {
    const { error: undoError } = await admin
      .from("orders")
      .update({ ...before, paid_at: null })
      .eq("id", orderId)
      .eq("paid_at", payment.paidAt);
    if (undoError) console.error(`[staff-order] Could not undo marking ${orderId} paid:`, undoError.message);
    return refuse(status, message);
  };

  if (!free) {
    let recorded: boolean;
    try {
      ({ recorded } = await recordLedgerEntry(admin, orderId, {
        type: "charge",
        amount: Number(order.total),
        currency: order.currency ?? "SGD",
        stripeObjectId: payment.reference,
        metadata: payment.ledgerMetadata,
        occurredAt: payment.paidAt,
      }));
    } catch (err) {
      return undo(500, `The payment could not be recorded, so the order was not marked paid: ${errorText(err)}`);
    }
    if (!recorded && payment.reference) {
      const owner = await ledgerOwners(admin, [payment.reference])
        .then((owners) => owners.get(payment.reference!))
        .catch(() => undefined);
      if (owner !== orderId) return undo(409, "That Stripe payment already belongs to another order or customisation.");
    }
    await rollupOrderMoney(admin, orderId);
  }
  await closeCheckoutOpenedMeanwhile(admin, orderId, closedSession, stripe);

  const warnings: string[] = [];

  const { data: claimed, error: claimError } = await admin
    .from("orders")
    .update({ inventory_deducted_at: now.toISOString() })
    .eq("id", orderId)
    .is("inventory_deducted_at", null)
    .select("id");
  if (claimError) {
    await flag(admin, orderId, "oversold", `Marked paid, but its stock was not taken out: ${claimError.message}`, warnings);
  } else if (claimed?.length) {
    try {
      await deductInventoryForOrder(orderId, order.order_items ?? [], admin);
    } catch (err) {
      await admin.from("orders").update({ inventory_deducted_at: null }).eq("id", orderId);
      await flag(admin, orderId, "oversold", `Marked paid, but it could not be fulfilled from stock: ${errorText(err)}`, warnings);
    }
  }

  let handedOver = false;
  try {
    const settlement = await settleResultOrder(admin, orderId);
    handedOver = settlement.inStoreHandover;
    warnings.push(...settlement.warnings);
  } catch (err) {
    await flag(admin, orderId, "result_not_captured", `Marked paid, but its customisation was not settled: ${errorText(err)}`, warnings);
  }

  if (order.coupon_id) {
    const counted = await incrementCouponUsage(order.coupon_id).catch((err) => {
      console.error(`[staff-order] Coupon usage increment failed for ${orderId}:`, err);
      return true;
    });
    if (!counted) {
      await flag(admin, orderId, "coupon_limit_reached", "This order used a coupon that had already reached its usage limit.", warnings);
    }
  }

  if (order.customer_id) {
    await updateCustomerStats(order.customer_id).catch((err) =>
      console.error(`[staff-order] Customer stats update failed for ${orderId}:`, err),
    );
  }

  await addOrderTimelineEvent(orderId, "payment_confirmed", payment.timeline, {
    source: "staff_mark_paid",
    marked_by: actor.email,
    payment_method: payment.method,
    payment_intent: payment.reference,
  }).catch((err) => console.error(`[staff-order] Could not note the payment on ${orderId}:`, err));

  if (opts.sendEmails === false) {
    await addOrderTimelineEvent(orderId, "receipt_not_sent", `No receipt emailed: ${actor.email} chose not to send one.`, {
      marked_by: actor.email,
    }).catch((err) => console.error(`[staff-order] Could not note the unsent receipt on ${orderId}:`, err));
  } else {
    try {
      await sendPaidOrderEmails(orderId, { ...order, currency: order.currency ?? "SGD", paid_at: payment.paidAt }, admin);
    } catch (err) {
      console.error(`[staff-order] Order emails failed for ${orderId}:`, err);
      warnings.push("Marked paid, but the confirmation email could not be sent.");
    }
  }

  if (!handedOver) scheduleAutoLabel(admin, orderId);

  return { ok: true, paidAt: payment.paidAt, method: payment.method, warnings };
}
