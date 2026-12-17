/**
 * Lists the customers who were charged and have no Order: Results that are
 * assigned, expired or accepted, with no Order, whose hold (or, with no hold,
 * Balance payment) succeeded in Stripe (PRD results-vs-orders, slice 08).
 *
 *   npx tsx --env-file=.env.local scripts/report-paid-results-without-order.ts
 *   npx tsx --env-file=.env.local scripts/report-paid-results-without-order.ts --json
 *
 * Read only: it reads Results, Orders and PaymentIntents and writes nothing,
 * here or in Stripe. Run by the owner, since it reads live Stripe. Fix each
 * one by hand: an accepted Result with Finish this Order on its page; an
 * assigned or expired one by moving it to accepted first, or by refunding it
 * in Stripe.
 */
import { getStripe } from "../lib/stripe/client";
import { supabaseAdmin } from "../lib/supabase/server";
import {
  paidWithoutOrder,
  paymentIntentOf,
  UNSETTLED_STATUSES,
  type IntentFacts,
  type UnsettledResult,
} from "../lib/results/paid-without-order";

async function main() {
  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("mp_config_responses")
    .select(
      "id, status, order_id, paired_build_id, payment_intent_id, topup_payment_intent_id, customer_email, final_amount, currency, last_moved_at",
    )
    .in("status", [...UNSETTLED_STATUSES])
    .is("order_id", null);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as UnsettledResult[];

  const intentIds = [...new Set(rows.map(paymentIntentOf).filter((id): id is string => Boolean(id)))];
  const stripe = getStripe();
  const intents = new Map<string, IntentFacts>();
  for (const id of intentIds) {
    const pi = await stripe.paymentIntents.retrieve(id);
    intents.set(id, { status: pi.status, amount_received: pi.amount_received ?? 0, currency: pi.currency });
  }

  const paidIds = intentIds.filter((id) => intents.get(id)?.status === "succeeded");
  const orderByPayment = new Map<string, string>();
  if (paidIds.length) {
    const { data: orders, error: ordersErr } = await admin
      .from("orders")
      .select("order_number, payment_reference")
      .in("payment_reference", paidIds);
    if (ordersErr) throw new Error(ordersErr.message);
    for (const o of orders ?? []) orderByPayment.set(o.payment_reference as string, o.order_number as string);
  }

  const found = paidWithoutOrder(rows, intents, orderByPayment);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(found, null, 2));
    return;
  }
  console.log(`${rows.length} Results are assigned, expired or accepted with no Order; ${intentIds.length} payments read.`);
  console.log(`${found.length} customers were charged with no Order:`);
  for (const f of found) {
    const order = f.orderCarryingPayment ? ` · Order ${f.orderCarryingPayment} carries this payment` : "";
    console.log(
      `  ${f.resultId} · ${f.status} · ${f.customerEmail ?? "no email"} · ${f.currency} ${f.taken.toFixed(2)} · ${f.intentId} · moved ${f.movedAt ?? "?"}${order}`,
    );
  }
  console.log("Nothing was changed.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
