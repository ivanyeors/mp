import type { SupabaseClient } from "@supabase/supabase-js";
import { ASSIGNED_BUILD_COLUMNS, type AssignedBuildOk } from "@/lib/results/assigned-build";
import { quotedServiceLines, sumServiceLines, type ServiceLine } from "@/lib/pricing/service-lines";
import { insertResultOrderItems, isInStoreHandover } from "@/lib/staff-orders/result-lines";
import type { Settlement } from "@/lib/results/settlement";
import { round2 } from "@/lib/commissions";
import { createHeldCommissionsForOrder } from "@/lib/commissions/ledger";
import { recordLedgerEntry, rollupOrderMoney } from "@/lib/ecommerce/money-ledger";
import { getStripe } from "@/lib/stripe/client";
import { paymentIntentCapturedAt } from "@/lib/stripe/money-time";
import { applyMilestoneProgress } from "@/lib/milestones/ledger";
import { sendReferralEarnedEmail } from "@/lib/email/partner";
import { findOrCreateCustomer } from "@/lib/ecommerce/customers";
import { incrementCouponUsage } from "@/lib/ecommerce/discounts";
import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { deductOrderStockOrFlag } from "@/lib/ecommerce/order-stock";
import { writeResultSleepers } from "@/lib/customer-pillow/result-sleepers";
import { recordPaidOrderVisit } from "@/lib/analytics/journey/identity";
import { scheduleAutoLabel } from "@/lib/shipping/schedule-labels";

export const RESULT_ORDER_COLUMNS =
  `${ASSIGNED_BUILD_COLUMNS}, status, source, authorized_amount, final_amount, payment_intent_id, topup_payment_intent_id, topup_paid_at, customer_email, customer_id, access_token, order_id, partner_id, ref_code, attribution_source, partner_commission, coupon_id, coupon_code` as const;

const NO_EMAIL = "unknown@example.com";

function customerEmailOf(email: string | null | undefined): string | null {
  const e = email?.trim().toLowerCase();
  return e && e !== NO_EMAIL && /^[^\s@]+@[^\s@]+$/.test(e) ? e : null;
}

export type ResultOrderRow = {
  id: string;
  status: string | null;
  source: string | null;
  product_type: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  filling_template_id: number | null;
  shipping_address: unknown;
  currency: string | null;
  final_amount: number | string | null;
  customer_email: string | null;
  customer_id: string | null;
  partner_id: string | null;
  ref_code: string | null;
  attribution_source: string | null;
  partner_commission: number | string | null;
  coupon_id: string | null;
  coupon_code: string | null;
};

export type ResultOrderMember = {
  row: ResultOrderRow;
  build: AssignedBuildOk;
  finalAmount: number;
  serviceLines: ServiceLine[];
};

export type ResultOrderTotals = {
  members: ResultOrderMember[];
  memberIds: string[];
  finalAmount: number;
  orderSubtotal: number;
  orderDiscount: number;
  couponHolder: ResultOrderRow | null;
};

function memberOf(row: ResultOrderRow, build: AssignedBuildOk): ResultOrderMember {
  const stored = row.final_amount != null ? Number(row.final_amount) : null;
  return {
    row,
    build,
    finalAmount: stored ?? build.pricing.total,
    serviceLines: quotedServiceLines(stored, build.pricing, build.serviceLines),
  };
}

export function resultOrderTotals(
  anchor: { row: ResultOrderRow; build: AssignedBuildOk },
  mate: { row: ResultOrderRow; build: AssignedBuildOk } | null,
): ResultOrderTotals {
  const members = [memberOf(anchor.row, anchor.build), ...(mate ? [memberOf(mate.row, mate.build)] : [])];
  return {
    members,
    memberIds: members.map((m) => m.row.id),
    finalAmount: mate ? round2(members[0].finalAmount + members[1].finalAmount) : members[0].finalAmount,
    orderSubtotal: members.reduce((t, m) => t + m.build.pricing.goods + sumServiceLines(m.serviceLines), 0),
    orderDiscount: round2(members.reduce((t, m) => t + m.build.pricing.discount, 0)),
    couponHolder: members.find((m) => m.row.coupon_id || m.row.coupon_code)?.row ?? null,
  };
}

export type CreateResultOrderInput = {
  totals: ResultOrderTotals;
  settlement: Settlement;
  finishedBy: string | null;
};

