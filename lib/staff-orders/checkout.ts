import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";

import { withPointsLabel } from "@/lib/points/spend";
import { getStripe } from "@/lib/stripe/client";
import { pointsAreHeld } from "@/lib/staff-orders/points";
import { checkoutState, retrieveCheckout } from "@/lib/stripe/close-checkout";
import { SHOP_CHECKOUT_LIFETIME_MS } from "@/lib/stripe/checkout-lifetime";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { isStaffBuildSnapshot } from "@/lib/staff-orders/build-snapshot";
import { savedBuildsShortage } from "@/lib/staff-orders/builds";
import { checkGoodsStock } from "@/lib/staff-orders/quote";
import { loadPayLinkByToken, payLinkUrl, type LoadedPayLink } from "@/lib/staff-orders/link";
import {
  STAFF_ORDER_PURPOSE,
  isFreeTotal,
  mergeQuantities,
  payLinkState,
  round2,
  type PayLinkState,
} from "@/lib/staff-orders/shared";

export type OpenCheckoutOutcome =
  | { ok: true; url: string }
  | { ok: false; status: number; error: string; state?: PayLinkState | "confirming" };

const cents = (amount: number) => Math.round(amount * 100);

export function checkoutAmounts(loaded: Pick<LoadedPayLink, "order" | "items">): {
  lineItems: Stripe.Checkout.SessionCreateParams.LineItem[];
  shipping: number;
  discount: number;
  tax: number;
} {
  const { order, items } = loaded;
  const currency = (order.currency || "SGD").toLowerCase();
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = items.map((i) => ({
    quantity: i.quantity,
    price_data: {
      currency,
      unit_amount: cents(i.unit_price),
      product_data: {
        name: i.product_title,
        ...(i.variant_title ? { description: i.variant_title } : {}),
      },
    },
  }));
  const shipping = round2(order.shipping_amount);
  const discount = round2(order.discount_amount);
  const tax = round2(order.total - (order.subtotal - discount + shipping));
  if (tax > 0) {
    lineItems.push({ quantity: 1, price_data: { currency, unit_amount: cents(tax), product_data: { name: "Tax" } } });
  }
  return { lineItems, shipping, discount, tax };
}

export async function openStaffOrderCheckout(
  admin: SupabaseClient,
  token: string,
  opts: { origin: string; now?: Date },
): Promise<OpenCheckoutOutcome> {
  const now = opts.now ?? new Date();
  const loaded = await loadPayLinkByToken(admin, token);
  if (!loaded) return { ok: false, status: 404, error: "This payment link doesn't exist." };
  const { order, items, link } = loaded;

  const state = payLinkState(order, link, now);
  if (state !== "payable") return { ok: false, status: 409, error: stateMessage(state), state };
  if (isFreeTotal(Number(order.total))) {
    return { ok: false, status: 409, error: "There's nothing to pay on this order. Please contact us and we'll confirm it." };
  }

  if (order.points_spent > 0 && !(await pointsAreHeld(admin, order.id))) {
    return { ok: false, status: 409, error: "The points on this order need checking. Please contact us before you pay." };
  }

  const stripe = getStripe();
  const previous = order.stripe_session_id;
  if (previous) {
    const session = await retrieveCheckout(stripe, previous);
    const was = session ? checkoutState(session) : "closed";
    if (was === "open" && session?.url) {
      if (session.amount_total === cents(order.total)) return { ok: true, url: session.url };
      await stripe.checkout.sessions.expire(previous);
    }
    if (was === "taking_money") {
      return { ok: false, status: 409, error: "We're confirming your payment.", state: "confirming" };
    }
  }

  const goods = mergeQuantities(
    items
      .filter((i) => i.variant_id && i.kind !== "service" && !isStaffBuildSnapshot(i.customization_snapshot))
      .map((i) => ({ variantId: i.variant_id!, quantity: i.quantity, title: i.product_title, variantTitle: i.variant_title })),
    "variantId",
  );
  const shortage = (await checkGoodsStock(admin, goods)) ?? (await savedBuildsShortage(admin, items));
  if (shortage) {
    return {
      ok: false,
      status: 409,
      error: `${shortage} Please contact us and we'll sort out your order before you pay.`,
    };
  }

  const locale = isSupportedLocale(order.locale) ? order.locale : DEFAULT_LOCALE;
  const pageUrl = payLinkUrl(opts.origin, link.token, locale);
  const { lineItems, shipping, discount } = checkoutAmounts(loaded);
  const currency = (order.currency || "SGD").toLowerCase();
  const metadata = { order_id: order.id, order_number: order.order_number, purpose: STAFF_ORDER_PURPOSE };

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    customer_email: order.email,
    line_items: lineItems,
    metadata,
    payment_intent_data: { metadata },
    success_url: `${pageUrl}?paid=1`,
    cancel_url: pageUrl,
    expires_at: Math.floor((now.getTime() + SHOP_CHECKOUT_LIFETIME_MS) / 1000),
  };
  if (shipping > 0) {
    params.shipping_options = [
      {
        shipping_rate_data: {
          type: "fixed_amount",
          fixed_amount: { amount: cents(shipping), currency },
          display_name: order.shipping_courier ? `Shipping — ${order.shipping_courier}` : "Shipping",
        },
      },
    ];
  }
  if (discount > 0) {
    const coupon = await stripe.coupons.create({
      amount_off: cents(discount),
      currency,
      duration: "once",
      name: discountName(order),
    });
    params.discounts = [{ coupon: coupon.id }];
  }

  const session = await stripe.checkout.sessions.create(params);
  if (!session.url) throw new Error("Checkout session missing url");

  let claim = admin
    .from("orders")
    .update({ stripe_session_id: session.id })
    .eq("id", order.id)
    .is("paid_at", null)
    .in("status", ["pending", "payment_failed"])
    .eq("total", order.total);
  claim = previous ? claim.eq("stripe_session_id", previous) : claim.is("stripe_session_id", null);
  const { data: claimed, error: claimError } = await claim.select("id");
  if (claimError) throw new Error(claimError.message);

  if (!claimed?.length) {
    await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
    const { data: current } = await admin.from("orders").select("stripe_session_id").eq("id", order.id).maybeSingle();
    const winner = current?.stripe_session_id as string | undefined;
    if (winner) {
      const theirs = await stripe.checkout.sessions.retrieve(winner);
      if (theirs.status === "open" && theirs.url) return { ok: true, url: theirs.url };
    }
    return { ok: false, status: 409, error: "Something changed while we opened the payment. Please try again." };
  }

  return { ok: true, url: session.url };
}

function discountName(order: Pick<LoadedPayLink["order"], "coupon_code" | "points_spent">): string {
  if (order.points_spent > 0) return `Discount (${withPointsLabel(order.coupon_code)})`;
  return order.coupon_code ? `Discount (${order.coupon_code})` : "Discount";
}

function stateMessage(state: PayLinkState): string {
  switch (state) {
    case "paid":
      return "This order is already paid.";
    case "expired":
      return "This payment link has expired. Ask us for a new one.";
    case "closed":
      return "This order is no longer awaiting payment.";
    default:
      return "";
  }
}
