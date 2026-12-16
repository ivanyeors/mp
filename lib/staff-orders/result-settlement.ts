import type { SupabaseClient } from "@supabase/supabase-js";

import { recordPaidOrderVisit } from "@/lib/analytics/journey/identity";
import { createHeldCommissionsForOrder } from "@/lib/commissions/ledger";
import { writeResultSleepers } from "@/lib/customer-pillow/result-sleepers";
import { sendReferralEarnedEmail } from "@/lib/email/partner";
import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { applyMilestoneProgress } from "@/lib/milestones/ledger";
import { transitionResult } from "@/lib/result-lifecycle";
import { isResultOrderBuildSnapshot } from "@/lib/results/order-build-snapshot";
import { isCompanion } from "@/lib/results/paired-build";

export type ResultSettlement = { settled: boolean; inStoreHandover: boolean; warnings: string[] };

type WaitingResult = {
  id: string;
  source: string | null;
  paired_build_id: string | null;
  filling_template_id: number | null;
  customer_email: string | null;
  partner_id: string | null;
  ref_code: string | null;
  attribution_source: string | null;
  partner_commission: number | string | null;
};

type SettledOrder = {
  id: string;
  paid_at: string | null;
  hand_over_on_payment: boolean | null;
  customer_id: string | null;
  email: string | null;
  currency: string | null;
};

type SettledItem = { id: string; kind: string | null; quantity: number; total_price: number | string | null; customization_snapshot: unknown };

const NOT_SETTLED: ResultSettlement = { settled: false, inStoreHandover: false, warnings: [] };

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function settleResultOrder(
  admin: SupabaseClient,
  orderId: string,
): Promise<ResultSettlement> {
  const { data: waiting, error: waitingErr } = await admin
    .from("mp_config_responses")
    .select(
      "id, source, paired_build_id, filling_template_id, customer_email, partner_id, ref_code, attribution_source, partner_commission",
    )
    .eq("order_id", orderId)
    .eq("status", "awaiting_payment");
  if (waitingErr) throw new Error(`Results of order ${orderId} could not be read: ${waitingErr.message}`);
  const results = (waiting ?? []) as WaitingResult[];
  if (results.length === 0) return NOT_SETTLED;

  const { data: orderRow, error: orderErr } = await admin
    .from("orders")
    .select("id, paid_at, hand_over_on_payment, customer_id, email, currency")
    .eq("id", orderId)
    .maybeSingle();
  if (orderErr) throw new Error(`Order ${orderId} could not be read: ${orderErr.message}`);
  const order = orderRow as SettledOrder | null;
  if (!order?.paid_at) return NOT_SETTLED;
  const { data: itemRows, error: itemsErr } = await admin
    .from("order_items")
    .select("id, kind, quantity, total_price, customization_snapshot")
    .eq("order_id", orderId);
  if (itemsErr) throw new Error(`Lines of order ${orderId} could not be read: ${itemsErr.message}`);

  const anchor = results.find((r) => !isCompanion(r)) ?? results[0];
  const life = transitionResult(
    { status: "awaiting_payment", filling_template_id: anchor.filling_template_id, payment_intent_id: null, order_paid: true },
    { action: "capture" },
  );
  if (!life.ok) throw new Error(life.error);
  const { data: claimed, error: claimErr } = await admin
    .from("mp_config_responses")
    .update({ status: life.status })
    .eq("order_id", orderId)
    .eq("status", "awaiting_payment")
    .select("id");
  if (claimErr) throw new Error(`Results of order ${orderId} could not be captured: ${claimErr.message}`);
  if (!claimed?.length) return NOT_SETTLED;

  const warnings: string[] = [];
  const handedAt = order.paid_at;
  let handover = order.hand_over_on_payment === true;
  const buildItems = ((itemRows ?? []) as SettledItem[]).filter(
    (i) => i.kind !== "service" && isResultOrderBuildSnapshot(i.customization_snapshot),
  );

  if (handover) {
    const { data: delivered, error } = await admin
      .from("orders")
      .update({ status: "delivered", delivered_at: handedAt })
      .eq("id", orderId)
      .eq("status", "confirmed")
      .select("id");
    if (error || !delivered?.length) {
      handover = false;
      const detail = `Paid, but not marked handed over: ${error?.message ?? "the order was not confirmed"}`;
      warnings.push(detail);
      await admin.from("orders").update({ needs_attention: true }).eq("id", orderId);
      await addOrderTimelineEvent(orderId, "handover_not_recorded", detail, {}).catch((err) =>
        console.error(`[result-order] Could not note the missed handover on ${orderId}:`, err),
      );
    }
  }

  if (anchor.partner_id) {
    const { error } = await admin
      .from("orders")
      .update({ partner_id: anchor.partner_id, ref_code: anchor.ref_code, attribution_source: anchor.attribution_source })
      .eq("id", orderId);
    if (error) warnings.push(`Paid, but the referral was not recorded on the order: ${error.message}`);
    let qualifies = false;
    try {
      qualifies = await createHeldCommissionsForOrder(admin, {
        orderId,
        partnerId: anchor.partner_id,
        deliveredAt: handover ? handedAt : null,
        amount: anchor.partner_commission == null ? null : Number(anchor.partner_commission),
        items: buildItems.map((i) => {
          const s = i.customization_snapshot as { result_id: string; product_type: "pillow" | "bolster"; assigned_tier: string | null };
          return {
            id: i.id,
            kind: "goods",
            total_price: Number(i.total_price ?? 0),
            customization_snapshot: { result_id: s.result_id, product_type: s.product_type, assigned_tier: s.assigned_tier },
          };
        }),
      });
    } catch (err) {
      warnings.push(`Commission not created: ${errorText(err)}`);
    }
    try {
      await applyMilestoneProgress(admin, anchor.partner_id);
    } catch (err) {
      warnings.push(`Milestone progress not applied: ${errorText(err)}`);
    }
    if (qualifies) {
      try {
        await sendReferralEarnedEmail(admin, { partnerId: anchor.partner_id, orderId, currency: order.currency ?? "SGD" });
      } catch (err) {
        warnings.push(`Referral-earned email not sent: ${errorText(err)}`);
      }
    }
  }

  if (anchor.source === "online_purchase") {
    await recordPaidOrderVisit(admin, { orderId, customerId: order.customer_id, email: order.email ?? anchor.customer_email });
  }

  try {
    await writeResultSleepers(admin, {
      customerId: order.customer_id,
      lines: buildItems.map((i) => ({
        orderItemId: i.id,
        resultId: (i.customization_snapshot as { result_id: string }).result_id,
        quantity: Number(i.quantity ?? 1),
      })),
    });
  } catch (err) {
    warnings.push(`Pillow for answer not written: ${errorText(err)}`);
  }

  await addOrderTimelineEvent(
    orderId,
    "result_captured",
    handover ? "Customisation paid and handed over in store." : "Customisation paid: the build goes to the workshop.",
    { result_ids: claimed.map((c) => c.id) },
  ).catch((err) => console.error(`[result-order] Could not note the capture on ${orderId}:`, err));

  for (const w of warnings) console.error(`[result-order] ${orderId}: ${w}`);
  return { settled: true, inStoreHandover: handover, warnings };
}
