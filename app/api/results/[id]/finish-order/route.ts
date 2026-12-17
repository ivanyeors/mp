import { NextResponse } from "next/server";
import { z } from "zod";
import type Stripe from "stripe";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { getStripe } from "@/lib/stripe/client";
import { errorTextWithoutStripeRequestId } from "@/lib/stripe/error-text";
import { planCapture } from "@/lib/authorization-hold";
import { loadAssignedBuild } from "@/lib/results/assigned-build";
import { isAnchor, isCompanion, pairAuthorized, pickPartner } from "@/lib/results/paired-build";
import { settleResult } from "@/lib/results/settlement";
import {
  createResultOrder,
  RESULT_ORDER_COLUMNS,
  resultOrderTotals,
} from "@/lib/results/result-order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ParamsSchema = z.object({ id: z.string().uuid() });
const BodySchema = z.object({}).strict();

// ponytail: an accept still running looks the same as one that died, so Finish waits until the
// Result has not moved for this long; the accept route has no maxDuration above it. A claim
// stamped with its request would let Finish tell them apart (needs a column).
const ACCEPT_GRACE_MS = 5 * 60 * 1000;

const COLUMNS = `${RESULT_ORDER_COLUMNS}, last_moved_at` as const;

type IntentRead = Pick<Stripe.PaymentIntent, "id" | "status" | "amount_received">;

