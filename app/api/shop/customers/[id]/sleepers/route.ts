import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth/admin";
import { UUID } from "@/lib/customer-pillow/staff-server";
import { customerDisplayName } from "@/lib/results/result-customer";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;

  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  const admin = supabaseAdmin();
  const [customer, sleepers] = await Promise.all([
    admin.from("customers").select("id, first_name, last_name").eq("id", id).maybeSingle(),
    admin.from("customer_sleepers").select("id, name").eq("customer_id", id).order("name"),
  ]);
  if (customer.error) return NextResponse.json({ error: customer.error.message }, { status: 500 });
  if (sleepers.error) return NextResponse.json({ error: sleepers.error.message }, { status: 500 });
  if (!customer.data) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  return NextResponse.json({
    ok: true,
    holder: customerDisplayName(customer.data as { first_name: string | null; last_name: string | null }),
    sleepers: ((sleepers.data ?? []) as { id: string; name: string }[]).map((s) => ({ id: String(s.id), name: String(s.name) })),
  });
}
