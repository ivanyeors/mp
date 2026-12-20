import type { SupabaseClient } from "@supabase/supabase-js";

import { getLocation, readCollectStudios } from "@/lib/locations";
import { CHANGED, pairOf, RESULT_COLUMNS, type ResultRow } from "@/lib/results/customer-link-rows";
import { isAnchor, pickPartner } from "@/lib/results/paired-build";
import { hasEnded } from "@/lib/results/queue-pairs";
import type { DropReasonKind } from "@/lib/results/drop-reason-kinds";
import { normaliseResultEmail } from "@/lib/results/owner";
import { endedAloneRefusal, paidInStoreReason, paidInStoreRefusal } from "@/lib/results/paid-in-store-rules";
import type { CollectLocation } from "@/lib/shipping/self-collect";
import { createOrderFromResult, planOrderFromResult, type FromResultActor } from "@/lib/staff-orders/from-result";
import { markStaffOrderPaid } from "@/lib/staff-orders/mark-paid";
import type { PaidHow } from "@/lib/staff-orders/shared";
import { checkStripePayment } from "@/lib/staff-orders/stripe-payments";
import { getStripe } from "@/lib/stripe/client";

export type PaidInStoreStudio = { id: string; name: string; address: string };

export type PaidInStoreQuote = {
  resultIds: string[];
  reason: DropReasonKind;
  total: number;
  currency: string;
  email: string | null;
  datedAt: string;
  studios: PaidInStoreStudio[];
  studioId: string;
};

export type PaidInStoreInput = { studioId: string; paid: PaidHow; sendReceipt: boolean; total: number };

export type PaidInStoreRecorded = {
  ok: true;
  orderId: string;
  orderNumber: string;
  total: number;
  paidAt: string;
  method: string;
  resultIds: string[];
  warnings: string[];
};

export type PaidInStoreRefused = {
  ok: false;
  status: number;
  error: string;
  orderId?: string;
  orderNumber?: string;
  total?: number;
  resultIds?: string[];
};

type Anchor = ResultRow & { location_id: string | null; currency: string | null };
type Recordable = { ok: true; anchor: Anchor; carried: ResultRow[]; reason: DropReasonKind; releasedHold: string | null };

const refuse = (status: number, error: string, orderId?: string): PaidInStoreRefused => ({
  ok: false,
  status,
  error,
  ...(orderId ? { orderId } : {}),
});

const UNPRICEABLE = (why: string, anchor: ResultRow) =>
  `This build can't be priced (${why}), so it can't be recorded as paid. ${
    hasEnded(anchor)
      ? "An ended customisation can't be rebuilt here: make a new customisation for them on a Staff device and press Pay in-store."
      : "Open the Result, choose its build and fillings, press Save assignment, then record it."
  }`;

const hasBuyer = (anchor: ResultRow) => Boolean(normaliseResultEmail(anchor.customer_email) || anchor.customer_id);

// ponytail: read before the claim, so a Reorder pressed in the same seconds as Record slips past; a database check on reordered_from at the claim would close it.
async function openReorderOf(admin: SupabaseClient, ids: string[]): Promise<boolean | string> {
  const seen = new Set(ids);
  let from = ids;
  while (from.length > 0) {
    const { data, error } = await admin.from("mp_config_responses").select("id, status").in("reordered_from", from);
    if (error) return error.message;
    const rows = (data ?? []) as Array<{ id: string; status: string | null }>;
    if (rows.some((r) => !hasEnded(r))) return true;
    from = rows.map((r) => String(r.id)).filter((id) => !seen.has(id));
    for (const id of from) seen.add(id);
  }
  return false;
}

const STRIPE_INTENT_ID = /^pi_[A-Za-z0-9_]+$/;

export const HOLD_REFUSAL = {
  live: "A card is still held: release that hold in Stripe first, then record the payment.",
  charged: "Its card hold was charged in Stripe, so the customer already paid online. Settle it by hand, not as an in-store payment.",
  unsettled: (status: string) =>
    `Stripe shows its card payment as ${status}, not released, so it can't be recorded yet. Check it in Stripe, release it, then try again.`,
  unreadable: (why: string) => `Couldn't check its card hold with Stripe (${why}). Try again in a moment.`,
  offline: "Stripe isn't connected here, so its card hold can't be checked.",
} as const;

