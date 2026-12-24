import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";

import { announceBooking, hasRoomForHomeVisit, holdHomeVisitSlot, homeVisitSummary } from "@/lib/appointments/book-slot";
import {
  deleteEvent,
  extractPhoneFromEvent,
  getEvent,
  listLapsedHoldIds,
  patchHeldEvent,
  plainDescription,
  type GCalEvent,
} from "@/lib/appointments/calendar";
import {
  HOME_VISIT_AWAITING_PREFIX,
  HOME_VISIT_ORDER_PROP,
  HOME_VISIT_VENUE,
  homeVisitFeeLine,
  homeVisitPayState,
  type HomeAddress,
} from "@/lib/appointments/home-visit";
import { whenLabel } from "@/lib/appointments/messages";
import type { AppointmentSettings } from "@/lib/appointments/settings";
import { getAppointmentSettings } from "@/lib/appointments/settings-store";
import { partySizeOf } from "@/lib/appointments/slots";
import { fillEmptyMobile, findOrCreateCustomerId, newCustomerFields } from "@/lib/crm/customisation-customer";
import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { computeOrderTotal, computeTax, resolveTaxRuleForRegion } from "@/lib/ecommerce/tax";
import { recordBoxConsent } from "@/lib/marketing-consent/consent";
import { SERVICE_LABELS, SERVICE_SKUS, type ServicePrice } from "@/lib/pricing/service-prices";
import { getStripe } from "@/lib/stripe/client";
import { checkoutPaymentFailed, closeOpenCheckout, retrieveCheckout } from "@/lib/stripe/close-checkout";
import type { PaymentUi } from "@/lib/stripe/payment-ui";
import { sendTelegram } from "@/lib/telegram/notify";

export const HOME_VISIT_PURPOSE = "home_visit";

export const HOME_VISIT_CHECKOUT_MS = 31 * 60_000;

export const HOME_VISIT_PAY_MS = 15 * 60_000;

export const HOME_VISIT_HOLD_GRACE_MS = 2 * 60_000;

export const HOME_VISIT_SWEEP_AFTER_MS = 60 * 60_000;
const HOME_VISIT_SWEEP_AHEAD_MS = 400 * 24 * 60 * 60_000;

export const HOME_VISIT_HOLD_EVENT = "home_visit_hold";

export const HOME_VISIT_BOOKED_EVENT = "home_visit_booked";

export const HOME_VISIT_CONFIRMED_PATH = "/appointments/home-visit/confirmed";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const cents = (amount: number) => Math.round(amount * 100);

const money = (amount: number, currency: string) => `${currency.toUpperCase()} ${amount.toFixed(2)}`;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function homeVisitOrderAddress(recipient: string) {
  return {
    recipient,
    line1: "Home visit",
    line2: null,
    city: "Singapore",
    state: null,
    postal_code: "",
    country: "SG",
  };
}

export type HomeVisitCheckoutInput = {
  origin: string;
  locale: Locale;
  startIso: string;
  endIso: string;
  partySize: number;
  guestName: string;
  phone: string;
  email: string;
  homeAddress: HomeAddress;
  price: ServicePrice;
  settings: AppointmentSettings;
  notes?: string[];
  paymentUi: PaymentUi;
  marketingEmail: boolean;
};

export type HomeVisitCheckoutOutcome =
  | { ok: true; url: string | null; clientSecret: string | null; orderId: string; eventId: string; payBy: string }
  | { ok: false; status: number; error: string; code?: string };

