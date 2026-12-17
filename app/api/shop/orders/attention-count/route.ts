import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { countPaidOrdersNeedingAttention } from "@/lib/ecommerce/admin/orders-attention";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAdmin("orders");
  if (denied) return denied;
  try {
    return NextResponse.json({ ok: true, count: await countPaidOrdersNeedingAttention() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not count" }, { status: 500 });
  }
}
