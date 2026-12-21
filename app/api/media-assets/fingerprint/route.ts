import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { scanFingerprints } from "@/lib/media-assets/fingerprint-scan";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST() {
  const denied = await requireAdmin("media-edit");
  if (denied) return denied;

  try {
    return NextResponse.json({ ok: true, ...(await scanFingerprints()) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Fingerprint scan failed" },
      { status: 500 },
    );
  }
}
