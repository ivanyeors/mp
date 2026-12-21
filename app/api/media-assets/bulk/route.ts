import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { BulkRequestError, bulkMediaAssets } from "@/lib/media-assets/bulk";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const denied = await requireAdmin("media-edit");
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send a JSON body" }, { status: 400 });
  }

  try {
    return NextResponse.json({ ok: true, ...(await bulkMediaAssets(body)) });
  } catch (err) {
    if (err instanceof BulkRequestError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bulk action failed" },
      { status: 500 },
    );
  }
}
