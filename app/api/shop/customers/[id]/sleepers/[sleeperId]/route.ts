import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { SleeperName, sleeperRemovalRefusal } from "@/lib/customer-pillow/staff";
import { customerExists, ownSleeper, sleeperTies, staffPeopleResponse, UNIQUE_VIOLATION } from "@/lib/customer-pillow/staff-server";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RenameSchema = z.object({ name: SleeperName }).strict();

const FOREIGN_KEY_VIOLATION = "23503";

type Params = { params: Promise<{ id: string; sleeperId: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, sleeperId } = await params;
  const admin = supabaseAdmin();
  if (!(await customerExists(admin, id))) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  const own = await ownSleeper(admin, id, sleeperId);
  if (!own.ok) return NextResponse.json({ error: own.error }, { status: own.status });

  const parsed = RenameSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Type a name." }, { status: 400 });
  const { name } = parsed.data;

  const { data: others, error: readErr } = await admin.from("customer_sleepers").select("id, name").eq("customer_id", id);
  if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });
  const taken = ((others ?? []) as { id: string; name: string }[]).some(
    (s) => String(s.id) !== own.sleeper.id && s.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (taken) return NextResponse.json({ error: `${name} is already a name on this account.` }, { status: 409 });

  const { error } = await admin.from("customer_sleepers").update({ name }).eq("id", own.sleeper.id).eq("customer_id", id);
  if (error?.code === UNIQUE_VIOLATION) {
    return NextResponse.json({ error: `${name} is already a name on this account.` }, { status: 409 });
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordAdminAction({
    actor: ctx,
    action: "customer_sleeper.rename",
    entityType: "customer",
    entityId: id,
    before: { sleeper_id: own.sleeper.id, name: own.sleeper.name },
    after: { sleeper_id: own.sleeper.id, name },
  });
  return staffPeopleResponse(id, own.sleeper.id);
}

export async function DELETE(_req: Request, { params }: Params) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, sleeperId } = await params;
  const admin = supabaseAdmin();
  if (!(await customerExists(admin, id))) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  const own = await ownSleeper(admin, id, sleeperId);
  if (!own.ok) return NextResponse.json({ error: own.error }, { status: own.status });

  const tied = await sleeperTies(admin, id, own.sleeper.id);
  if (!tied.ok) return NextResponse.json({ error: tied.error }, { status: tied.status });
  const refusal = sleeperRemovalRefusal(own.sleeper.name, tied.ties);
  if (refusal) return NextResponse.json({ error: refusal, ties: tied.ties }, { status: 409 });

  for (const r of tied.returned) {
    const clearing = admin
      .from("order_item_sleepers")
      .delete()
      .eq("order_item_id", r.order_item_id)
      .eq("unit", r.unit)
      .eq("sleeper_id", own.sleeper.id);
    const { error: clearErr } = await (tied.pointsColumn ? clearing.is("points_ledger_id", null) : clearing);
    if (clearErr) return NextResponse.json({ error: clearErr.message }, { status: 500 });
  }

  const { error } = await admin.from("customer_sleepers").delete().eq("id", own.sleeper.id).eq("customer_id", id);
  if (error?.code === FOREIGN_KEY_VIOLATION) {
    return NextResponse.json(
      { error: `${own.sleeper.name} is still on record against a pillow or bolster, so the name cannot be removed. Rename it instead.` },
      { status: 409 },
    );
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await recordAdminAction({
    actor: ctx,
    action: "customer_sleeper.remove",
    entityType: "customer",
    entityId: id,
    before: {
      sleeper_id: own.sleeper.id,
      name: own.sleeper.name,
      returned_units_cleared: tied.returned.map((r) => ({ order_item_id: r.order_item_id, unit: r.unit })),
    },
  });
  return staffPeopleResponse(id, null);
}
