import { NextResponse } from "next/server";

import type { AdminContext } from "@/lib/auth/admin";
import { StaffFittingSchema, staffFittingColumns, type StaffFittingColumns } from "@/lib/fitting-import/staff-fitting";
import { actingProfile } from "@/lib/staff/working-as";
import { supabaseAdmin } from "@/lib/supabase/server";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function customerExists(id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const { data } = await supabaseAdmin().from("customers").select("id").eq("id", id).maybeSingle();
  return Boolean(data);
}

export async function readStaffFitting(
  req: Request,
): Promise<{ ok: true; columns: StaffFittingColumns } | { ok: false; response: NextResponse }> {
  const parsed = StaffFittingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return { ok: false, response: NextResponse.json({ error: "Check the fitting's answers and try again." }, { status: 400 }) };
  }
  const read = staffFittingColumns(parsed.data);
  if (!read.ok) return { ok: false, response: NextResponse.json({ error: read.error }, { status: 400 }) };
  return { ok: true, columns: read.columns };
}

export async function recordedBy(ctx: AdminContext) {
  const profile = await actingProfile(ctx.memberId);
  return {
    serviced_by: profile?.name ?? ctx.email,
    serviced_by_staff_id: profile?.id ?? null,
    recorded_by_user_id: ctx.userId,
  };
}
