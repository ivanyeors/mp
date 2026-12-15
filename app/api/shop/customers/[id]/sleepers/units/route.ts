import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { PersonPick } from "@/lib/customer-pillow/staff";
import { customerExists, dropCreatedSleeper, resolvePerson, staffPeopleResponse } from "@/lib/customer-pillow/staff-server";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UnitSchema = z
  .object({
    orderItemId: z.guid(),
    unit: z.number().int().min(1),
    person: PersonPick,
  })
  .strict();

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const admin = supabaseAdmin();
  if (!(await customerExists(admin, id))) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const parsed = UnitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose the pillow or bolster and a name." }, { status: 400 });
  const { orderItemId, unit } = parsed.data;

  const { data: line, error: lineErr } = await admin
    .from("customer_purchase_lines")
    .select("order_item_id, product_type")
    .eq("customer_id", id)
    .eq("order_item_id", orderItemId)
    .in("product_type", ["pillow", "bolster"])
    .maybeSingle();
  if (lineErr) return NextResponse.json({ error: lineErr.message }, { status: 500 });
  if (!line) return NextResponse.json({ error: "That pillow or bolster is not on this customer's orders." }, { status: 404 });

  const { data: item, error: itemErr } = await admin
    .from("order_items")
    .select("id, quantity, returned_quantity")
    .eq("id", orderItemId)
    .maybeSingle();
  if (itemErr) return NextResponse.json({ error: itemErr.message }, { status: 500 });
  const kept = Number(item?.quantity ?? 0) - Number(item?.returned_quantity ?? 0);
  if (unit > kept) return NextResponse.json({ error: "That unit was returned or is not on the order." }, { status: 400 });

  const person = await resolvePerson(admin, id, parsed.data.person, ctx);
  if (!person.ok) return NextResponse.json({ error: person.error }, { status: person.status });

  const { data: before } = await admin
    .from("order_item_sleepers")
    .select("sleeper_id, answered_by, removed_at")
    .eq("order_item_id", orderItemId)
    .eq("unit", unit)
    .maybeSingle();

  const { error } = await admin.from("order_item_sleepers").upsert(
    {
      order_item_id: orderItemId,
      unit,
      sleeper_id: person.sleeperId,
      answered_by: "staff",
      answered_at: new Date().toISOString(),
      removed_at: null,
    },
    { onConflict: "order_item_id,unit" },
  );
  if (error) {
    await dropCreatedSleeper(admin, id, person, ctx);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await recordAdminAction({
    actor: ctx,
    action: "order_item_sleeper.set",
    entityType: "customer",
    entityId: id,
    before: before ? { order_item_id: orderItemId, unit, ...before } : null,
    after: { order_item_id: orderItemId, unit, sleeper_id: person.sleeperId, answered_by: "staff" },
  });
  return staffPeopleResponse(id, person.sleeperId);
}
