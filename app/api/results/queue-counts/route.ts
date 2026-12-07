import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { resultStage } from "@/lib/results/result-stage";
import { isArchived } from "@/lib/results/archive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAdmin("results");
  if (denied) return denied;

  const admin = supabaseAdmin();

  const { data: rows, error } = await admin
    .from("mp_config_responses")
    .select(
      "id, status, source, payment_intent_id, created_at, order_id, topup_paid_at, authorized_amount, archived_at"
    )
    .in("status", ["held", "assigned", "accepted"]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const orderIds = (rows ?? []).map((r) => r.order_id).filter(Boolean) as string[];
  const attentionByOrder = new Map<string, boolean>();
  if (orderIds.length > 0) {
    const { data: orders } = await admin
      .from("orders")
      .select("id, needs_attention")
      .in("id", orderIds);
    for (const o of orders ?? []) attentionByOrder.set(o.id, Boolean(o.needs_attention));
  }

  const now = new Date();
  let needsAssign = 0;
  let stuck = 0;
  for (const r of rows ?? []) {
    const staged = resultStage(
      {
        status: r.status,
        source: r.source,
        payment_intent_id: r.payment_intent_id,
        created_at: r.created_at,
        order_id: r.order_id,
        topup_paid_at: r.topup_paid_at,
        authorized_amount: r.authorized_amount,
        order: r.order_id
          ? {
              status: null,
              delivered_at: null,
              needs_attention: attentionByOrder.get(r.order_id) ?? false,
            }
          : null,
      },
      now,
    );
    if (isArchived({ row: r, ...staged })) continue;
    if (staged.stage === "stuck") stuck += 1;
    else if (staged.stage === "needs_assign") needsAssign += 1;
  }

  return NextResponse.json({ ok: true, needsAssign, stuck });
}