export async function openHomeVisitCheckout(
  admin: SupabaseClient,
  input: HomeVisitCheckoutInput,
  now: Date = new Date(),
): Promise<HomeVisitCheckoutOutcome> {
  const fee = round2(input.price.msrp);
  const currency = input.price.currency || "SGD";
  const email = input.email.toLowerCase().trim();
  const when = whenLabel(input.startIso);

  const taxInput = { subtotal: fee, shippingAmount: 0, discountAmount: 0 };
  const tax = computeTax(taxInput, await resolveTaxRuleForRegion("SG"));
  const total = computeOrderTotal(taxInput, tax);
  const taxAmount = tax.mode === "exclusive" ? round2(tax.taxAmount) : 0;

  const { data: order, error: orderError } = await admin
    .from("orders")
    .insert({
      order_number: "",
      customer_id: null,
      email,
      phone: input.phone,
      status: "pending",
      currency,
      subtotal: fee,
      shipping_amount: 0,
      tax_amount: taxAmount,
      discount_amount: 0,
      total,
      shipping_address: homeVisitOrderAddress(input.guestName),
      internal_notes: `Home visit fee for the visit on ${when}. Paid online to confirm the booking.`,
      payment_method: "stripe",
      locale: input.locale,
    })
    .select("id, order_number")
    .single();
  if (orderError || !order) {
    return { ok: false, status: 500, error: orderError?.message ?? "Failed to create the order" };
  }
  const orderId = order.id as string;
  const orderNumber = String(order.order_number);

  let eventId: string | null = null;
  let sessionId: string | null = null;
  const undo = async (error: string, status = 500, code?: string): Promise<HomeVisitCheckoutOutcome> => {
    if (sessionId) await getStripe().checkout.sessions.expire(sessionId).catch(() => undefined);
    if (eventId) {
      await deleteEvent(eventId).catch((e) =>
        console.error(`[home-visit] the hold ${eventId} could not be removed:`, message(e)),
      );
    }
    await admin.from("orders").delete().eq("id", orderId).is("paid_at", null);
    return { ok: false, status, error, ...(code ? { code } : {}) };
  };

  const { error: itemsError } = await admin.from("order_items").insert({
    order_id: orderId,
    variant_id: null,
    kind: "service",
    service_key: "home_visit",
    sku: SERVICE_SKUS.home_visit,
    product_title: SERVICE_LABELS.home_visit,
    variant_title: `Visit on ${when}`,
    image_url: null,
    quantity: 1,
    unit_price: fee,
    total_price: fee,
    discount_amount: 0,
    unit_cost: input.price.costPrice,
    total_cost: input.price.costPrice,
  });
  if (itemsError) return undo(itemsError.message);

  const onPage = input.paymentUi === "elements";
  const payBy = new Date(now.getTime() + (onPage ? HOME_VISIT_PAY_MS : HOME_VISIT_CHECKOUT_MS)).toISOString();
  const holdUntil = new Date(Date.parse(payBy) + HOME_VISIT_HOLD_GRACE_MS).toISOString();
  try {
    eventId = await holdHomeVisitSlot({
      startIso: input.startIso,
      endIso: input.endIso,
      homeAddress: input.homeAddress,
      guestName: input.guestName,
      phone: input.phone,
      email,
      settings: input.settings,
      notes: input.notes,
      partySize: input.partySize,
      fee,
      order: { id: orderId, number: orderNumber },
      payBy: holdUntil,
    });
    const stillFits = await hasRoomForHomeVisit(input.startIso, input.partySize, input.settings, {
      excludeEventId: eventId,
    });
    if (!stillFits) return undo("Slot no longer available", 409);
  } catch (e) {
    return undo(message(e), 502);
  }

  const metadata = {
    order_id: orderId,
    order_number: orderNumber,
    purpose: HOME_VISIT_PURPOSE,
    calendar_event_id: eventId,
    ...(input.marketingEmail ? { marketing_email: "1" } : {}),
  };
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
    {
      quantity: 1,
      price_data: {
        currency: currency.toLowerCase(),
        unit_amount: cents(fee),
        product_data: { name: SERVICE_LABELS.home_visit, description: `Visit on ${when}` },
      },
    },
  ];
  if (taxAmount > 0) {
    lineItems.push({
      quantity: 1,
      price_data: { currency: currency.toLowerCase(), unit_amount: cents(taxAmount), product_data: { name: "Tax" } },
    });
  }
  let url: string | null = null;
  let clientSecret: string | null = null;
  const confirmedUrl = `${input.origin}${withLocale(HOME_VISIT_CONFIRMED_PATH, input.locale)}?session_id={CHECKOUT_SESSION_ID}`;
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      line_items: lineItems,
      metadata,
      payment_intent_data: { metadata },
      ...(onPage
        ? { ui_mode: "elements" as const, return_url: confirmedUrl }
        : {
            success_url: confirmedUrl,
            cancel_url: `${input.origin}/api/appointments/home-visit/release?order=${orderId}&lang=${input.locale}`,
          }),
      expires_at: Math.floor((now.getTime() + HOME_VISIT_CHECKOUT_MS) / 1000),
    });
    sessionId = session.id;
    if (onPage) {
      if (!session.client_secret) throw new Error("Checkout session missing client secret");
      clientSecret = session.client_secret;
    } else {
      if (!session.url) throw new Error("Checkout session missing url");
      url = session.url;
    }
  } catch (e) {
    return undo(message(e), 502);
  }

  const { data: claimed, error: claimError } = await admin
    .from("orders")
    .update({ stripe_session_id: sessionId })
    .eq("id", orderId)
    .is("paid_at", null)
    .select("id");
  if (claimError || !claimed?.length) return undo(claimError?.message ?? "Failed to open the payment");

  try {
    await addOrderTimelineEvent(
      orderId,
      HOME_VISIT_HOLD_EVENT,
      `Home visit fee for the visit on ${when}. Awaiting payment. The time is held until ${whenLabel(holdUntil)}.`,
      {
        source: HOME_VISIT_PURPOSE,
        calendar_event_id: eventId,
        starts_at: input.startIso,
        ends_at: input.endIso,
        party_size: input.partySize,
        hold_until: holdUntil,
      },
    );
  } catch (e) {
    return undo(message(e));
  }

  return { ok: true, url, clientSecret, orderId, eventId, payBy };
}

