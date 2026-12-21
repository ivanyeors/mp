import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { hasPermission } from "@/lib/auth/permissions";
import { recordResultWork } from "@/lib/results/staff-work-record";
import { quotePaidInStore, recordPaidInStore } from "@/lib/staff-orders/dropped-paid-in-store";
import { PaidHowSchema } from "@/lib/staff-orders/shared";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BodySchema = z.object({
  studioId: z.string().trim().min(1, "Pick the studio it was collected at").max(64),
  paid: PaidHowSchema,
  sendReceipt: z.boolean(),
  total: z.number().finite().nonnegative(),
});

async function staff() {
  const denied = await requireAdmin("results-edit");
  if (denied) return { denied };
  const ctx = await getAdminContext();
  if (!ctx) return { denied: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!hasPermission(ctx, "orders-edit")) {
    return { denied: NextResponse.json({ error: "Recording a payment needs the Orders permission." }, { status: 403 }) };
  }
  return { ctx };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await staff();
  if (who.denied) return who.denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Customisation not found" }, { status: 404 });

  const quote = await quotePaidInStore(supabaseAdmin(), id).catch((err: unknown) => ({
    ok: false as const,
    status: 500,
    error: err instanceof Error ? err.message : "Could not price this customisation",
  }));
  if (!quote.ok) return NextResponse.json({ error: quote.error, ...("orderId" in quote ? { orderId: quote.orderId } : {}) }, { status: quote.status });
  return NextResponse.json(quote);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await staff();
  if (who.denied) return who.denied;
  const { ctx } = who;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Customisation not found" }, { status: 404 });

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Say how it was paid" }, { status: 400 });
  }
  const input = parsed.data;
  const actor = { userId: ctx.userId, email: ctx.email };

  const outcome = await recordPaidInStore(supabaseAdmin(), id, input, actor).catch((err: unknown) => ({
    ok: false as const,
    status: 500,
    error: err instanceof Error ? err.message : "Could not record the payment",
  }));

  const orderNumber = outcome.ok ? outcome.orderNumber : "orderNumber" in outcome ? outcome.orderNumber : undefined;
  const orderId = "orderId" in outcome ? outcome.orderId : undefined;
  if (orderId && orderNumber) {
    await recordAdminAction({
      actor: { ...actor, memberId: ctx.memberId },
      action: "order.staff_create_from_result",
      entityType: "order",
      entityId: orderId,
      before: null,
      after: {
        order_number: orderNumber,
        result_ids: "resultIds" in outcome ? outcome.resultIds : [id],
        total: "total" in outcome ? outcome.total : null,
        pay: "dropped_in_store",
        studio_id: input.studioId,
      },
    });
    await recordResultWork({
      ctx,
      resultIds: "resultIds" in outcome && outcome.resultIds ? outcome.resultIds : [id],
      action: outcome.ok ? "result.paid_in_store" : "result.pay_in_store_made",
      after: {
        order_id: orderId,
        order_number: orderNumber,
        pay: "dropped_in_store",
        marked_paid: outcome.ok,
        paid: input.paid.kind,
        studio_id: input.studioId,
      },
    });
  }
  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.error, ...(orderId ? { orderId } : {}), ...(orderNumber ? { orderNumber } : {}) },
      { status: outcome.status },
    );
  }

  await recordAdminAction({
    actor: { ...actor, memberId: ctx.memberId },
    action: "order.mark_paid",
    entityType: "order",
    entityId: outcome.orderId,
    before: { paid_at: null },
    after: {
      paid_at: outcome.paidAt,
      paid: input.paid,
      dated_by: input.paid.kind === "outside" ? "result_created" : "stripe",
      receipt_emailed: input.sendReceipt,
      warnings: outcome.warnings,
    },
  });

  return NextResponse.json({
    ok: true,
    orderId: outcome.orderId,
    orderNumber: outcome.orderNumber,
    total: outcome.total,
    paidAt: outcome.paidAt,
    method: outcome.method,
    resultIds: outcome.resultIds,
    warnings: outcome.warnings,
  });
}
