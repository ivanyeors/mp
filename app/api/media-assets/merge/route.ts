import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { invalidateTag } from "@/lib/cache/invalidate";
import { MergeRequestError, mergeMediaAssets } from "@/lib/media-assets/merge";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  const denied = await requireAdmin("media");
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const { results } = await mergeMediaAssets(body);
    invalidateTag("site-settings");
    invalidateTag("locations");
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    if (err instanceof MergeRequestError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Merge failed" },
      { status: 500 },
    );
  }
}
