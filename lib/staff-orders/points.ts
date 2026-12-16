import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";

import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { computeTax, resolveTaxRuleForRegion, type TaxRule } from "@/lib/ecommerce/tax";
import { isPartnerCustomer, readPointsBalance, readPointsSettings } from "@/lib/points/server";
import { inPersonPointsLive, type PointsSettings } from "@/lib/points/settings";
import { mayUseAccountValue, pointsAllowance, releasePoints, validatePointsRequest } from "@/lib/points/spend";
import { pointsToDollars } from "@/lib/points/value";
import { isResultOrderBuildSnapshot } from "@/lib/results/order-build-snapshot";
import { getStripe } from "@/lib/stripe/client";
import { loadPayLinkByToken, type LoadedPayLink, type PayLinkItem, type PayLinkOrder } from "@/lib/staff-orders/link";
import { payLinkState, round2 } from "@/lib/staff-orders/shared";

export type PayPointsView =
  | { kind: "none" }
  | { kind: "signIn"; email: string }
  | { kind: "otherAccount" }
  | { kind: "offer"; available: number; points: number }
  | { kind: "applied"; points: number; canRemove: boolean }
  | { kind: "removed" };

export type PayPointsFacts = {
  live: boolean;
  inPerson: boolean;
  payable: boolean;
  pointsSpent: number;
  removed: boolean;
  ownerId: string | null;
  ownerEmail: string;
  sessionCustomerId: string | null;
  ownerIsPartner: boolean;
  ownerUnclaimedMigrated: boolean;
  ownerAvailable: number;
  allowance: number | null;
};

export function payPointsView(f: PayPointsFacts): PayPointsView {
  if (!f.inPerson || !f.payable || !f.ownerId) return { kind: "none" };
  const isOwner = f.sessionCustomerId === f.ownerId;
  if (f.pointsSpent > 0) return { kind: "applied", points: f.pointsSpent, canRemove: isOwner };
  if (f.removed) return isOwner ? { kind: "removed" } : { kind: "none" };
  if (!f.live || f.ownerIsPartner) return { kind: "none" };
  if (f.allowance === null && !f.ownerUnclaimedMigrated) return { kind: "none" };
  if (!f.sessionCustomerId) return { kind: "signIn", email: f.ownerEmail };
  if (!isOwner) return { kind: "otherAccount" };
  if (f.allowance === null) return { kind: "none" };
  return { kind: "offer", available: f.ownerAvailable, points: f.allowance };
}

export function isInPersonOrder(items: readonly Pick<PayLinkItem, "customization_snapshot">[]): boolean {
  return items.some((i) => isResultOrderBuildSnapshot(i.customization_snapshot));
}

type Priced = Pick<PayLinkOrder, "subtotal" | "shipping_amount" | "discount_amount" | "tax_amount" | "total">;

export function productsAfterCoupon(order: Priced & { points_discount?: number }, items: readonly Pick<PayLinkItem, "kind" | "total_price">[]): number {
  const services = items.filter((i) => i.kind === "service").reduce((t, i) => t + i.total_price, 0);
  return round2(order.subtotal - services - (order.discount_amount - (order.points_discount ?? 0)));
}

export function taxIsAddedOnTop(order: Priced): boolean {
  return order.tax_amount > 0 && round2(order.subtotal - order.discount_amount + order.shipping_amount + order.tax_amount) === round2(order.total);
}

export function repriceForPoints(order: Priced, pointsDiscountChange: number, rule: TaxRule | null): { discount: number; tax: number; total: number } {
  const discount = round2(order.discount_amount + pointsDiscountChange);
  if (order.tax_amount <= 0) {
    return { discount, tax: 0, total: round2(order.total - pointsDiscountChange) };
  }
  const taxOf = (d: number) =>
    computeTax({ subtotal: order.subtotal, shippingAmount: order.shipping_amount, discountAmount: d }, rule).taxAmount;
  const tax = Math.max(0, round2(order.tax_amount + taxOf(discount) - taxOf(order.discount_amount)));
  const total = round2(order.total - pointsDiscountChange - (taxIsAddedOnTop(order) ? order.tax_amount - tax : 0));
  return { discount, tax, total };
}

export type PointsOutcome = { ok: true; total: number } | { ok: false; status: number; code: string; error: string };

const refuse = (status: number, code: string, error: string): PointsOutcome => ({ ok: false, status, code, error });