export type CreateResultOrderOutcome =
  | { ok: true; order: { id: string; order_number: string } }
  | { ok: false; reason: "order_insert" | "lines" | "result_link"; error: string; rolledBack: boolean }
  | { ok: false; reason: "taken"; error: string; orderId: string | null };

function timelineMessage(paired: boolean, finishedBy: string | null): string {
  if (finishedBy) {
    return paired
      ? `Order created by ${finishedBy} with Finish this Order: the accept of this Paired build (Mpillow and Mbolster) was interrupted after the payment was taken.`
      : `Order created by ${finishedBy} with Finish this Order: the accept was interrupted after the payment was taken.`;
  }
  return paired
    ? "Order created from an accepted Paired build: Mpillow and Mbolster (authorize-then-capture)."
    : "Order created from accepted Result (authorize-then-capture).";
}

export async function createResultOrder(
  admin: SupabaseClient,
  input: CreateResultOrderInput,
): Promise<CreateResultOrderOutcome> {
  const { totals, settlement, finishedBy } = input;
  const { members, couponHolder } = totals;
  const row = members[0].row;
  const id = row.id;
  const paired = members.length > 1;

  const chargedAt = await Promise.all(
    settlement.charges.map(async (c) => {
      if (!c.stripeObjectId) return null;
      try {
        return await paymentIntentCapturedAt(getStripe(), c.stripeObjectId);
      } catch {
        return null;
      }
    }),
  );
  const now = new Date().toISOString();
  const paidAt = chargedAt.reduce<string>((latest, at) => (at && at > latest ? at : latest), "") || now;

  const productTypeOf = (r: ResultOrderRow) => (r.product_type ?? "pillow") as "pillow" | "bolster";

  const shippingAddress = (row.shipping_address ?? {
    recipient: row.customer_email ?? "Customer",
    line1: "—",
    city: "—",
    postal_code: "—",
    country: "SG",
  }) as Record<string, unknown>;

  const inStoreHandover = isInStoreHandover(row);

  let customerId: string | null = row.customer_id ?? null;
  const customerEmail = customerId ? null : customerEmailOf(row.customer_email);
  if (customerEmail) {
    try {
      customerId = (await findOrCreateCustomer(customerEmail)).id;
    } catch (e) {
      console.error("Could not resolve the Customer for an accepted Result", id, e);
    }
  }

  const { data: order, error: orderErr } = await admin
    .from("orders")
    .insert({
      order_number: "",
      email: row.customer_email ?? NO_EMAIL,
      customer_id: customerId,
      status: inStoreHandover ? "delivered" : "confirmed",
      currency: row.currency ?? "SGD",
      subtotal: totals.orderSubtotal,
      shipping_amount: round2(members.reduce((t, m) => t + m.build.pricing.shipping, 0)),
      tax_amount: round2(members.reduce((t, m) => t + m.build.pricing.tax, 0)),
      discount_amount: totals.orderDiscount,
      coupon_id: couponHolder?.coupon_id ?? null,
      coupon_code: couponHolder?.coupon_code ?? null,
      total: totals.finalAmount,
      shipping_address: shippingAddress,
      payment_method: "stripe",
      payment_reference: settlement.paymentReference,
      paid_at: paidAt,
      delivered_at: inStoreHandover ? now : null,
      amount_captured: settlement.amountCaptured,
      partner_id: row.partner_id,
      ref_code: row.ref_code,
      attribution_source: row.attribution_source,
    })
    .select("id, order_number")
    .single();

  if (orderErr || !order) {
    return { ok: false, reason: "order_insert", error: orderErr?.message ?? "Failed to create Order", rolledBack: true };
  }
  const orderId = order.id as string;

  const { data: reserved, error: reserveErr } = await admin
    .from("mp_config_responses")
    .update({ order_id: orderId })
    .eq("id", id)
    .eq("status", "accepted")
    .is("order_id", null)
    .select("id");
  if (reserveErr || !reserved?.length) {
    const { data: current } = await admin
      .from("mp_config_responses")
      .select("order_id")
      .eq("id", id)
      .maybeSingle();
    if (current?.order_id !== orderId) {
      const { error: dropErr } = await admin.from("orders").delete().eq("id", orderId);
      if (dropErr) {
        console.error("An Order made for a Result another request finished could not be removed", orderId, dropErr);
        await admin.from("orders").update({ needs_attention: true }).eq("id", orderId);
      }
      return {
        ok: false,
        reason: "taken",
        error: reserveErr?.message ?? "This Result is being finished by another request.",
        orderId: (current?.order_id as string | null) ?? null,
      };
    }
  }

  const inserted = await insertResultOrderItems(admin, orderId, members);
  if (!inserted.ok) {
    const { error: rollbackErr } = await admin.from("orders").delete().eq("id", orderId);
    if (!rollbackErr) {
      await admin
        .from("mp_config_responses")
        .update({ order_id: null })
        .eq("id", id)
        .eq("order_id", orderId);
    }
    return { ok: false, reason: "lines", error: inserted.error, rolledBack: !rollbackErr };
  }
  const orderItemIds = inserted.orderItemIds;

  if (couponHolder?.coupon_id) {
    try {
      const counted = await incrementCouponUsage(couponHolder.coupon_id);
      if (!counted) {
        await admin.from("orders").update({ needs_attention: true }).eq("id", orderId);
        await addOrderTimelineEvent(
          orderId,
          "coupon_limit_reached",
          "This order used a coupon that had already reached its usage limit.",
          { coupon_id: couponHolder.coupon_id },
        );
      }
    } catch (e) {
      console.error("Coupon usage increment failed after capture", e);
    }
  }

  if (row.source === "online_purchase") {
    await recordPaidOrderVisit(admin, {
      orderId,
      customerId,
      email: row.customer_email ?? null,
    });
  }

  try {
    for (const [i, charge] of settlement.charges.entries()) {
      await recordLedgerEntry(admin, orderId, {
        type: "charge",
        amount: charge.amount,
        currency: row.currency ?? "SGD",
        stripeObjectId: charge.stripeObjectId,
        metadata: { result_id: id },
        occurredAt: chargedAt[i] ?? now,
      });
    }
    await rollupOrderMoney(admin, orderId);
  } catch (e) {
    await admin.from("orders").update({ needs_attention: true }).eq("id", orderId);
    console.error("Ledger write failed after capture", e);
  }

  if (row.partner_id) {
    let qualifies = false;
    try {
      qualifies = await createHeldCommissionsForOrder(admin, {
        orderId,
        partnerId: row.partner_id,
        deliveredAt: inStoreHandover ? now : null,
        amount: row.partner_commission == null ? null : Number(row.partner_commission),
        items: members.map((m, i) => ({
          id: orderItemIds[i],
          kind: "goods",
          total_price: m.build.pricing.goods,
          customization_snapshot: {
            result_id: m.row.id,
            product_type: productTypeOf(m.row),
            assigned_tier: m.row.assigned_tier,
          },
        })),
      });
    } catch (e) {
      console.error("Commission creation failed after capture", e);
    }
    try {
      await applyMilestoneProgress(admin, row.partner_id);
    } catch (e) {
      console.error("Milestone progress failed after capture", e);
    }
    if (qualifies) {
      try {
        await sendReferralEarnedEmail(admin, {
          partnerId: row.partner_id,
          orderId,
          currency: row.currency ?? "SGD",
        });
      } catch (e) {
        console.error("Referral-earned email failed after capture", e);
      }
    }
  }

  await deductOrderStockOrFlag(admin, orderId, 3);

  await admin.from("order_timeline").insert({
    order_id: orderId,
    event_type: "order_created",
    message: timelineMessage(paired, finishedBy),
    metadata: {
      result_id: id,
      ...(paired ? { paired_result_id: members[1].row.id } : {}),
      ...(finishedBy ? { finished_by: finishedBy } : {}),
    },
  });

  for (const [i, m] of members.entries()) {
    const link = admin
      .from("mp_config_responses")
      .update({ status: "captured", order_id: orderId, final_amount: m.finalAmount })
      .eq("id", m.row.id);
    const { error: updateErr } = await (i === 0 ? link.eq("order_id", orderId) : link.is("order_id", null));
    if (updateErr) {
      return { ok: false, reason: "result_link", error: updateErr.message, rolledBack: false };
    }
  }

  try {
    await writeResultSleepers(admin, {
      customerId,
      lines: members.map((m, i) => ({ orderItemId: orderItemIds[i], resultId: m.row.id, quantity: 1 })),
    });
  } catch (e) {
    console.error("Pillow for answer not written after capture", orderId, e);
  }

  if (!inStoreHandover) scheduleAutoLabel(admin, orderId);

  return { ok: true, order: { id: orderId, order_number: order.order_number as string } };
}
