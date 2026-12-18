import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe/client";
import { errorTextWithoutStripeRequestId } from "@/lib/stripe/error-text";
import { transitionResult } from "@/lib/result-lifecycle";
import {
  captureHold,
  createTopUpCheckout,
  planCapture,
} from "@/lib/authorization-hold";
import { authorizeResultAccess } from "@/lib/results/access";
import { checkoutEmail } from "@/lib/results/owner";
import { loadAssignedBuild } from "@/lib/results/assigned-build";
import { needsCustomerFinish } from "@/lib/results/needs-customer-finish";
import { settleResult } from "@/lib/results/settlement";
import {
  companionAtAccept,
  isAnchor,
  isCompanion,
  liveCompanions,
  pairAuthorized,
  pickPartner,
} from "@/lib/results/paired-build";
import { createResultOrder, RESULT_ORDER_COLUMNS, resultOrderTotals } from "@/lib/results/result-order";
import { getPublicOrigin } from "@/lib/site-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  token: z.string().uuid().optional(),
  topupSessionId: z.string().min(1).optional(),
});

const ACCEPT_COLUMNS = `${RESULT_ORDER_COLUMNS}, data` as const;

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: requestedId } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { token = null, topupSessionId } = parsed.data;
  const admin = supabaseAdmin();
  const origin = getPublicOrigin(req);

  const { data: requested, error: loadErr } = await admin
    .from("mp_config_responses")
    .select(ACCEPT_COLUMNS)
    .eq("id", requestedId)
    .maybeSingle();

  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!requested) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const allowed = await authorizeResultAccess(requested, token);
  if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const row = isCompanion(requested)
    ? (
        await admin
          .from("mp_config_responses")
          .select(ACCEPT_COLUMNS)
          .eq("id", requested.paired_build_id as string)
          .maybeSingle()
      ).data
    : requested;
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const id = row.id as string;

  if (row.status === "captured") {
    return NextResponse.json({ ok: true, status: "captured", orderId: row.order_id });
  }

  if (row.order_id) {
    return NextResponse.json(
      { error: "Result already has an Order", orderId: row.order_id },
      { status: 400 },
    );
  }

  if (needsCustomerFinish(row)) {
    return NextResponse.json(
      { error: "Choose your cover, case and shipping first", code: "needs_finish" },
      { status: 409 },
    );
  }

  const acceptLife = transitionResult(
    {
      status: (row.status as "assigned") ?? "assigned",
      filling_template_id: row.filling_template_id,
      payment_intent_id: row.payment_intent_id,
    },
    { action: "accept" },
  );
  if (!acceptLife.ok) {
    return NextResponse.json({ error: acceptLife.error }, { status: 400 });
  }

  const companions = isAnchor(row)
    ? ((
        await admin
          .from("mp_config_responses")
          .select(ACCEPT_COLUMNS)
          .eq("paired_build_id", id)
          .neq("id", id)
      ).data ?? [])
    : [];
  if (liveCompanions(companions, id).length > 1) {
    return NextResponse.json(
      { error: "This order has changed. Please contact us to complete it.", code: "pair_conflict" },
      { status: 409 },
    );
  }
  const companion = pickPartner(companions, id);
  const atAccept = companionAtAccept(companion);
  if (!atAccept.ok) {
    return NextResponse.json({ error: atAccept.error, code: atAccept.code }, { status: 409 });
  }
  const mate = atAccept.include ? companion : null;
  if (mate) {
    if (needsCustomerFinish(mate)) {
      return NextResponse.json(
        { error: "Choose your cover, case and shipping first", code: "needs_finish" },
        { status: 409 },
      );
    }
    const mateLife = transitionResult(
      {
        status: mate.status as "assigned",
        filling_template_id: mate.filling_template_id,
        payment_intent_id: mate.payment_intent_id,
      },
      { action: "accept" },
    );
    if (!mateLife.ok) {
      return NextResponse.json({ error: mateLife.error }, { status: 400 });
    }
  }

  const build = await loadAssignedBuild(admin, row);
  if (!build.ok) {
    return NextResponse.json({ error: build.error }, { status: 400 });
  }
  const mateBuild = mate ? await loadAssignedBuild(admin, mate) : null;
  if (mateBuild && !mateBuild.ok) {
    return NextResponse.json({ error: mateBuild.error }, { status: 400 });
  }
  const shortages = [...build.shortages, ...(mateBuild?.ok ? mateBuild.shortages : [])];
  if (shortages.length > 0) {
    const detail = shortages
      .map((s) => `${s.name}: need ${s.needed}, have ${s.available}`)
      .join("; ");
    return NextResponse.json(
      { error: `Insufficient stock to accept: ${detail}`, shortages },
      { status: 409 },
    );
  }

  const authorized = !row.payment_intent_id
    ? null
    : isAnchor(row)
      ? pairAuthorized(companion ? [row, companion] : [row])
      : row.authorized_amount != null
        ? Number(row.authorized_amount)
        : null;
  const totals = resultOrderTotals(
    { row, build },
    mate && mateBuild?.ok ? { row: mate, build: mateBuild } : null,
  );
  const { finalAmount, memberIds } = totals;
  const plan = planCapture(finalAmount, authorized ?? 0);
  let topUpPaid = 0;
  let topUpPaymentIntentId: string | null = null;

  if (plan.kind === "top_up") {
    if (!topupSessionId && row.topup_payment_intent_id && row.topup_paid_at) {
      const stripe = getStripe();
      const intent = await stripe.paymentIntents.retrieve(row.topup_payment_intent_id);
      const paidMajor = (intent.amount_received ?? 0) / 100;
      if (intent.status === "succeeded" && paidMajor + 0.001 >= plan.topUp) {
        topUpPaid = paidMajor;
        topUpPaymentIntentId = row.topup_payment_intent_id;
      }
    }

    if (!topupSessionId && !topUpPaymentIntentId) {
      if (!row.customer_email || !row.access_token) {
        return NextResponse.json(
          { error: "Top-up requires customer email and access token" },
          { status: 400 },
        );
      }
      const statusPath = `/results/${id}?token=${row.access_token}`;
      const topUp = {
        amount: plan.topUp,
        currency: row.currency ?? "SGD",
        customerEmail: checkoutEmail(row),
        resultId: id,
        holdCapture: plan.holdCapture,
        successUrl: `${origin}${statusPath}&topup_session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${origin}${statusPath}`,
      };
      const paramsHash = createHash("sha256").update(JSON.stringify(topUp)).digest("hex");
      let checkout;
      try {
        checkout = await createTopUpCheckout({ ...topUp, idempotencyKey: `result-topup-${id}-${paramsHash}` });
      } catch (e) {
        console.error("Balance payment checkout failed", id, e);
        return NextResponse.json(
          { error: errorTextWithoutStripeRequestId(e, "We couldn't open the payment page. Please try again.") },
          { status: 502 },
        );
      }
      return NextResponse.json({
        needsTopUp: true,
        topUpAmount: plan.topUp,
        authorizedAmount: authorized,
        finalAmount,
        checkoutUrl: checkout.url,
        sessionId: checkout.sessionId,
      });
    }

    if (topupSessionId) {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(topupSessionId);
      if (session.metadata?.result_id !== id || session.metadata?.purpose !== "result_topup") {
        return NextResponse.json({ error: "Top-up session does not match this Result" }, { status: 400 });
      }
      if (session.payment_status !== "paid") {
        return NextResponse.json({ error: "Top-up payment is not complete" }, { status: 400 });
      }
      const paidMajor = (session.amount_total ?? 0) / 100;
      if (paidMajor + 0.001 < plan.topUp) {
        return NextResponse.json(
          { error: `Top-up amount too low: paid ${paidMajor}, need ${plan.topUp}` },
          { status: 400 },
        );
      }
      topUpPaid = paidMajor;
      topUpPaymentIntentId =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : (session.payment_intent?.id ?? null);
    }
  }

  if (isAnchor(row)) {
    const paidBalance =
      topUpPaid > 0 ||
      (row.topup_payment_intent_id != null && row.topup_paid_at != null);
    const settles =
      plan.kind === "top_up" && Math.round(topUpPaid * 100) === Math.round(plan.topUp * 100);
    if (paidBalance && !settles) {
      return NextResponse.json(
        {
          error: "Your order changed after you paid. Our team will settle it with you.",
          code: "paid_mismatch",
        },
        { status: 409 },
      );
    }
  }

  const { data: claimed, error: claimErr } = await admin
    .from("mp_config_responses")
    .update({ status: acceptLife.status })
    .eq("id", id)
    .eq("status", "assigned")
    .is("order_id", null)
    .select("id");
  if (claimErr) return NextResponse.json({ error: claimErr.message }, { status: 500 });
  if (!claimed?.length) {
    const { data: current } = await admin
      .from("mp_config_responses")
      .select("status, order_id")
      .eq("id", id)
      .maybeSingle();
    if (current?.order_id) {
      return NextResponse.json({ ok: true, status: current.status, orderId: current.order_id });
    }
    return NextResponse.json(
      { error: "This Result is already being accepted or has changed. Reload and try again." },
      { status: 409 },
    );
  }
  // ponytail: no staleness takeover. A request that dies outright keeps the claim: a takeover cannot
  // tell "died before the Order insert" from "died after it". Once money may be taken (a capture, a
  // Balance payment, a capture whose outcome is unknown) any failure keeps the claim, so the Result
  // waits in To do for Finish this Order (finish-order route). Upgrade: a claim stamped with its request.
  const releaseClaim = async () => {
    const { error } = await admin
      .from("mp_config_responses")
      .update({ status: "assigned" })
      .in("id", memberIds)
      .eq("status", "accepted")
      .is("order_id", null);
    if (error) console.error("Failed to release accept claim", id, error);
  };

  if (mate) {
    const { data: mateClaimed, error: mateClaimErr } = await admin
      .from("mp_config_responses")
      .update({ status: acceptLife.status })
      .eq("id", mate.id as string)
      .eq("status", "assigned")
      .is("order_id", null)
      .select("id");
    if (mateClaimErr || !mateClaimed?.length) {
      await releaseClaim();
      return NextResponse.json(
        { error: "Your Mbolster changed while accepting. Reload and try again." },
        { status: 409 },
      );
    }
  }

  const holdCaptureAmount = plan.kind === "capture" ? plan.amount : plan.holdCapture;

  let moneyMayBeTaken = topUpPaid > 0;
  if (topUpPaymentIntentId && !row.topup_payment_intent_id) {
    const { error: stampErr } = await admin
      .from("mp_config_responses")
      .update({ topup_payment_intent_id: topUpPaymentIntentId, topup_paid_at: new Date().toISOString() })
      .eq("id", id)
      .is("topup_payment_intent_id", null);
    if (stampErr) console.error("Balance payment not stamped on the Result", id, stampErr);
  }
  if (holdCaptureAmount > 0 && row.payment_intent_id) {
    const stripe = getStripe();
    let captureSent = false;
    try {
      const intent = await stripe.paymentIntents.retrieve(row.payment_intent_id);
      if (intent.status !== "succeeded") {
        captureSent = true;
        await captureHold(row.payment_intent_id, holdCaptureAmount);
        moneyMayBeTaken = true;
      } else if (
        typeof intent.amount_received === "number" &&
        intent.amount_received !== Math.round(holdCaptureAmount * 100)
      ) {
        return NextResponse.json(
          {
            error: "Payment was already taken for a different total. Our team will settle it with you.",
            code: "capture_mismatch",
          },
          { status: 409 },
        );
      } else {
        moneyMayBeTaken = true;
      }
    } catch (e) {
      if (captureSent && !moneyMayBeTaken) {
        try {
          moneyMayBeTaken = (await stripe.paymentIntents.retrieve(row.payment_intent_id)).status === "succeeded";
        } catch {
          moneyMayBeTaken = true;
        }
      }
      if (!moneyMayBeTaken) await releaseClaim();
      const message = errorTextWithoutStripeRequestId(e, "Capture failed");
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }
  const releaseUnlessPaid = async () => {
    if (!moneyMayBeTaken) await releaseClaim();
  };

  const captureLife = transitionResult(
    {
      status: "accepted",
      filling_template_id: row.filling_template_id,
      payment_intent_id: row.payment_intent_id,
      balance_paid: topUpPaid > 0,
    },
    { action: "capture" },
  );
  if (!captureLife.ok) {
    await releaseUnlessPaid();
    return NextResponse.json({ error: captureLife.error }, { status: 500 });
  }

  const created = await createResultOrder(admin, {
    totals,
    settlement: settleResult({
      holdCaptureAmount,
      holdIntentId: row.payment_intent_id,
      topUpPaid,
      topUpIntentId: topUpPaymentIntentId,
    }),
    finishedBy: null,
  });

  if (!created.ok) {
    if (created.reason === "taken") {
      return NextResponse.json(
        { error: "This Result is already being finished. Reload and try again.", orderId: created.orderId },
        { status: 409 },
      );
    }
    if (created.rolledBack) await releaseUnlessPaid();
    if (moneyMayBeTaken) console.error("Accept failed after the payment was taken; Result left accepted", id, created.error);
    return NextResponse.json({ error: created.error }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    status: captureLife.status,
    orderId: created.order.id,
    orderNumber: created.order.order_number,
    capturedHold: holdCaptureAmount,
    topUpPaid,
    finalAmount,
  });
}