export async function linkHomeVisitCustomer(
  admin: SupabaseClient,
  orderId: string,
  marketingEmail: boolean,
): Promise<string | null> {
  const { data: order, error: readError } = await admin
    .from("orders")
    .select("id, customer_id, email, phone, shipping_address")
    .eq("id", orderId)
    .maybeSingle();
  if (readError || !order) {
    console.error(`[home-visit] the customer of order ${orderId} was not recorded:`, readError?.message ?? "no order");
    return null;
  }
  if (order.customer_id) return order.customer_id as string;
  const email = (order.email as string | null)?.toLowerCase().trim();
  if (!email) return null;
  const phone = order.phone as string | null;
  try {
    const recipient = (order.shipping_address as { recipient?: unknown } | null)?.recipient;
    const customerId = await findOrCreateCustomerId(
      email,
      newCustomerFields({ name: typeof recipient === "string" ? recipient : null, phone }),
    );
    const { error } = await admin.from("orders").update({ customer_id: customerId }).eq("id", orderId).is("customer_id", null);
    if (error) throw new Error(error.message);
    await fillEmptyMobile(admin, customerId, phone);
    if (marketingEmail) await recordBoxConsent(admin, customerId, true, "appointment");
    return customerId;
  } catch (e) {
    console.error(`[home-visit] the customer of order ${orderId} was not recorded:`, message(e));
    return null;
  }
}

export type HomeVisitHold = {
  eventId: string;
  startsAt: string | null;
  endsAt: string | null;
  partySize: number;
};

export async function homeVisitHoldOfOrder(admin: SupabaseClient, orderId: string): Promise<HomeVisitHold | null> {
  const { data, error } = await admin
    .from("order_timeline")
    .select("metadata")
    .eq("order_id", orderId)
    .eq("event_type", HOME_VISIT_HOLD_EVENT)
    .limit(1);
  if (error) throw new Error(error.message);
  const meta = (data?.[0]?.metadata ?? null) as Record<string, unknown> | null;
  const eventId = typeof meta?.calendar_event_id === "string" ? meta.calendar_event_id : null;
  if (!eventId) return null;
  const party = Number(meta?.party_size);
  return {
    eventId,
    startsAt: typeof meta?.starts_at === "string" ? meta.starts_at : null,
    endsAt: typeof meta?.ends_at === "string" ? meta.ends_at : null,
    partySize: Number.isInteger(party) && party >= 1 ? party : 1,
  };
}

