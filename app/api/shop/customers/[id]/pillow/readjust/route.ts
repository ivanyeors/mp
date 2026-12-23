import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { lookupPlacementKinds } from "@/lib/bom-sanitizer";
import { placementRows } from "@/lib/customer-pillow/bought";
import { customerExists, ownSleeper, staffPeopleResponse } from "@/lib/customer-pillow/staff-server";
import { PILLOW_TEMPLATE_KEYS } from "@/lib/filling-templates/keys";
import {
  MAX_LAYERS_PER_CELL,
  MAX_OFFSET_MM,
  MAX_PIECES_PER_CELL,
  SECTIONS,
  SUB_SECTIONS,
  fingerprintPlacements,
  pillowPlacementsToRows,
  placedItemIds,
  rowsToPillowPlacements,
  validatePillowPlacements,
  type PillowPlacementRow,
} from "@/lib/spatial-fillings";
import { PLACEABLE_ITEMS_OR } from "@/lib/spatial-fillings/filling-groups";
import { actingProfile } from "@/lib/staff/working-as";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ReadjustSchema = z.object({
  sleeperId: z.string().nullable().optional(),
  size: z.enum(PILLOW_TEMPLATE_KEYS),
  fillingTemplateId: z.number().int().positive().nullable(),
  placements: z
    .array(
      z.object({
        section: z.string(),
        sub_section: z.string(),
        slot: z.number().int(),
        item_id: z.number().int().positive(),
        row_index: z.number().int().min(0).max(MAX_LAYERS_PER_CELL - 1).nullable().optional(),
        insert_order: z.number().int().min(1).nullable().optional(),
        offset_x_mm: z.number().int().min(-MAX_OFFSET_MM).max(MAX_OFFSET_MM).nullable().optional(),
        offset_y_mm: z.number().int().min(-MAX_OFFSET_MM).max(MAX_OFFSET_MM).nullable().optional(),
        made_of_item_id: z.number().int().positive().nullable().optional(),
      }),
    )
    .max(SECTIONS.length * SUB_SECTIONS.length * MAX_PIECES_PER_CELL),
});

export async function GET() {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const { data, error } = await supabaseAdmin()
    .from("items")
    .select("id, name, subtype, size, category")
    .or(PLACEABLE_ITEMS_OR)
    .eq("is_active", true)
    .order("name");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    ok: true,
    items: (data ?? []).map((i) => ({
      id: Number(i.id),
      name: String(i.name),
      subtype: (i.subtype as string | null) ?? null,
      size: (i.size as string | null) ?? null,
      category: String(i.category),
    })),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const admin = supabaseAdmin();
  if (!(await customerExists(admin, id))) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const parsed = ReadjustSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Send the size and the fillings in the pillow." }, { status: 400 });
  const { size } = parsed.data;

  const placements = rowsToPillowPlacements(parsed.data.placements as PillowPlacementRow[]);
  if (placements.length === 0) {
    return NextResponse.json({ error: "Leave at least one filling in the pillow." }, { status: 400 });
  }

  let sleeperId: string | null = null;
  if (parsed.data.sleeperId) {
    const own = await ownSleeper(admin, id, parsed.data.sleeperId);
    if (!own.ok) return NextResponse.json({ error: own.error }, { status: own.status });
    sleeperId = own.sleeper.id;
  }

  const kinds = await lookupPlacementKinds(admin, placedItemIds(parsed.data.placements));
  if (!kinds.ok) return NextResponse.json({ error: kinds.error }, { status: 400 });
  const valid = validatePillowPlacements(placements, kinds.byId, { requireNeckFilling: true });
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });

  let fillingTemplateId: number | null = null;
  if (parsed.data.fillingTemplateId !== null) {
    const { data: tpl, error } = await admin
      .from("bom_templates")
      .select("id, role, kind")
      .eq("id", parsed.data.fillingTemplateId)
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (tpl && tpl.role === "filling" && tpl.kind === "pillow") fillingTemplateId = Number(tpl.id);
  }

  const existing = admin.from("customer_pillows").select("pillow_size, filling_template_id, filling_placements").eq("customer_id", id);
  const { data: before, error: beforeErr } = await (
    sleeperId === null ? existing.is("sleeper_id", null) : existing.eq("sleeper_id", sleeperId)
  ).maybeSingle();
  if (beforeErr) return NextResponse.json({ error: beforeErr.message }, { status: 500 });

  const rows = pillowPlacementsToRows(placements);
  const { error } = await admin.from("customer_pillows").upsert(
    {
      customer_id: id,
      sleeper_id: sleeperId,
      pillow_size: size,
      filling_template_id: fillingTemplateId,
      filling_placements: rows,
      linked_by_user_id: ctx.userId,
      linked_by_profile_id: (await actingProfile(ctx.memberId))?.id ?? null,
      linked_at: new Date().toISOString(),
    },
    { onConflict: "customer_id,sleeper_id" },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordAdminAction({
    actor: ctx,
    action: "customer_pillow.readjust",
    entityType: "customer",
    entityId: id,
    before: before
      ? {
          pillow_size: before.pillow_size,
          filling_template_id: before.filling_template_id,
          filling_placements: before.filling_placements === null ? null : placementRows(before.filling_placements),
        }
      : null,
    after: {
      sleeper_id: sleeperId,
      pillow_size: size,
      filling_template_id: fillingTemplateId,
      pieces: rows.length,
      filling_fingerprint: fingerprintPlacements(placements),
      filling_placements: rows,
    },
  });

  return staffPeopleResponse(id, sleeperId);
}
