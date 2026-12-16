import type Stripe from "stripe";

import { getStripe } from "@/lib/stripe/client";

export type CheckoutState = "open" | "taking_money" | "closed";

export function checkoutState(
  session: Pick<Stripe.Checkout.Session, "status" | "payment_status">,
  orderStatus: string,
): CheckoutState {
  if (session.status === "open") return "open";
  if (session.status !== "complete") return "closed";
  const delayedPaymentFailed = session.payment_status === "unpaid" && orderStatus === "payment_failed";
  return delayedPaymentFailed ? "closed" : "taking_money";
}

function isMissingSession(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "resource_missing";
}

export async function retrieveCheckout(stripe: Stripe, sessionId: string): Promise<Stripe.Checkout.Session | null> {
  try {
    return await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err) {
    if (isMissingSession(err)) return null;
    throw err;
  }
}

export type CheckoutClosed = "closed" | "complete" | "failed";

export async function closeOpenCheckout(
  order: { stripe_session_id: string | null; status: string },
  stripe: () => Stripe = getStripe,
): Promise<CheckoutClosed> {
  const sessionId = order.stripe_session_id;
  if (!sessionId) return "closed";
  try {
    const session = await retrieveCheckout(stripe(), sessionId);
    const state = session ? checkoutState(session, order.status) : "closed";
    if (state === "taking_money") return "complete";
    if (state === "open") await stripe().checkout.sessions.expire(sessionId);
    return "closed";
  } catch (err) {
    console.error(`[checkout] Could not close Checkout ${sessionId}:`, err);
    return "failed";
  }
}