function statedName(ev: GCalEvent): string | null {
  const line = /^name:\s*(.+)$/im.exec(plainDescription(ev.description) ?? "");
  const stated = line?.[1]?.trim();
  if (stated) return stated;
  const summary = (ev.summary ?? "").replace(HOME_VISIT_AWAITING_PREFIX, "").split(/\s[-–—]\s/)[0]?.trim();
  return summary || null;
}

async function flagOrder(
  admin: SupabaseClient,
  orderId: string,
  eventType: string,
  detail: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  const { data: told, error: toldError } = await admin
    .from("order_timeline")
    .select("id")
    .eq("order_id", orderId)
    .eq("event_type", eventType)
    .limit(1);
  if (toldError) throw new Error(toldError.message);
  if (told?.length) return;
  const { error } = await admin.from("orders").update({ needs_attention: true }).eq("id", orderId);
  if (error) throw new Error(`Could not flag order ${orderId}: ${error.message}`);
  await addOrderTimelineEvent(orderId, eventType, detail, metadata);
  await sendTelegram(detail).catch(() => "failed");
}

export type FinalizeHomeVisit = "booked" | "booked_over_limit" | "already_done" | "hold_gone";

type PaidOrder = {
  id: string;
  order_number: string | number;
  email: string;
  phone: string | null;
  subtotal: number | string;
  currency: string | null;
};

export async function finalizeHomeVisitBooking(
  admin: SupabaseClient,
  orderId: string,
  eventId: string,
  now: Date = new Date(),
): Promise<FinalizeHomeVisit> {
  const { data, error } = await admin
    .from("orders")
    .select("id, order_number, email, phone, subtotal, currency")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const order = data as PaidOrder | null;
  if (!order) throw new Error(`Order ${orderId} was not found`);
  const orderNumber = String(order.order_number);
  const fee = Number(order.subtotal);
  const paid = money(fee, order.currency ?? "SGD");

  const ev = await getEvent(eventId);
  const priv = ev?.extendedProperties?.private ?? {};
  if (!ev || priv[HOME_VISIT_ORDER_PROP] !== orderId || !ev.start?.dateTime) {
    await flagOrder(
      admin,
      orderId,
      "home_visit_hold_gone",
      `⚠️ Order #${orderNumber}: the home visit fee of ${paid} was paid, but the held time was already released, so there is no booking. Contact ${order.email}${order.phone ? ` (${order.phone})` : ""} to set a time.`,
      { calendar_event_id: eventId },
    );
    return "hold_gone";
  }

  const state = homeVisitPayState(priv, now.getTime());
  if (state === "none") return "already_done";

  const settings = await getAppointmentSettings();
  const startIso = new Date(Date.parse(ev.start.dateTime)).toISOString();
  const guestName = statedName(ev) ?? order.email;
  const phone = extractPhoneFromEvent(ev) ?? order.phone ?? "";
  const summary = homeVisitSummary(guestName, settings);
  const announce = () =>
    announceBooking({
      eventId,
      startIso,
      guestName,
      phone,
      email: order.email,
      appointmentType: "customisation",
      settings,
      summary,
      visit: "home",
      venue: HOME_VISIT_VENUE,
    });

  const { data: booked, error: bookedError } = await admin
    .from("order_timeline")
    .select("id")
    .eq("order_id", orderId)
    .eq("event_type", HOME_VISIT_BOOKED_EVENT)
    .limit(1);
  if (bookedError) throw new Error(bookedError.message);
  if (state === "paid" && booked?.length) return "already_done";

  const overLimit = !(await hasRoomForHomeVisit(startIso, partySizeOf(priv), settings, { excludeEventId: eventId }));

  if (state !== "paid") {
    const awaiting = homeVisitFeeLine({ fee, state: "awaiting", orderNumber });
    const paidLine = homeVisitFeeLine({ fee, state: "paid", orderNumber });
    const before = ev.description ?? "";
    const description = before.includes(awaiting) ? before.replace(awaiting, paidLine) : `${before}\n${paidLine}`;
    await patchHeldEvent(eventId, {
      summary,
      description,
      privateProps: priv,
      attendee: { email: order.email, displayName: guestName },
    });
  }

  await announce();
  if (overLimit) {
    await flagOrder(
      admin,
      orderId,
      "home_visit_over_limit",
      `⚠️ Order #${orderNumber}: ${guestName}'s home visit on ${whenLabel(startIso)} is paid and booked, but the calendar has no room for it: another visit, a time someone else is paying for, or blocked time is in the way. Check the calendar, and call ${phone || order.email} if a visit has to move.`,
      { calendar_event_id: eventId },
    );
  }
  await addOrderTimelineEvent(orderId, HOME_VISIT_BOOKED_EVENT, `Home visit confirmed for ${whenLabel(startIso)}.`, {
    source: HOME_VISIT_PURPOSE,
    calendar_event_id: eventId,
    starts_at: startIso,
  });
  return overLimit ? "booked_over_limit" : "booked";
}

