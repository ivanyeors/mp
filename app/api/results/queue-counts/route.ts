import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { loadQueueCounts } from "@/lib/results/admin/queue-counts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAdmin("results");
  if (denied) return denied;

  const result = await loadQueueCounts();
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 500 });
  return NextResponse.json({ ok: true, counts: result.counts });
}
