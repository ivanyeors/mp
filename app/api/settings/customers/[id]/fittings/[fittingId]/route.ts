import { NextResponse } from "next/server";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { staffFittingOf } from "@/lib/fitting-import/records";
import { supabaseAdmin } from "@/lib/supabase/server";
import { UUID, customerExists, readStaffFitting } from "../staff-record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; fittingId: string }> };

const NOT_STAFF_RECORDED = "Only a fitting Staff recorded here can be changed.";

async function staffRecorded(id: string, fittingId: string): Promise<boolean> {
  return UUID.test(fittingId) && (await customerExists(id)) && (await staffFittingOf(id, fittingId)) !== null;
}

export async function PUT(req: Request, { params }: Params) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, fittingId } = await params;
  if (!(await staffRecorded(id, fittingId))) return NextResponse.json({ error: NOT_STAFF_RECORDED }, { status: 404 });

  const read = await readStaffFitting(req);
  if (!read.ok) return read.response;

  const { error } = await supabaseAdmin()
    .from("customer_fittings")
    .update(read.columns)
    .eq("id", fittingId)
    .eq("customer_id", id)
    .eq("source", "staff");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordAdminAction({
    actor: ctx,
    action: "customer_fitting.update",
    entityType: "customer",
    entityId: id,
    after: { fitting_id: fittingId, ...read.columns },
  });

  return NextResponse.json({ ok: true, fittingId });
}

export async function DELETE(_req: Request, { params }: Params) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, fittingId } = await params;
  if (!(await staffRecorded(id, fittingId))) return NextResponse.json({ error: NOT_STAFF_RECORDED }, { status: 404 });

  const { data: before, error } = await supabaseAdmin()
    .from("customer_fittings")
    .delete()
    .eq("id", fittingId)
    .eq("customer_id", id)
    .eq("source", "staff")
    .select(
      "fitted_at, shoulder_length_in, neck_to_back_in, head_to_back_in, neck_length_in, gender, age_group, blood_pressure, bed_firmness, ear_discomfort_side_sleep, acid_reflux, uses_bolster, sleep_symptoms, sleeper_type, notes",
    )
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordAdminAction({
    actor: ctx,
    action: "customer_fitting.delete",
    entityType: "customer",
    entityId: id,
    before: { fitting_id: fittingId, ...(before ?? {}) },
  });

  return NextResponse.json({ ok: true });
}
