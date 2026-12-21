import { NextResponse } from "next/server";
import { requireAdminContext, type AdminContext } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { PERMISSION_REFUSAL } from "@/lib/auth/refusal";
import { planUnlink, preview, unlinkResult } from "@/lib/results/customer-unlink";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function staff(): Promise<AdminContext | NextResponse> {
  let ctx: AdminContext;
  try {
    ctx = await requireAdminContext("results-edit");
  } catch (denied) {
    if (denied instanceof NextResponse) return denied;
    throw denied;
  }
  return hasPermission(ctx, "customers-edit") ? ctx : NextResponse.json({ error: PERMISSION_REFUSAL }, { status: 403 });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await staff();
  if (ctx instanceof NextResponse) return ctx;
  const { id } = await params;
  const plan = await planUnlink(supabaseAdmin(), id);
  if (!plan.ok) return NextResponse.json({ error: plan.error }, { status: plan.status });
  return NextResponse.json({ ok: true, ...preview(plan) });
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await staff();
  if (ctx instanceof NextResponse) return ctx;
  const { id } = await params;
  const { status, body } = await unlinkResult(supabaseAdmin(), ctx, id);
  return NextResponse.json(body, { status });
}
