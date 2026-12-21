import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { refundPayment } from "@/lib/stripe/refunds";
import { closeOpenCheckout } from "@/lib/stripe/close-checkout";
import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { updateCustomerStats } from "@/lib/ecommerce/customers";
import { decrementCouponUsage } from "@/lib/ecommerce/discounts";
import { scheduleLabelCancel } from "@/lib/shipping/schedule-labels";
import {
  refundableAmount,
  cancelRefundIdempotencyKey,
  isPaidOrder,
} from "@/lib/ecommerce/admin-refund";
import { isFreeOrder, paidOutsideStripe } from "@/lib/ecommerce/outside-stripe";
import { releaseCancelledOrderPoints } from "@/lib/staff-orders/points";
import { currentStaff, recordResultWork, resultIdsOfOrder } from "@/lib/results/staff-work-record";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("orders-edit");
  if (denied) return denied;

  const { id: orderId } = await params;
  const admin = supabaseAdmin();

  const { data: order, error } = await admin
    .from("orders")
    .select(
      "id, order_number, payment_reference, paid_at, payment_method, total, amount_refunded, amount_captured, currency, status, stripe_session_id, coupon_id, customer_id"
    )
    .eq("id", orderId)
    .single();

  if (error || !order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const sessionRead = order.stripe_session_id as string | null;
  if (order.status === "cancelled") {
    return NextResponse.json({ error: "Order is already cancelled" }, { status: 400 });
  }

  if (order.status === "refunded") {
    return NextResponse.json({ error: "Order is already refunded" }, { status: 400 });
  }

  if (paidOutsideStripe(order) && !order.payment_reference) {
    return NextResponse.json(
      {
        error:
          "This order was paid outside Stripe, so cancelling it cannot send the money back. Return the money the way it came, then use Record refund on the order: a full refund closes it.",
      },
      { status: 400 },
    );
  }

  if (isFreeOrder(order)) {
    const { data: updated, error: updErr } = await admin
      .from("orders")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("id", orderId)
      .eq("payment_method", order.payment_method)
      .eq("status", order.status)
      .not("paid_at", "is", null)
      .select("*")
      .maybeSingle();
    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
    if (!updated) {
      return NextResponse.json(
        { error: "This order changed while it was being cancelled. Refresh the page and try again." },
        { status: 409 },
      );
    }
    await releaseCancelledOrderPoints(admin, orderId);
    scheduleLabelCancel(admin, orderId);
    if (order.coupon_id) {
      await decrementCouponUsage(order.coupon_id).catch((err) =>
        console.error(`[cancel] Coupon usage decrement failed for ${orderId}:`, err),
      );
    }
    if (order.customer_id) {
      await updateCustomerStats(order.customer_id).catch((err) =>
        console.error(`[cancel] Customer stats update failed for ${orderId}:`, err),
      );
    }
    await addOrderTimelineEvent(
      orderId,
      "cancelled",
      "Staff cancelled a free order — no money moved. Its stock was taken out when it was confirmed: restock what comes back.",
      {}
    );
    return NextResponse.json({ ok: true, refunded: false, row: updated });
  }

  if (isPaidOrder(order)) {
    const refundDenied = await requireAdmin("orders-refund");
    if (refundDenied) return refundDenied;

    const remaining = refundableAmount(order);
    if (remaining <= 0) {
      return NextResponse.json({ error: "Nothing left to refund" }, { status: 400 });
    }

    const amountCents = Math.round(remaining * 100);
    const stripeRefund = await refundPayment({
      paymentIntentId: order.payment_reference!,
      idempotencyKey: cancelRefundIdempotencyKey(orderId, amountCents),
      reason: "requested_by_customer",
      metadata: { order_id: orderId, cancel: "true" },
    });

    await addOrderTimelineEvent(
      orderId,
      "cancel_initiated",
      `Staff cancelled paid order — full refund initiated (${remaining} ${order.currency})`,
      { stripe_refund_id: stripeRefund.id, amount: remaining }
    );

    return NextResponse.json({
      ok: true,
      refunded: true,
      stripe_refund_id: stripeRefund.id,
      amount: remaining,
    });
  }

  const closed = await closeOpenCheckout(sessionRead);
  if (closed === "complete") {
    return NextResponse.json(
      { error: "This order was just paid. Refresh the page; cancelling it now refunds it." },
      { status: 409 },
    );
  }
  if (closed === "failed") {
    return NextResponse.json(
      { error: "Could not close this order's Stripe Checkout. Try again in a moment." },
      { status: 502 },
    );
  }

  const dropping = await resultIdsOfOrder(orderId, "awaiting_payment");
  const now = new Date().toISOString();
  const write = admin
    .from("orders")
    .update({ status: "cancelled", cancelled_at: now })
    .eq("id", orderId)
    .is("paid_at", null);
  const { data: updated, error: updErr } = await (sessionRead
    ? write.eq("stripe_session_id", sessionRead)
    : write.is("stripe_session_id", null)
  )
    .select("*")
    .maybeSingle();

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json(
      { error: "This order's payment changed while it was being cancelled. Refresh the page and try again." },
      { status: 409 },
    );
  }
  await releaseCancelledOrderPoints(admin, orderId);

  await addOrderTimelineEvent(
    orderId,
    "cancelled",
    "Staff cancelled unpaid order — no money moved",
    {}
  );

  await recordResultWork({
    ctx: await currentStaff(),
    resultIds: dropping,
    action: "result.dropped_by_order_cancel",
    before: { status: "awaiting_payment", order_id: orderId },
    after: { status: "held", order_id: null, order_number: order.order_number },
  });

  return NextResponse.json({ ok: true, refunded: false, row: updated });
}
