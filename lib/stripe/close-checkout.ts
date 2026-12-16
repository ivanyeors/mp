import type Stripe from "stripe";

import { getStripe } from "@/lib/stripe/client";

export type CheckoutClosed = "closed" | "complete" | "failed";

export async function closeOpenCheckout(sessionId: string | null, stripe: () => Stripe = getStripe): Promise<CheckoutClosed> {
  if (!sessionId) return "closed";
  try {
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    if (session.status === "complete") return "complete";
    if (session.status === "open") await stripe().checkout.sessions.expire(sessionId);
    return "closed";
  } catch (err) {
    console.error(`[checkout] Could not close Checkout ${sessionId}:`, err);
    return "failed";
  }
}