async function holdReleased(holdId: string): Promise<true | PaidInStoreRefused> {
  if (!STRIPE_INTENT_ID.test(holdId)) return refuse(409, HOLD_REFUSAL.unsettled("unreadable"));
  let stripe: ReturnType<typeof getStripe>;
  try {
    stripe = getStripe();
  } catch {
    return refuse(503, HOLD_REFUSAL.offline);
  }
  let status: string;
  try {
    status = String((await stripe.paymentIntents.retrieve(holdId)).status);
  } catch (err) {
    return refuse(502, HOLD_REFUSAL.unreadable(err instanceof Error ? err.message : "no answer"));
  }
  if (status === "canceled") return true;
  if (status === "requires_capture") return refuse(409, HOLD_REFUSAL.live);
  if (status === "succeeded") return refuse(409, HOLD_REFUSAL.charged);
  return refuse(409, HOLD_REFUSAL.unsettled(status));
}

function listedPair(pair: ResultRow[]): ResultRow[] {
  const [anchor, ...companions] = pair;
  if (!anchor) return [];
  if (!isAnchor(anchor)) return [anchor];
  const partner = pickPartner(companions, anchor.id);
  return partner && !(hasEnded(partner) && !hasEnded(anchor)) ? [anchor, partner] : [anchor];
}

async function recordable(admin: SupabaseClient, resultId: string, now: Date): Promise<Recordable | PaidInStoreRefused> {
  const { data, error } = await admin.from("mp_config_responses").select(RESULT_COLUMNS).eq("id", resultId).maybeSingle();
  if (error) return refuse(500, error.message);
  if (!data) return refuse(404, "Customisation not found");
  const pair = await pairOf(admin, data as ResultRow);
  if ("error" in pair) return refuse(500, pair.error);
  const anchorRow = pair[0];
  if (!anchorRow) return refuse(409, CHANGED);
  const waiting = pair.find((m) => m.order_id);
  if (waiting) return refuse(409, "This customisation already has an order. Open it to see how it stands.", waiting.order_id!);
  const carried = listedPair(pair);
  const asked = carried.find((m) => m.id === resultId);
  if (!asked) {
    const left = pair.find((m) => m.id === resultId)!;
    return refuse(409, endedAloneRefusal(left, anchorRow));
  }
  const why = paidInStoreRefusal(carried, now);
  if (why) return refuse(409, why);
  if (carried.some(hasEnded)) {
    const open = await openReorderOf(admin, carried.map((m) => m.id));
    if (typeof open === "string") return refuse(500, open);
    if (open) return refuse(409, "The customer ordered this again online, and that order is still open. Follow that one up instead.");
  }
  const releasedHold = anchorRow.payment_intent_id ?? null;
  if (releasedHold) {
    const released = await holdReleased(releasedHold);
    if (released !== true) return released;
  }
  const { data: located, error: locErr } = await admin
    .from("mp_config_responses")
    .select("location_id, currency")
    .eq("id", anchorRow.id)
    .maybeSingle();
  if (locErr) return refuse(500, locErr.message);
  return {
    ok: true,
    anchor: {
      ...anchorRow,
      location_id: (located?.location_id as string | null | undefined) ?? null,
      currency: (located?.currency as string | null | undefined) ?? null,
    },
    carried,
    reason: paidInStoreReason(anchorRow, now)!,
    releasedHold,
  };
}

const carriesTheListedPair = (found: Recordable, planned: readonly string[]) =>
  planned.length === found.carried.length && found.carried.every((m) => planned.includes(m.id));

const PAIR_CHANGED = "This Paired build has changed. Reload and try again.";

function datedAt(anchor: ResultRow, now: Date): Date {
  const made = anchor.created_at ? new Date(anchor.created_at) : null;
  return made && Number.isFinite(made.getTime()) && made.getTime() < now.getTime() ? made : now;
}

async function emailOf(admin: SupabaseClient, anchor: ResultRow): Promise<string | null> {
  const typed = normaliseResultEmail(anchor.customer_email);
  if (typed || !anchor.customer_id) return typed;
  const { data } = await admin.from("customers").select("email").eq("id", anchor.customer_id).maybeSingle();
  return normaliseResultEmail((data?.email as string | null | undefined) ?? null);
}

