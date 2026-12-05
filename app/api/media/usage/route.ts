import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { listMediaAssets } from "@/lib/media-assets";
import { buildUsageIndex } from "@/lib/media/image-usages";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const denied = await requireAdmin("media");
  if (denied) return denied;

  try {
    const { searchParams } = new URL(req.url);
    const filterUrl = searchParams.get("url");

    const assets = await listMediaAssets();
    const refs = assets.map((a) => ({ id: a.id, hosted_url: a.hosted_url }));
    const { byUrl, byAssetId } = await buildUsageIndex(refs);

    if (filterUrl) {
      return NextResponse.json({
        ok: true,
        usages: { [filterUrl]: byUrl[filterUrl] ?? [] },
      });
    }

    return NextResponse.json({ ok: true, usages: byUrl, byAssetId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 },
    );
  }
}
