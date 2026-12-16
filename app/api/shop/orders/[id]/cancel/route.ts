import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { refundPayment } from "@/lib/stripe/refunds";
import { closeOpenCheckout } from "@/lib/stripe/close-checkout";
import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import {
  refundableAmount,
  cancelRefundIdempotencyKey,
  isPaidOrder,
} from "@/lib/ecommerce/admin-refund";
import { paidOutsideStripe } from "@/lib/ecommerce/outside-stripe";
import { releaseCancelledOrderPoints } from "@/lib/staff-orders/points";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("orders");
  if (denied) return denied;

  const { id: orderId } = await params;
  const admin = supabaseAdmin();

  const { data: order, error } = await admin
    .from("orders")
    .select(
      "id, order_number, payment_reference, paid_at, payment_method, total, amount_refunded, amount_captured, currency, status, stripe_session_id"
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

  if (isPaidOrder(order)) {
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

  const closed = await closeOpenCheckout({ stripe_session_id: sessionRead, status: order.status });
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

  return NextResponse.json({ ok: true, refunded: false, row: updated });
}
