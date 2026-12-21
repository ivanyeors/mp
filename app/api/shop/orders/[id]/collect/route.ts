import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { markOrderCollected } from "@/lib/ecommerce/fulfilment";

export const runtime = "nodejs";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("orders-edit");
  if (denied) return denied;

  const { id } = await params;
  const result = await markOrderCollected(supabaseAdmin(), id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  return NextResponse.json({ ok: true, row: result.row });
}
