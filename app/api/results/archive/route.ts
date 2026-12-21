import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { IN_CHUNK, selectAllIn } from "@/lib/supabase/select-all";
import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { resultStage } from "@/lib/results/result-stage";
import { archiveRefusal } from "@/lib/results/archive";
import { withPairedBuild } from "@/lib/results/staff-work-vocabulary";

export const runtime = "nodejs";

const BodySchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(500),
  archived: z.boolean(),
});

type ResultRow = {
  id: string;
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  created_at: string | null;
  order_id: string | null;
  topup_paid_at: string | null;
  authorized_amount: number | null;
  product_type: string | null;
  paired_build_id: string | null;
  archived_at: string | null;
};

type OrderRow = { id: string; status: string | null; delivered_at: string | null; needs_attention: boolean | null };

export async function POST(req: NextRequest) {
  const denied = await requireAdmin("results-edit");
  if (denied) return denied;

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const ids = [...new Set(parsed.data.ids)];
  const { archived } = parsed.data;

  const admin = supabaseAdmin();
  let rows: ResultRow[];
  let orders: OrderRow[];
  try {
    rows = await selectAllIn(ids, (chunk) =>
      admin
        .from("mp_config_responses")
        .select("id, status, source, payment_intent_id, created_at, order_id, topup_paid_at, authorized_amount, product_type, paired_build_id, archived_at")
        .in("id", chunk)
        .order("id"),
    );
    const orderIds = rows.map((r) => r.order_id).filter((id): id is string => Boolean(id));
    orders = archived
      ? await selectAllIn(orderIds, (chunk) =>
          admin.from("orders").select("id, status, delivered_at, needs_attention").in("id", chunk).order("id"),
        )
      : [];
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't load the results." }, { status: 500 });
  }
  if (rows.length !== ids.length) {
    return NextResponse.json({ error: "Some of these results no longer exist. Refresh and try again." }, { status: 404 });
  }

  if (archived) {
    const orderById = new Map(orders.map((o) => [o.id, o]));
    const now = new Date();
    for (const r of rows) {
      const order = r.order_id ? orderById.get(r.order_id) ?? null : null;
      const refusal = archiveRefusal({ row: r, ...resultStage({ ...r, order }, now) });
      if (refusal) {
        const which = ids.length === 1 ? "this result" : `result ${r.id}`;
        return NextResponse.json({ error: `Can't archive ${which}. ${refusal}`, id: r.id }, { status: 409 });
      }
    }
  }

  const archivedAt = archived ? new Date().toISOString() : null;
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { error } = await admin
      .from("mp_config_responses")
      .update({ archived_at: archivedAt })
      .in("id", ids.slice(i, i + IN_CHUNK));
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const actor = await getAdminContext();
  await Promise.all(
    rows.map((r) =>
      recordAdminAction({
        actor,
        action: archived ? "result.archive" : "result.unarchive",
        entityType: "mp_config_response",
        entityId: r.id,
        before: { archived_at: r.archived_at },
        after: withPairedBuild({ archived_at: archivedAt }, r.paired_build_id),
      }),
    ),
  );

  return NextResponse.json({ ok: true, archivedAt });
}
