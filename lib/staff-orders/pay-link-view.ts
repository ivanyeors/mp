import { isOutsideStripeMethod } from "@/lib/ecommerce/outside-stripe";
import type { OrderTimelineEvent } from "@/lib/types/ecommerce";
import { PAYABLE_STATUSES, payLinkState } from "./shared";

export type PayLinkViewOrder = { status: string; paid_at: string | null; payment_method: string | null };
export type PayLinkTimelineEvent = Pick<OrderTimelineEvent, "event_type" | "metadata" | "created_at">;

export type PayLinkView =
  | { kind: "waiting" }
  | { kind: "expired" }
  | { kind: "closed" }
  | { kind: "paidByLink"; paidAt: string }
  | { kind: "markedPaid"; paidAt: string; by: string | null; method: string | null }
  | { kind: "paid"; paidAt: string; method: string | null };

const STAFF_MARK_PAID_SOURCE = "staff_mark_paid";

export const PAYMENT_EVENT_GRACE_MS = 2 * 60_000;

const nonEmpty = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

function latestPaymentEvent(timeline: readonly PayLinkTimelineEvent[]): PayLinkTimelineEvent | null {
  let latest: PayLinkTimelineEvent | null = null;
  for (const event of timeline) {
    if (event.event_type !== "payment_confirmed") continue;
    if (!latest || Date.parse(event.created_at) >= Date.parse(latest.created_at)) latest = event;
  }
  return latest;
}

export function payLinkView(
  order: PayLinkViewOrder,
  timeline: readonly PayLinkTimelineEvent[],
  link: { expires_at: string },
  now: Date,
): PayLinkView {
  const state = payLinkState(order, link, now);
  if (state === "payable") return { kind: "waiting" };
  if (state === "expired") return { kind: "expired" };
  if (!order.paid_at) return { kind: "closed" };

  const paidAt = order.paid_at;
  const event = latestPaymentEvent(timeline);
  const metadata: Record<string, unknown> = event?.metadata ?? {};
  if (metadata.source === STAFF_MARK_PAID_SOURCE) {
    return {
      kind: "markedPaid",
      paidAt,
      by: nonEmpty(metadata.marked_by),
      method: nonEmpty(metadata.payment_method) ?? order.payment_method,
    };
  }
  if (isOutsideStripeMethod(order.payment_method)) {
    return { kind: "markedPaid", paidAt, by: null, method: order.payment_method };
  }
  if (nonEmpty(metadata.stripe_session_id)) return { kind: "paidByLink", paidAt };
  return { kind: "paid", paidAt, method: order.payment_method };
}

export function awaitsLinkPayment(order: { status: string; paid_at: string | null }): boolean {
  return !order.paid_at && PAYABLE_STATUSES.has(order.status);
}

export function paymentWatchSettled(
  order: PayLinkViewOrder,
  timeline: readonly PayLinkTimelineEvent[],
  now: Date,
): boolean {
  if (awaitsLinkPayment(order)) return false;
  if (!order.paid_at || isOutsideStripeMethod(order.payment_method) || latestPaymentEvent(timeline)) return true;
  return now.getTime() - Date.parse(order.paid_at) >= PAYMENT_EVENT_GRACE_MS;
}