export async function quotePaidInStore(
  admin: SupabaseClient,
  resultId: string,
  now: Date = new Date(),
): Promise<({ ok: true } & PaidInStoreQuote) | PaidInStoreRefused> {
  const found = await recordable(admin, resultId, now);
  if (!found.ok) return found;
  const studios = await readCollectStudios();
  const studio = studios.find((s) => s.id === found.anchor.location_id) ?? studios[0];
  if (!studio) return refuse(409, "None of our studios has an address to collect from. Add one under Settings, Locations.");
  const plan = await planOrderFromResult(admin, found.anchor.id, {
    collectAt: { id: studio.id, name: studio.name, address: studio.address, postal_code: null },
    from: "dropped_result",
    releasedHold: found.releasedHold,
  });
  if (!plan.ok) return refuse(plan.status, plan.status === 400 ? UNPRICEABLE(plan.error, found.anchor) : plan.error);
  if (!carriesTheListedPair(found, plan.members.map((m) => m.row.id))) return refuse(409, PAIR_CHANGED);
  return {
    ok: true,
    resultIds: plan.members.map((m) => m.row.id),
    reason: found.reason,
    total: plan.totals.total,
    currency: plan.anchorRow.currency ?? "SGD",
    email: await emailOf(admin, found.anchor),
    datedAt: datedAt(found.anchor, now).toISOString(),
    studios,
    studioId: studio.id,
  };
}

export async function recordPaidInStore(
  admin: SupabaseClient,
  resultId: string,
  input: PaidInStoreInput,
  actor: FromResultActor,
  now: Date = new Date(),
): Promise<PaidInStoreRecorded | PaidInStoreRefused> {
  const found = await recordable(admin, resultId, now);
  if (!found.ok) return found;
  if (!hasBuyer(found.anchor)) return refuse(409, "Link a customer first: the paid order needs their email.");

  const studio = await getLocation(input.studioId);
  if (!studio || studio.type !== "own" || !studio.address?.trim()) {
    return refuse(400, "Pick one of our studios with an address.");
  }
  const collectAt: CollectLocation = { id: studio.id, name: studio.name, address: studio.address, postal_code: studio.postalCode };

  if (input.paid.kind === "stripe") {
    let stripe: ReturnType<typeof getStripe>;
    try {
      stripe = getStripe();
    } catch {
      return refuse(503, "Stripe isn't connected here, so a Stripe payment can't be checked.");
    }
    const checked = await checkStripePayment(admin, stripe, input.paid.payment_intent_id, {
      amount: input.total,
      currency: found.anchor.currency ?? "SGD",
    });
    if (!checked.ok) return refuse(checked.status, checked.error);
  }

  const made = await createOrderFromResult(admin, found.anchor.id, actor, now, {
    collectAt,
    from: "dropped_result",
    expectedTotal: input.total,
    releasedHold: found.releasedHold,
    carries: found.carried.map((m) => m.id),
  });
  if (!made.ok) return refuse(made.status, made.status === 400 ? UNPRICEABLE(made.error, found.anchor) : made.error, made.orderId);

  const marked = await markStaffOrderPaid(admin, made.orderId, input.paid, actor, now, {
    outsideDatedAt: { at: datedAt(found.anchor, now), because: "result_created" },
    sendEmails: input.sendReceipt,
  }).catch((err: unknown) => ({
    ok: false as const,
    status: 500,
    error: err instanceof Error ? err.message : "Could not mark the order paid",
  }));
  if (!marked.ok) {
    return {
      ok: false,
      status: marked.status,
      error: `Order ${made.orderNumber} was made but not marked paid: ${marked.error} Open it and press Mark as paid.`,
      orderId: made.orderId,
      orderNumber: made.orderNumber,
      total: made.total,
      resultIds: made.resultIds,
    };
  }
  return {
    ok: true,
    orderId: made.orderId,
    orderNumber: made.orderNumber,
    total: made.total,
    paidAt: marked.paidAt,
    method: marked.method,
    resultIds: made.resultIds,
    warnings: marked.warnings,
  };
}