export type ReleaseOutcome = "released" | "not_a_hold" | "gone";

export async function releaseHomeVisitHold(eventId: string, now: Date = new Date()): Promise<ReleaseOutcome> {
  const ev = await getEvent(eventId);
  if (!ev) return "gone";
  const state = homeVisitPayState(ev.extendedProperties?.private, now.getTime());
  if (state !== "awaiting" && state !== "lapsed") return "not_a_hold";
  await deleteEvent(eventId);
  return "released";
}

export type UnpaidRelease = "released" | "paid" | "nothing";

export async function releaseUnpaidHomeVisit(admin: SupabaseClient, orderId: string): Promise<UnpaidRelease> {
  const hold = await homeVisitHoldOfOrder(admin, orderId);
  if (!hold) return "nothing";

  const { data: order, error } = await admin
    .from("orders")
    .select("id, status, paid_at, stripe_session_id")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) return "nothing";
  if (order.paid_at) return "paid";
  if (order.status !== "pending") return "nothing";

  const closed = await closeOpenCheckout(order.stripe_session_id as string | null);
  if (closed === "complete") return "paid";
  if (closed === "failed") throw new Error("The payment page could not be closed");

  const { data: cancelled, error: cancelError } = await admin
    .from("orders")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("status", "pending")
    .is("paid_at", null)
    .select("id")
    .maybeSingle();
  if (cancelError) throw new Error(cancelError.message);
  if (!cancelled) return "nothing";

  await releaseHomeVisitHold(hold.eventId);
  await addOrderTimelineEvent(
    orderId,
    "checkout_released",
    "Not paid: the customer left the payment step or ran out of time. The held time was released and the order cancelled.",
    { calendar_event_id: hold.eventId },
  ).catch((e) => console.error(`[home-visit] release timeline for ${orderId}:`, message(e)));
  return "released";
}

export async function sweepLapsedHomeVisitHolds(now: Date = new Date()): Promise<number> {
  const until = new Date(now.getTime() + HOME_VISIT_SWEEP_AHEAD_MS);
  const ids = await listLapsedHoldIds(now.toISOString(), until.toISOString(), now.getTime() - HOME_VISIT_SWEEP_AFTER_MS);
  let removed = 0;
  for (const id of ids) {
    try {
      await deleteEvent(id);
      removed++;
    } catch (e) {
      console.error(`[home-visit] the lapsed hold ${id} could not be removed:`, message(e));
    }
  }
  return removed;
}

export type CancelledBy = "customer" | "staff";

