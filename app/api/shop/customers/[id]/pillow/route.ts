import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { PersonPick } from "@/lib/customer-pillow/staff";
import { customerExists, dropCreatedSleeper, ownSleeper, resolvePerson, staffPeopleResponse } from "@/lib/customer-pillow/staff-server";
import { PILLOW_TEMPLATE_KEYS } from "@/lib/filling-templates/keys";
import { actingProfile } from "@/lib/staff/working-as";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LinkSchema = z.object({
  size: z.enum(PILLOW_TEMPLATE_KEYS),
  fillingTemplateId: z.number().int().positive().nullable(),
  person: PersonPick.optional(),
});

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const admin = supabaseAdmin();
  if (!(await customerExists(admin, id))) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const parsed = LinkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a name, a size and a Filling Template." }, { status: 400 });
  const { size, fillingTemplateId } = parsed.data;

  if (fillingTemplateId !== null) {
    const { data: tpl, error } = await admin
      .from("bom_templates")
      .select("id, role, kind, is_active")
      .eq("id", fillingTemplateId)
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!tpl || tpl.role !== "filling" || tpl.kind !== "pillow" || !tpl.is_active) {
      return NextResponse.json({ error: "That Filling Template is not an active pillow template." }, { status: 400 });
    }
  }

  const person = await resolvePerson(admin, id, parsed.data.person, ctx);
  if (!person.ok) return NextResponse.json({ error: person.error }, { status: person.status });
  const { sleeperId } = person;

  const existing = admin
    .from("customer_pillows")
    .select("pillow_size, filling_template_id, filling_placements")
    .eq("customer_id", id);
  const { data: before } = await (sleeperId === null ? existing.is("sleeper_id", null) : existing.eq("sleeper_id", sleeperId)).maybeSingle();

  const { error } = await admin.from("customer_pillows").upsert(
    {
      customer_id: id,
      sleeper_id: sleeperId,
      pillow_size: size,
      filling_template_id: fillingTemplateId,
      filling_placements: null,
      linked_by_user_id: ctx.userId,
      linked_by_profile_id: (await actingProfile(ctx.memberId))?.id ?? null,
      linked_at: new Date().toISOString(),
    },
    { onConflict: "customer_id,sleeper_id" },
  );
  if (error) {
    await dropCreatedSleeper(admin, id, person, ctx);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAdminAction({
    actor: ctx,
    action: "customer_pillow.link",
    entityType: "customer",
    entityId: id,
    before: before ?? null,
    after: { sleeper_id: sleeperId, pillow_size: size, filling_template_id: fillingTemplateId },
  });

  return staffPeopleResponse(id, sleeperId);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const admin = supabaseAdmin();
  if (!(await customerExists(admin, id))) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const asked = new URL(req.url).searchParams.get("sleeper");
  let sleeperId: string | null = null;
  if (asked) {
    const own = await ownSleeper(admin, id, asked);
    if (!own.ok) return NextResponse.json({ error: own.error }, { status: own.status });
    sleeperId = own.sleeper.id;
  }

  const removing = admin.from("customer_pillows").delete().eq("customer_id", id);
  const { data: before, error } = await (sleeperId === null ? removing.is("sleeper_id", null) : removing.eq("sleeper_id", sleeperId))
    .select("pillow_size, filling_template_id, filling_placements")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (before) {
    await recordAdminAction({
      actor: ctx,
      action: "customer_pillow.unlink",
      entityType: "customer",
      entityId: id,
      before: { sleeper_id: sleeperId, ...before },
    });
  }

  return staffPeopleResponse(id, sleeperId);
}
