import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { countNewOrders, countPaidOrdersNeedingAttention } from "@/lib/ecommerce/admin/orders-attention";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAdmin("orders");
  if (denied) return denied;
  try {
    const [count, newCount] = await Promise.all([countPaidOrdersNeedingAttention(), countNewOrders()]);
    return NextResponse.json({ ok: true, count, new_count: newCount });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not count" }, { status: 500 });
  }
}