export async function notePaidHomeVisitCancelled(
  admin: SupabaseClient,
  eventId: string,
  by: CancelledBy,
  startsAt: string,
): Promise<boolean> {
  const { data: rows, error } = await admin
    .from("order_timeline")
    .select("order_id")
    .eq("event_type", HOME_VISIT_BOOKED_EVENT)
    .eq("metadata->>calendar_event_id", eventId)
    .limit(1);
  if (error) throw new Error(error.message);
  const orderId = rows?.[0]?.order_id as string | undefined;
  if (!orderId) return false;

  const { data: order, error: orderError } = await admin
    .from("orders")
    .select("id, order_number, email, phone, status, paid_at, total, currency, amount_refunded")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw new Error(orderError.message);
  if (!order?.paid_at || order.status === "refunded" || order.status === "cancelled") return false;
  if (Number(order.amount_refunded ?? 0) >= Number(order.total)) return false;

  const { data: noted, error: notedError } = await admin
    .from("order_timeline")
    .select("id")
    .eq("order_id", orderId)
    .eq("event_type", "home_visit_cancelled")
    .limit(1);
  if (notedError) throw new Error(notedError.message);
  if (noted?.length) return true;
  await addOrderTimelineEvent(
    orderId,
    "home_visit_cancelled",
    `The home visit on ${whenLabel(startsAt)} was cancelled by ${
      by === "staff" ? "Staff" : "the customer"
    }. The Home visit fee of ${money(Number(order.total), (order.currency as string | null) ?? "SGD")} is not refunded.`,
    { calendar_event_id: eventId, cancelled_by: by },
  );
  return true;
}

export type PaidHomeVisitView =
  | { kind: "not_found" }
  | { kind: "confirming" }
  | { kind: "unpaid" }
  | { kind: "contact"; orderNumber: string }
  | {
      kind: "booked";
      eventId: string;
      startsAt: string;
      endsAt: string;
      address: string;
      partySize: number;
      fee: number;
      email: string;
      orderNumber: string;
    };

const CHECKOUT_SESSION_ID = /^cs_[A-Za-z0-9_]{10,250}$/;

async function paymentFailedOnReturn(sessionId: string): Promise<boolean> {
  try {
    const session = await retrieveCheckout(getStripe(), sessionId);
    return !!session && checkoutPaymentFailed(session);
  } catch (e) {
    console.error(`[home-visit] the payment of ${sessionId} could not be read:`, message(e));
    return false;
  }
}

export async function loadPaidHomeVisit(
  admin: SupabaseClient,
  sessionId: string | undefined,
): Promise<PaidHomeVisitView> {
  if (!sessionId || !CHECKOUT_SESSION_ID.test(sessionId)) return { kind: "not_found" };
  const { data: order, error } = await admin
    .from("orders")
    .select("id, order_number, email, status, paid_at, total")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) return { kind: "not_found" };
  const orderId = order.id as string;
  const hold = await homeVisitHoldOfOrder(admin, orderId);
  if (!hold) return { kind: "not_found" };
  if (!order.paid_at) {
    if (order.status !== "pending") return { kind: "unpaid" };
    if (!(await paymentFailedOnReturn(sessionId))) return { kind: "confirming" };
    return (await releaseUnpaidHomeVisit(admin, orderId)) === "paid" ? { kind: "confirming" } : { kind: "unpaid" };
  }

  const orderNumber = String(order.order_number);
  const ev = await getEvent(hold.eventId);
  const priv = ev?.extendedProperties?.private ?? {};
  const mine = !!ev && priv[HOME_VISIT_ORDER_PROP] === orderId && !!ev.start?.dateTime && !!ev.end?.dateTime;
  if (mine && homeVisitPayState(priv, Date.now()) === "paid") {
    return {
      kind: "booked",
      eventId: hold.eventId,
      startsAt: ev.start!.dateTime!,
      endsAt: ev.end!.dateTime!,
      address: ev.location?.trim() ?? "",
      partySize: partySizeOf(priv),
      fee: Number(order.total),
      email: order.email as string,
      orderNumber,
    };
  }
  if (mine) return { kind: "confirming" };

  const { data: booked, error: bookedError } = await admin
    .from("order_timeline")
    .select("id")
    .eq("order_id", orderId)
    .eq("event_type", HOME_VISIT_BOOKED_EVENT)
    .limit(1);
  if (bookedError) throw new Error(bookedError.message);
  return booked?.length ? { kind: "not_found" } : { kind: "contact", orderNumber };
}
