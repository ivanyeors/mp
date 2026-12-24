import type Stripe from "stripe";

import { getStripe } from "@/lib/stripe/client";

export type CheckoutState = "open" | "taking_money" | "closed";

const PAYMENT_CAN_NO_LONGER_SUCCEED = new Set(["requires_payment_method", "canceled"]);

export function checkoutState(session: Pick<Stripe.Checkout.Session, "status" | "payment_status" | "payment_intent">): CheckoutState {
  if (session.status === "open") return "open";
  if (session.status !== "complete") return "closed";
  if (session.payment_status !== "unpaid") return "taking_money";
  const intent = session.payment_intent;
  const failed = typeof intent === "object" && intent !== null && PAYMENT_CAN_NO_LONGER_SUCCEED.has(intent.status);
  return failed ? "closed" : "taking_money";
}

export function checkoutPaymentFailed(
  session: Pick<Stripe.Checkout.Session, "status" | "payment_intent">,
): boolean {
  const intent = session.payment_intent;
  return (
    session.status === "open" &&
    typeof intent === "object" &&
    intent !== null &&
    PAYMENT_CAN_NO_LONGER_SUCCEED.has(intent.status)
  );
}

function isMissingSession(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "resource_missing";
}

export async function retrieveCheckout(stripe: Stripe, sessionId: string): Promise<Stripe.Checkout.Session | null> {
  try {
    return await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
  } catch (err) {
    if (isMissingSession(err)) return null;
    throw err;
  }
}

export type CheckoutClosed = "closed" | "complete" | "failed";

export async function closeOpenCheckout(
  sessionId: string | null,
  stripe: () => Stripe = getStripe,
): Promise<CheckoutClosed> {
  if (!sessionId) return "closed";
  try {
    const session = await retrieveCheckout(stripe(), sessionId);
    const state = session ? checkoutState(session) : "closed";
    if (state === "taking_money") return "complete";
    if (state === "open") await stripe().checkout.sessions.expire(sessionId);
    return "closed";
  } catch (err) {
    console.error(`[checkout] Could not close Checkout ${sessionId}:`, err);
    return "failed";
  }
}
