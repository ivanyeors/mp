import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { loadCustomerBolster } from "@/lib/customer-pillow/bolster";
import { BOLSTER_TEMPLATE_KEYS } from "@/lib/filling-templates/keys";
import { actingProfile } from "@/lib/staff/working-as";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LinkSchema = z.object({
  length: z.enum(BOLSTER_TEMPLATE_KEYS),
  fillingTemplateId: z.number().int().positive().nullable(),
});

async function bolsterResponse(customerId: string) {
  const loaded = await loadCustomerBolster(supabaseAdmin(), customerId);
  if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: 500 });
  return NextResponse.json({ ok: true, bolster: loaded.bolster });
}

async function customerExists(id: string): Promise<boolean> {
  const { data } = await supabaseAdmin().from("customers").select("id").eq("id", id).maybeSingle();
  return Boolean(data);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!UUID.test(id) || !(await customerExists(id))) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const parsed = LinkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a length and a Filling Template." }, { status: 400 });
  const { length, fillingTemplateId } = parsed.data;

  const admin = supabaseAdmin();
  if (fillingTemplateId !== null) {
    const { data: tpl, error } = await admin
      .from("bom_templates")
      .select("id, role, kind, is_active")
      .eq("id", fillingTemplateId)
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!tpl || tpl.role !== "filling" || tpl.kind !== "bolster" || !tpl.is_active) {
      return NextResponse.json({ error: "That Filling Template is not an active Mbolster template." }, { status: 400 });
    }
  }

  const { data: before } = await admin
    .from("customer_bolsters")
    .select("bolster_length, filling_template_id")
    .eq("customer_id", id)
    .maybeSingle();

  const { error } = await admin.from("customer_bolsters").upsert(
    {
      customer_id: id,
      bolster_length: length,
      filling_template_id: fillingTemplateId,
      linked_by_user_id: ctx.userId,
      linked_by_profile_id: (await actingProfile(ctx.memberId))?.id ?? null,
      linked_at: new Date().toISOString(),
    },
    { onConflict: "customer_id" },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordAdminAction({
    actor: ctx,
    action: "customer_bolster.link",
    entityType: "customer",
    entityId: id,
    before: before ?? null,
    after: { bolster_length: length, filling_template_id: fillingTemplateId },
  });

  return bolsterResponse(id);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!UUID.test(id) || !(await customerExists(id))) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const { data: before, error } = await supabaseAdmin()
    .from("customer_bolsters")
    .delete()
    .eq("customer_id", id)
    .select("bolster_length, filling_template_id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (before) {
    await recordAdminAction({
      actor: ctx,
      action: "customer_bolster.unlink",
      entityType: "customer",
      entityId: id,
      before,
    });
  }

  return bolsterResponse(id);
}