const refuse = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, ...extra }, { status });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("results");
  if (denied) return denied;

  const parsedParams = ParamsSchema.safeParse(await params);
  if (!parsedParams.success) return refuse(400, "Not a Result id");
  const body = await req.json().catch(() => ({}));
  if (!BodySchema.safeParse(body).success) return refuse(400, "Finish this Order takes no fields");

  const admin = supabaseAdmin();
  const actor = await getAdminContext();
  const staff = actor?.email ?? "Staff";

  const load = (id: string) =>
    admin.from("mp_config_responses").select(COLUMNS).eq("id", id).maybeSingle();

  const { data: requested, error: loadErr } = await load(parsedParams.data.id);
  if (loadErr) return refuse(500, loadErr.message);
  if (!requested) return refuse(404, "Not found");

  const row = isCompanion(requested) ? (await load(requested.paired_build_id as string)).data : requested;
  if (!row) return refuse(404, "Not found");
  const id = row.id as string;

  if (row.status === "captured" && row.order_id) {
    return NextResponse.json({ ok: true, outcome: "already_finished", orderId: row.order_id });
  }
  if (row.status !== "accepted") {
    return refuse(409, "Only a Result whose accept was interrupted can be finished. Reload the page.");
  }
  const movedAt = row.last_moved_at ? Date.parse(row.last_moved_at as string) : 0;
  if (Date.now() - movedAt < ACCEPT_GRACE_MS) {
    return refuse(409, "The customer's accept may still be running. Try again in a few minutes.", {
      code: "accept_may_be_running",
    });
  }

  const pair = isAnchor(row)
    ? ((await admin.from("mp_config_responses").select(COLUMNS).eq("paired_build_id", id).neq("id", id)).data ?? [])
    : [];
  const accepted = pair.filter((m) => m.status === "accepted" && (m.order_id == null || m.order_id === row.order_id));
  if (accepted.length > 1) return refuse(409, "This Paired build has more than one Mbolster accepted. Settle it by hand.");
  const mate = accepted[0] ?? null;
  const memberRows = mate ? [row, mate] : [row];
  const memberIds = memberRows.map((m) => m.id as string);

  const stripe = getStripe();
  const readIntent = async (intentId: string | null): Promise<IntentRead | null> =>
    intentId ? stripe.paymentIntents.retrieve(intentId) : null;
  let hold: IntentRead | null;
  let topUp: IntentRead | null;
  try {
    hold = await readIntent(row.payment_intent_id as string | null);
    const holdTaken = hold?.status === "succeeded";
    topUp = !hold || holdTaken ? await readIntent(row.topup_payment_intent_id as string | null) : null;
  } catch (e) {
    return refuse(502, errorTextWithoutStripeRequestId(e, "Could not read the payment from Stripe"));
  }
  const holdTaken = hold?.status === "succeeded";
  const topUpTaken = topUp?.status === "succeeded";
  const paymentReference = holdTaken ? hold!.id : !hold && topUpTaken ? topUp!.id : null;

  const audit = (outcome: string, after: Record<string, unknown>) =>
    recordAdminAction({
      actor,
      action: "result.finish_order",
      entityType: "mp_config_response",
      entityId: id,
      before: { status: row.status, order_id: row.order_id },
      after: { outcome, ...after },
    });

  if (!paymentReference) {
    if (row.order_id) {
      return refuse(409, "This Result names an Order but Stripe shows no payment for it. Settle it by hand.");
    }
    const { data: released, error } = await admin
      .from("mp_config_responses")
      .update({ status: "assigned" })
      .in("id", memberIds)
      .eq("status", "accepted")
      .is("order_id", null)
      .select("id");
    if (error) return refuse(500, error.message);
    if (!released?.some((r) => r.id === id)) return refuse(409, "This Result changed. Reload the page.");
    await audit("released", { status: "assigned" });
    return NextResponse.json({
      ok: true,
      outcome: "released",
      message: "Nothing was taken. The Result is back with the customer to accept.",
    });
  }

  const builds = await Promise.all(memberRows.map((m) => loadAssignedBuild(admin, m)));
  const failed = builds.find((b) => !b.ok);
  if (failed && !failed.ok) return refuse(400, failed.error);
  const [anchorBuild, mateBuild] = builds.flatMap((b) => (b.ok ? [b] : []));
  const totals = resultOrderTotals(
    { row, build: anchorBuild },
    mate && mateBuild ? { row: mate, build: mateBuild } : null,
  );

  const existing = await (row.order_id
    ? admin.from("orders").select("id, order_number, payment_reference").eq("id", row.order_id as string)
    : admin.from("orders").select("id, order_number, payment_reference").eq("payment_reference", paymentReference));
  if (existing.error) return refuse(500, existing.error.message);
  const orders = existing.data ?? [];
  if (orders.length > 1) return refuse(409, `${orders.length} Orders carry payment ${paymentReference}. Settle it by hand.`);
  if (orders.length === 1) {
    return linkOrder(orders[0] as { id: string; order_number: string; payment_reference: string | null });
  }

  const companion = isAnchor(row) ? pickPartner(pair as Array<{ id: string; status: string | null }>, id) : null;
  const authorized = !row.payment_intent_id
    ? null
    : isAnchor(row)
      ? pairAuthorized(companion ? [row, companion as typeof row] : [row])
      : row.authorized_amount != null
        ? Number(row.authorized_amount)
        : null;
  const plan = planCapture(totals.finalAmount, authorized ?? 0);
  const expectedHold = plan.kind === "capture" ? plan.amount : plan.holdCapture;
  const holdCaptureAmount = holdTaken ? (hold!.amount_received ?? 0) / 100 : 0;
  if (Math.round(holdCaptureAmount * 100) !== Math.round(expectedHold * 100)) {
    return refuse(
      409,
      `Stripe took ${holdCaptureAmount.toFixed(2)} on the hold, but this build should take ${expectedHold.toFixed(2)}. Settle it by hand.`,
      { code: "capture_mismatch" },
    );
  }
  let topUpPaid = 0;
  if (plan.kind === "top_up") {
    const paid = topUpTaken ? (topUp!.amount_received ?? 0) / 100 : 0;
    if (paid + 0.001 < plan.topUp) {
      return refuse(409, `The Balance payment of ${plan.topUp.toFixed(2)} was not found in Stripe. Settle it by hand.`, {
        code: "balance_missing",
      });
    }
    topUpPaid = paid;
  }

  const created = await createResultOrder(admin, {
    totals,
    settlement: settleResult({
      holdCaptureAmount,
      holdIntentId: row.payment_intent_id as string | null,
      topUpPaid,
      topUpIntentId: topUp?.id ?? null,
    }),
    finishedBy: staff,
  });
  if (!created.ok) {
    if (created.reason === "taken") {
      return refuse(409, "Someone else is finishing this Order. Reload the page.", { orderId: created.orderId });
    }
    return refuse(500, created.error);
  }
  await audit("created", { order_id: created.order.id });
  return NextResponse.json({
    ok: true,
    outcome: "created",
    orderId: created.order.id,
    orderNumber: created.order.order_number,
  });

  async function linkOrder(order: { id: string; order_number: string; payment_reference: string | null }) {
    if (order.payment_reference !== paymentReference) {
      return refuse(409, `Order ${order.order_number} is not paid by ${paymentReference}. Settle it by hand.`);
    }
    const { data: lines, error: linesErr } = await admin.from("order_items").select("id").eq("order_id", order.id);
    if (linesErr) return refuse(500, linesErr.message);
    if (!lines?.length) return refuse(409, `Order ${order.order_number} has no lines. Settle it by hand.`);

    let linkedAnchor = false;
    for (const m of totals.members) {
      const loaded = memberRows.find((r) => r.id === m.row.id)!;
      const link = admin
        .from("mp_config_responses")
        .update({ status: "captured", order_id: order.id, final_amount: m.finalAmount })
        .eq("id", m.row.id)
        .eq("status", "accepted");
      const { data, error } = await (loaded.order_id ? link.eq("order_id", order.id) : link.is("order_id", null)).select("id");
      if (error) return refuse(500, error.message);
      if (m.row.id === id) linkedAnchor = Boolean(data?.length);
      if (m.row.id === id && !linkedAnchor) break;
    }
    if (!linkedAnchor) return refuse(409, "Someone else is finishing this Order. Reload the page.");

    await admin.from("order_timeline").insert({
      order_id: order.id,
      event_type: "result_linked",
      message: `${staff} linked this Order to its Result with Finish this Order: the accept was interrupted after the payment was taken.`,
      metadata: { result_id: id, finished_by: staff, ...(mate ? { paired_result_id: mate.id } : {}) },
    });
    await audit("linked", { order_id: order.id });
    return NextResponse.json({ ok: true, outcome: "linked", orderId: order.id, orderNumber: order.order_number });
  }
}
