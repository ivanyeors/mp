import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { PersonPick } from "@/lib/customer-pillow/staff";
import { customerExists, dropCreatedSleeper, resolvePerson, staffPeopleResponse } from "@/lib/customer-pillow/staff-server";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FittingSchema = z.object({ fittingId: z.guid(), person: PersonPick }).strict();

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const admin = supabaseAdmin();
  if (!(await customerExists(admin, id))) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const parsed = FittingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose the fitting and a name." }, { status: 400 });

  const { data: fitting, error: readErr } = await admin
    .from("customer_fittings")
    .select("id, sleeper_id")
    .eq("id", parsed.data.fittingId)
    .eq("customer_id", id)
    .maybeSingle();
  if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });
  if (!fitting) return NextResponse.json({ error: "That fitting is not on this customer's record." }, { status: 404 });

  const person = await resolvePerson(admin, id, parsed.data.person, ctx);
  if (!person.ok) return NextResponse.json({ error: person.error }, { status: person.status });

  const { error } = await admin
    .from("customer_fittings")
    .update({ sleeper_id: person.sleeperId })
    .eq("id", parsed.data.fittingId)
    .eq("customer_id", id);
  if (error) {
    await dropCreatedSleeper(admin, id, person, ctx);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAdminAction({
    actor: ctx,
    action: "customer_fitting.assign",
    entityType: "customer",
    entityId: id,
    before: { fitting_id: fitting.id, sleeper_id: fitting.sleeper_id ?? null },
    after: { fitting_id: fitting.id, sleeper_id: person.sleeperId },
  });
  return staffPeopleResponse(id, person.sleeperId);
}