const SQL_REFUSALS: Record<string, { status: number; error: string }> = {
  customer: { status: 400, error: "Sign in with the email this order was made for." },
  owner: { status: 403, error: "These points belong to a different email. You can pay without them." },
  disabled: { status: 409, error: "Points can't be used right now." },
  not_yet: { status: 409, error: "Points can't be used on this order yet." },
  partner: { status: 409, error: "Partners can't use points." },
  step: { status: 400, error: "Points are used in steps of 100 (S$1)." },
  minimum: { status: 400, error: "That many points can't be used on this order." },
  cap: { status: 400, error: "That many points can't be used on this order." },
  order: { status: 409, error: "Points can't be used on this order." },
  paid: { status: 409, error: "This order is already paid." },
  closed: { status: 409, error: "This order is no longer awaiting payment." },
  expired: { status: 409, error: "This payment link has expired." },
  changed: { status: 409, error: "This order changed while we updated it. Please try again." },
  used: { status: 409, error: "Points were taken off this order, so they can't be added again." },
  reprice: { status: 409, error: "This order changed while we updated it. Please try again." },
  insufficient: { status: 409, error: "Your points balance has changed. Please try again." },
  none: { status: 409, error: "This order has no points to take off." },
};

function fromSql(outcome: string): PointsOutcome {
  const r = SQL_REFUSALS[outcome] ?? { status: 500, error: "We couldn't update your points. Please try again." };
  return refuse(r.status, outcome in SQL_REFUSALS ? outcome : "error", r.error);
}

async function closeOpenCheckout(stripe: () => Stripe, sessionId: string | null): Promise<PointsOutcome | null> {
  if (!sessionId) return null;
  try {
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    if (session.status === "complete") return refuse(409, "confirming", "We're confirming your payment.");
    if (session.status === "open") await stripe().checkout.sessions.expire(sessionId);
    return null;
  } catch (err) {
    console.error(`[pay/points] Could not close Checkout ${sessionId}:`, err);
    return refuse(502, "checkout", "We couldn't update the payment page. Please try again.");
  }
}

type Gate = { loaded: LoadedPayLink; settings: PointsSettings };

async function gate(
  admin: SupabaseClient,
  token: string,
  sessionCustomerId: string | null,
  now: Date,
): Promise<Gate | PointsOutcome> {
  const loaded = await loadPayLinkByToken(admin, token);
  if (!loaded) return refuse(404, "not_found", "This payment link doesn't exist.");
  const state = payLinkState(loaded.order, loaded.link, now);
  if (state !== "payable") return fromSql(state === "paid" ? "paid" : state === "expired" ? "expired" : "closed");
  if (!isInPersonOrder(loaded.items)) return fromSql("order");
  if (!sessionCustomerId) return refuse(401, "sign_in", "Sign in to use your points.");
  if (!mayUseAccountValue(loaded.order.customer_id, { sessionCustomerId, emailCustomerId: loaded.order.customer_id })) {
    return fromSql("owner");
  }
  return { loaded, settings: await readPointsSettings(admin) };
}

export type PointsDeps = { stripe?: () => Stripe; taxRule?: (country: string) => Promise<TaxRule | null> };

const countryOf = (order: PayLinkOrder) => String((order.shipping_address as { country?: unknown } | null)?.country ?? "SG");

export async function applyPayLinkPoints(
  admin: SupabaseClient,
  token: string,
  p: { sessionCustomerId: string | null; points: unknown; now?: Date },
  deps: PointsDeps = {},
): Promise<PointsOutcome> {
  const now = p.now ?? new Date();
  const g = await gate(admin, token, p.sessionCustomerId, now);
  if ("ok" in g) return g;
  const { loaded, settings } = g;
  const order = loaded.order;
  if (!inPersonPointsLive(settings, now)) return fromSql(settings.enabled ? "not_yet" : "disabled");
  const customerId = order.customer_id as string;
  if (await isPartnerCustomer(admin, customerId)) return fromSql("partner");
  if (order.points_spent > 0) return fromSql("changed");

  const balance = await readPointsBalance(admin, customerId);
  const check = validatePointsRequest(p.points, {
    available: balance.available,
    productsAfterCoupon: productsAfterCoupon(order, loaded.items),
    minRedeem: settings.minRedeem,
    maxShare: settings.maxShare,
  });
  if (!check.ok) return refuse(400, "invalid", check.error);

  const closed = await closeOpenCheckout(deps.stripe ?? getStripe, order.stripe_session_id);
  if (closed) return closed;

  const rule = await (deps.taxRule ?? resolveTaxRuleForRegion)(countryOf(order));
  const priced = repriceForPoints(order, check.discount, rule);
  const { data, error } = await admin.rpc("apply_order_points", {
    p_order_id: order.id,
    p_customer_id: customerId,
    p_points: check.points,
    p_expect_total: order.total,
    p_expect_session: order.stripe_session_id,
    p_tax_amount: priced.tax,
    p_total: priced.total,
    p_now: now.toISOString(),
  });
  if (error) {
    console.error(`[pay/points] apply_order_points failed for ${order.id}:`, error.message);
    return fromSql("error");
  }
  const outcome = String(data);
  if (outcome === "already") return { ok: true, total: order.total };
  if (outcome !== "reserved") return fromSql(outcome);
  await addOrderTimelineEvent(
    order.id,
    "points_applied",
    `The customer used ${check.points.toLocaleString("en-SG")} points (S$${check.discount.toFixed(2)}) on the pay page. Total now S$${priced.total.toFixed(2)}.`,
    { points: check.points, total: priced.total },
  ).catch(() => undefined);
  return { ok: true, total: priced.total };
}

