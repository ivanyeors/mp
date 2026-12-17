import type { SupabaseClient } from "@supabase/supabase-js";

import { findStockShortages } from "@/lib/build-assembly";
import { round2 } from "@/lib/commissions";
import { findOrCreateCustomerId, newCustomerFields } from "@/lib/crm/customisation-customer";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { transitionResult } from "@/lib/result-lifecycle";
import { ASSIGNED_BUILD_COLUMNS, loadAssignedBuild, type AssignedBuildOk } from "@/lib/results/assigned-build";
import { normaliseResultEmail } from "@/lib/results/owner";
import { isCompanion } from "@/lib/results/paired-build";
import { isSelfCollectAddress } from "@/lib/shipping/self-collect";
import { MIN_CHARGE, PAYABLE_STATUSES, payLinkExpiry } from "@/lib/staff-orders/shared";
import { insertResultOrderItems, type ResultOrderMember } from "@/lib/staff-orders/result-lines";

export type FromResultActor = { userId: string; email: string };

export type OrderFromResult = {
  orderId: string;
  orderNumber: string;
  token: string;
  expiresAt: string;
  total: number;
  locale: Locale;
  resultIds: string[];
  handOverOnPayment: boolean;
};

export type FromResultOutcome =
  | ({ ok: true } & OrderFromResult)
  | { ok: false; status: number; error: string; orderId?: string };

export const FROM_RESULT_COLUMNS =
  `${ASSIGNED_BUILD_COLUMNS}, status, source, suggested_size, suggested_tier, suggested_length, payment_intent_id, authorized_amount, order_id, customer_id, customer_email, customer_phone, coupon_id, coupon_code, attribution_source, is_pre_order, data` as const;

export type FromResultRow = {
  id: string;
  product_type: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  filling_template_id: number | null;
  preference_lines: unknown;
  addon_lines: unknown;
  shipping_method: string | null;
  shipping_address: unknown;
  shipping_rate: number | string | null;
  currency: string | null;
  measured_by_type: string | null;
  coupon_terms: unknown;
  paired_build_id: string | null;
  status: string | null;
  source: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
  payment_intent_id: string | null;
  authorized_amount: number | string | null;
  order_id: string | null;
  customer_id: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  coupon_id: string | null;
  coupon_code: string | null;
  attribution_source: string | null;
  is_pre_order: boolean | null;
  data: unknown;
};

const refuse = (status: number, error: string, orderId?: string): FromResultOutcome => ({
  ok: false,
  status,
  error,
  ...(orderId ? { orderId } : {}),
});

export function whyNotPayableInPerson(row: FromResultRow): FromResultOutcome | null {
  if (row.order_id) return refuse(409, "This customisation already has an order.", row.order_id);
  if (row.payment_intent_id) return refuse(409, "This customisation has a card hold, so it is paid by Accept.");
  if (row.source === "staff_assisted") return refuse(409, "An Assisted customisation is paid by its customer from the finish page.");
  if (row.attribution_source === "assist") return refuse(409, "A Partner-assisted customisation keeps its card hold.");
  if (row.authorized_amount != null) return refuse(409, "A card hold was started for this customisation. Wait for it, or cancel it first.");
  const life = transitionResult(
    { status: row.status as "held", filling_template_id: row.filling_template_id, payment_intent_id: row.payment_intent_id },
    { action: "order" },
  );
  if (!life.ok) return refuse(409, `This customisation can't be paid at the counter now: ${life.error}.`);
  return null;
}

function asBuilt(row: FromResultRow): FromResultRow {
  const bolster = row.product_type === "bolster";
  return {
    ...row,
    assigned_size: bolster ? null : row.suggested_size,
    assigned_tier: bolster ? null : row.suggested_tier,
    assigned_length: bolster ? row.suggested_length : null,
  };
}

export function resultOrderTotals(members: ReadonlyArray<{ build: Pick<AssignedBuildOk, "pricing"> }>) {
  const sum = (pick: (p: AssignedBuildOk["pricing"]) => number) =>
    round2(members.reduce((t, m) => t + pick(m.build.pricing), 0));
  return {
    subtotal: sum((p) => p.subtotal),
    shipping: sum((p) => p.shipping),
    tax: sum((p) => p.tax),
    discount: sum((p) => p.discount),
    total: sum((p) => p.total),
  };
}

