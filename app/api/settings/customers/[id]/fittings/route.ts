import { NextResponse } from "next/server";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { supabaseAdmin } from "@/lib/supabase/server";
import { customerExists, readStaffFitting, recordedBy } from "./staff-record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!(await customerExists(id))) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const read = await readStaffFitting(req);
  if (!read.ok) return read.response;

  const { data, error } = await supabaseAdmin()
    .from("customer_fittings")
    .insert({
      customer_id: id,
      source: "staff",
      created_customer: false,
      ...read.columns,
      ...(await recordedBy(ctx)),
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Could not save the fitting." }, { status: 500 });

  await recordAdminAction({
    actor: ctx,
    action: "customer_fitting.record",
    entityType: "customer",
    entityId: id,
    after: { fitting_id: data.id, ...read.columns },
  });

  return NextResponse.json({ ok: true, fittingId: data.id });
}
