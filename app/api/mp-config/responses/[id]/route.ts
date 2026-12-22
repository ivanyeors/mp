import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import {
  cascadeEnding,
  companionLockReason,
  loadEndingPlan,
  notifyCompanionRemoved,
} from "@/lib/results/pair-ending";
import { getPublicOrigin } from "@/lib/site-url";
import { releaseHold } from "@/lib/authorization-hold";
import {
  loadMpConfigResponseDetail,
  toOwnerResultPayload,
} from "@/lib/results/admin/response-detail";
import { requireResultAccess } from "@/lib/results/access";
import { isAwaitingCard } from "@/lib/results/awaiting-card";
import { recordResultWork } from "@/lib/results/staff-work-record";
import { withPairedBuild } from "@/lib/results/staff-work-vocabulary";

export const runtime = "nodejs";

const ParamsSchema = z.object({ id: z.string().uuid() });

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const parsedParams = ParamsSchema.safeParse({ id });
  if (!parsedParams.success) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: authRow, error: authErr } = await admin
    .from("mp_config_responses")
    .select("access_token, customer_id, customer_email, status, order_id")
    .eq("id", parsedParams.data.id)
    .maybeSingle();
  if (authErr) return NextResponse.json({ error: authErr.message }, { status: 500 });
  if (!authRow) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const token = new URL(req.url).searchParams.get("token");
  const access = await requireResultAccess(authRow, token);
  if (!access.ok) return access.response;

  const result = await loadMpConfigResponseDetail(parsedParams.data.id);
  if (result.status !== 200) return NextResponse.json(result.body, { status: result.status });

  const payload = access.mode === "staff" ? result.body : toOwnerResultPayload(result.body);
  const stored = result.body.response;
  const awaiting_card = isAwaitingCard({
    status: typeof stored.status === "string" ? stored.status : null,
    payment_intent_id: typeof stored.payment_intent_id === "string" ? stored.payment_intent_id : null,
    authorized_amount:
      typeof stored.authorized_amount === "number" || typeof stored.authorized_amount === "string"
        ? stored.authorized_amount
        : null,
  });
  return NextResponse.json(
    {
      ...payload,
      response: {
        ...payload.response,
        awaiting_card,
        awaiting_payment: authRow.status === "awaiting_payment",
        waiting_order_id: authRow.status === "awaiting_payment" ? authRow.order_id : null,
      },
    },
    { status: 200 },
  );
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("results-edit");
  if (denied) return denied;

  const { id } = await ctx.params;
  const parsedParams = ParamsSchema.safeParse({ id });
  if (!parsedParams.success) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const admin = supabaseAdmin();

  const { data: row } = await admin
    .from("mp_config_responses")
    .select(
      "id, payment_intent_id, status, order_id, paired_build_id, authorized_amount, customer_email, access_token, currency",
    )
    .eq("id", parsedParams.data.id)
    .maybeSingle();
  if (row?.status === "awaiting_payment" && row.order_id) {
    return NextResponse.json(
      {
        error:
          "This Result is awaiting payment on its Order, so it can't be deleted. Cancel the Order first, or take the payment.",
        code: "awaiting_payment",
      },
      { status: 409 },
    );
  }
  const locked = row ? await companionLockReason(admin, row) : null;
  if (locked) return NextResponse.json({ error: locked, code: "pair_paid" }, { status: 409 });
  const plan = row ? await loadEndingPlan(admin, row) : null;

  if (row?.order_id) {
    return NextResponse.json(
      { error: "This Result has an Order. Delete is blocked — cancel the Order instead." },
      { status: 400 },
    );
  }

  if (row?.payment_intent_id && row.status !== "captured" && plan?.releaseHold) {
    try {
      await releaseHold(row.payment_intent_id);
    } catch (e) {
      return NextResponse.json(
        {
          error: `Could not release the payment hold: ${
            e instanceof Error ? e.message : "unknown error"
          }. Cancel the Result instead.`,
        },
        { status: 502 },
      );
    }
  }

  const { error } = await admin.from("mp_config_responses").delete().eq("id", parsedParams.data.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const pairedCancelled = plan && (await cascadeEnding(admin, plan, "cancelled")) ? plan.cascadeTo : null;
  if (plan && row) {
    await notifyCompanionRemoved(admin, { companion: row, partner: plan.partner, origin: getPublicOrigin(req) });
  }

  const actor = await getAdminContext();
  await recordAdminAction({
    actor,
    action: "result.delete",
    entityType: "mp_config_response",
    entityId: parsedParams.data.id,
    before: { status: row?.status ?? null, payment_intent_id: row?.payment_intent_id ?? null },
    after: withPairedBuild(undefined, row?.paired_build_id),
  });
  await recordResultWork({
    ctx: actor,
    resultIds: [pairedCancelled],
    action: "result.cancel",
    before: { status: plan?.partner?.status ?? null },
    after: { status: "cancelled", paired_with: parsedParams.data.id, because: "result.delete" },
    pairedBuildId: row?.paired_build_id ?? null,
  });

  return NextResponse.json({ ok: true });
}