async function buyerOf(
  admin: SupabaseClient,
  row: FromResultRow,
): Promise<{ id: string; email: string; phone: string | null; locale: Locale } | null> {
  let customerId = row.customer_id;
  const typed = normaliseResultEmail(row.customer_email);
  if (!customerId) {
    if (!typed) return null;
    const name = (row.data as { name?: unknown } | null)?.name;
    customerId = await findOrCreateCustomerId(
      typed,
      newCustomerFields({ name: typeof name === "string" ? name : null, phone: row.customer_phone }),
    );
  }
  const { data, error } = await admin
    .from("customers")
    .select("id, email, phone, locale")
    .eq("id", customerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const locale = String(data.locale ?? "");
  return {
    id: String(data.id),
    email: typed ?? String(data.email).toLowerCase().trim(),
    phone: row.customer_phone ?? (data.phone as string | null) ?? null,
    locale: isSupportedLocale(locale) ? locale : DEFAULT_LOCALE,
  };
}

export async function createOrderFromResult(
  admin: SupabaseClient,
  resultId: string,
  actor: FromResultActor,
  now: Date = new Date(),
): Promise<FromResultOutcome> {
  const load = async (id: string) =>
    admin.from("mp_config_responses").select(FROM_RESULT_COLUMNS).eq("id", id).maybeSingle();

  const { data: requested, error: loadErr } = await load(resultId);
  if (loadErr) return refuse(500, loadErr.message);
  if (!requested) return refuse(404, "Customisation not found");
  const first = requested as unknown as FromResultRow;
  const anchorRow = isCompanion(first)
    ? ((await load(first.paired_build_id as string)).data as unknown as FromResultRow | null)
    : first;
  if (!anchorRow) return refuse(404, "Customisation not found");
  const notPayable = whyNotPayableInPerson(anchorRow);
  if (notPayable) return notPayable;

  let mateRow: FromResultRow | null = null;
  if (anchorRow.paired_build_id === anchorRow.id) {
    const { data: companions, error } = await admin
      .from("mp_config_responses")
      .select(FROM_RESULT_COLUMNS)
      .eq("paired_build_id", anchorRow.id)
      .neq("id", anchorRow.id);
    if (error) return refuse(500, error.message);
    const waiting = ((companions ?? []) as unknown as FromResultRow[]).filter(
      (c) => c.status === "held" || c.status === "awaiting_payment" || c.payment_intent_id,
    );
    if (waiting.length > 1) return refuse(409, "This Paired build has changed. Reload and try again.");
    mateRow = waiting[0] ?? null;
    if (mateRow) {
      const mateRefusal = whyNotPayableInPerson(mateRow);
      if (mateRefusal) return mateRefusal;
    }
  }

  const rows = [anchorRow, ...(mateRow ? [mateRow] : [])].map(asBuilt);
  const members: Array<ResultOrderMember & { row: FromResultRow }> = [];
  for (const row of rows) {
    const build = await loadAssignedBuild(admin, row);
    if (!build.ok) return refuse(400, build.error);
    members.push({ row, build, serviceLines: build.serviceLines });
  }
  let handOverOnPayment = false;
  if (isSelfCollectAddress(anchorRow.shipping_address) && !members.some((m) => m.row.is_pre_order)) {
    const needed = members.flatMap((m) => m.build.lines);
    const { data: balances, error: stockErr } = await admin
      .from("inventory_balances")
      .select("item_id, on_hand")
      .in("item_id", [...new Set(needed.map((l) => l.item_id))]);
    if (stockErr) return refuse(500, stockErr.message);
    const onHand = new Map((balances ?? []).map((b) => [Number(b.item_id), Number(b.on_hand)]));
    handOverOnPayment = findStockShortages(needed, onHand).length === 0;
  }
  const totals = resultOrderTotals(members);
  if (totals.total < MIN_CHARGE) return refuse(409, `The total is below the S$${MIN_CHARGE.toFixed(2)} Stripe can take.`);

  let buyer: Awaited<ReturnType<typeof buyerOf>>;
  try {
    buyer = await buyerOf(admin, anchorRow);
  } catch (err) {
    return refuse(500, err instanceof Error ? err.message : "Could not find the customer");
  }
  if (!buyer) return refuse(400, "Type the customer's email before paying.");

  const { data: order, error: orderErr } = await admin
    .from("orders")
    .insert({
      order_number: "",
      customer_id: buyer.id,
      email: buyer.email,
      phone: buyer.phone,
      status: "pending",
      currency: anchorRow.currency ?? "SGD",
      subtotal: totals.subtotal,
      shipping_amount: totals.shipping,
      tax_amount: totals.tax,
      discount_amount: totals.discount,
      coupon_id: anchorRow.coupon_id,
      coupon_code: anchorRow.coupon_code,
      total: totals.total,
      shipping_address: anchorRow.shipping_address,
      hand_over_on_payment: handOverOnPayment,
      payment_method: "stripe",
      locale: buyer.locale,
    })
    .select("id, order_number")
    .single();
  if (orderErr || !order) return refuse(500, orderErr?.message ?? "Failed to create the order");
  const orderId = order.id as string;
  const memberIds = members.map((m) => m.row.id);

  const undo = async (status: number, error: string): Promise<FromResultOutcome> => {
    await admin
      .from("mp_config_responses")
      .update({ status: "held", order_id: null, final_amount: null, assigned_at: null })
      .in("id", memberIds)
      .eq("order_id", orderId);
    await admin.from("orders").delete().eq("id", orderId);
    return refuse(status, error);
  };

  const items = await insertResultOrderItems(admin, orderId, members);
  if (!items.ok) return undo(500, items.error);

  const expiresAt = payLinkExpiry(now).toISOString();
  const { data: link, error: linkErr } = await admin
    .from("order_payment_links")
    .insert({ order_id: orderId, expires_at: expiresAt, created_by: actor.userId, created_by_email: actor.email })
    .select("token")
    .single();
  if (linkErr || !link) return undo(500, linkErr?.message ?? "Failed to create the payment link");

  const life = transitionResult(
    { status: "held", filling_template_id: anchorRow.filling_template_id, payment_intent_id: null },
    { action: "order" },
  );
  if (!life.ok) return undo(500, life.error);
  for (const m of members) {
    const { data: claimed, error: claimErr } = await admin
      .from("mp_config_responses")
      .update({
        status: life.status,
        order_id: orderId,
        assigned_size: m.row.assigned_size,
        assigned_tier: m.row.assigned_tier,
        assigned_length: m.row.assigned_length,
        assigned_at: now.toISOString(),
        final_amount: round2(m.build.pricing.total),
      })
      .eq("id", m.row.id)
      .eq("status", "held")
      .is("payment_intent_id", null)
      .is("authorized_amount", null)
      .is("order_id", null)
      .select("id");
    if (claimErr) return undo(500, claimErr.message);
    if (!claimed?.length) return undo(409, "This customisation changed while its order was being made. Reload and try again.");
  }

  const { data: still, error: stillErr } = await admin.from("orders").select("status, paid_at").eq("id", orderId).maybeSingle();
  if (stillErr || !still || still.paid_at || !PAYABLE_STATUSES.has(String(still.status))) {
    await admin
      .from("mp_config_responses")
      .update({ status: "held", order_id: null, final_amount: null, assigned_at: null })
      .in("id", memberIds)
      .eq("order_id", orderId)
      .eq("status", life.status);
    return refuse(409, "Its order was closed while it was being made. Press Pay again.");
  }

  await admin.from("order_timeline").insert({
    order_id: orderId,
    event_type: "order_created",
    message: mateRow
      ? `Order made by ${actor.email} for an in-person Paired build (Mpillow and Mbolster). Awaiting payment.`
      : `Order made by ${actor.email} for an in-person customisation. Awaiting payment.`,
    metadata: { source: "in_person_result", result_id: anchorRow.id, ...(mateRow ? { paired_result_id: mateRow.id } : {}), created_by: actor.email },
  });

  return {
    ok: true,
    orderId,
    orderNumber: String(order.order_number),
    token: String(link.token),
    expiresAt,
    total: totals.total,
    locale: buyer.locale,
    resultIds: memberIds,
    handOverOnPayment,
  };
}
