import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { loadDuplicateGroups } from "@/lib/media-assets/duplicates";

export const runtime = "nodejs";

export async function GET() {
  const denied = await requireAdmin("media");
  if (denied) return denied;

  try {
    return NextResponse.json({ ok: true, ...(await loadDuplicateGroups()) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to find duplicates" },
      { status: 500 },
    );
  }
}