export async function removePayLinkPoints(
  admin: SupabaseClient,
  token: string,
  p: { sessionCustomerId: string | null; now?: Date },
  deps: PointsDeps = {},
): Promise<PointsOutcome> {
  const now = p.now ?? new Date();
  const g = await gate(admin, token, p.sessionCustomerId, now);
  if ("ok" in g) return g;
  const order = g.loaded.order;
  if (order.points_spent <= 0) return fromSql("none");

  const closed = await closeOpenCheckout(deps.stripe ?? getStripe, order.stripe_session_id);
  if (closed) return closed;

  const rule = await (deps.taxRule ?? resolveTaxRuleForRegion)(countryOf(order));
  const priced = repriceForPoints(order, -pointsToDollars(order.points_spent), rule);
  const { data, error } = await admin.rpc("remove_order_points", {
    p_order_id: order.id,
    p_customer_id: order.customer_id,
    p_expect_total: order.total,
    p_expect_session: order.stripe_session_id,
    p_tax_amount: priced.tax,
    p_total: priced.total,
  });
  if (error) {
    console.error(`[pay/points] remove_order_points failed for ${order.id}:`, error.message);
    return fromSql("error");
  }
  const outcome = String(data);
  if (outcome !== "removed") return fromSql(outcome);
  await addOrderTimelineEvent(
    order.id,
    "points_released",
    `The customer took ${order.points_spent.toLocaleString("en-SG")} points off on the pay page. Total now S$${priced.total.toFixed(2)}.`,
    { points: order.points_spent, total: priced.total },
  ).catch(() => undefined);
  return { ok: true, total: priced.total };
}

export async function readPayPointsView(
  admin: SupabaseClient,
  loaded: LoadedPayLink,
  sessionCustomerId: string | null,
  now: Date = new Date(),
): Promise<PayPointsView> {
  const { order, items } = loaded;
  const inPerson = isInPersonOrder(items);
  const payable = payLinkState(order, loaded.link, now) === "payable";
  if (!inPerson || !payable || !order.customer_id) return { kind: "none" };
  try {
    const settings = await readPointsSettings(admin);
    const [released, migrated, partner, balance] = await Promise.all([
      admin.from("points_ledger").select("id").eq("order_id", order.id).eq("kind", "spend_release").limit(1),
      admin.from("migrated_customers").select("claimed_at").eq("customer_id", order.customer_id).maybeSingle(),
      isPartnerCustomer(admin, order.customer_id),
      readPointsBalance(admin, order.customer_id),
    ]);
    const live = inPersonPointsLive(settings, now);
    return payPointsView({
      live,
      inPerson,
      payable,
      pointsSpent: order.points_spent,
      removed: (released.data?.length ?? 0) > 0,
      ownerId: order.customer_id,
      ownerEmail: order.email,
      sessionCustomerId,
      ownerIsPartner: partner,
      ownerUnclaimedMigrated: Boolean(migrated.data) && !(migrated.data as { claimed_at: string | null }).claimed_at,
      ownerAvailable: balance.available,
      allowance: pointsAllowance({
        available: balance.available,
        productsAfterCoupon: productsAfterCoupon(order, items),
        minRedeem: settings.minRedeem,
        maxShare: settings.maxShare,
      }),
    });
  } catch (err) {
    console.error(`[pay/points] Could not read the points for ${order.id}:`, err);
    return order.points_spent > 0 ? { kind: "applied", points: order.points_spent, canRemove: false } : { kind: "none" };
  }
}

export async function releaseCancelledOrderPoints(admin: SupabaseClient, orderId: string): Promise<void> {
  const released = await releasePoints(admin, orderId);
  if (!released.ok) {
    console.error(`[staff-order] Points for ${orderId} were not released; the daily sweep will: ${released.error}`);
    return;
  }
  if (released.released) {
    await addOrderTimelineEvent(orderId, "points_released", "Points reserved on the pay page returned to the customer", {}).catch(
      () => undefined,
    );
  }
}

export async function pointsWereReturned(admin: SupabaseClient, orderId: string): Promise<boolean> {
  const { data, error } = await admin.from("points_ledger").select("id").eq("order_id", orderId).eq("kind", "spend_release").limit(1);
  if (error) throw new Error(`Points ledger read failed for ${orderId}: ${error.message}`);
  return (data?.length ?? 0) > 0;
}
