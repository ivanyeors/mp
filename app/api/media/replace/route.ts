import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { getMediaAsset } from "@/lib/media-assets";
import { runReplaceEverywhere, type ReplaceInput } from "@/lib/media/replace";
import { invalidateReplaceEverywhereCaches } from "@/lib/media/replace-caches";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const denied = await requireAdmin("media-edit");
  if (denied) return denied;

  try {
    const body = await req.json();
    const { oldUrl, newUrl, oldAssetId, newAssetId } = body as {
      oldUrl?: string;
      newUrl?: string;
      oldAssetId?: string | null;
      newAssetId?: string | null;
    };

    const ids =
      typeof oldAssetId === "string" && UUID.test(oldAssetId) && typeof newAssetId === "string" && UUID.test(newAssetId)
        ? { oldAssetId, newAssetId }
        : null;
    const urls = typeof oldUrl === "string" && oldUrl && typeof newUrl === "string" && newUrl ? { oldUrl, newUrl } : null;
    if (!urls && !ids) {
      return NextResponse.json({ error: "Send 'oldUrl' and 'newUrl', or 'oldAssetId' and 'newAssetId'" }, { status: 400 });
    }
    if ((!urls || urls.oldUrl === urls.newUrl) && (!ids || ids.oldAssetId === ids.newAssetId)) {
      return NextResponse.json({ error: "The old and new file are the same" }, { status: 400 });
    }
    if (ids) {
      const [from, to] = await Promise.all([getMediaAsset(ids.oldAssetId), getMediaAsset(ids.newAssetId)]);
      if (!from || !to) {
        return NextResponse.json({ error: "That file is no longer in the library. Reload and try again." }, { status: 400 });
      }
      if (from.kind !== to.kind) {
        return NextResponse.json({ error: `Choose another ${from.kind === "pdf" ? "PDF" : from.kind} to replace it with.` }, { status: 400 });
      }
      if (urls && (urls.oldUrl !== from.hosted_url || urls.newUrl !== to.hosted_url)) {
        return NextResponse.json({ error: "Those files have changed since the page loaded. Reload and try again." }, { status: 400 });
      }
    }

    const input: ReplaceInput = {
      oldUrl: urls?.oldUrl ?? "",
      newUrl: urls?.newUrl ?? "",
      oldAssetId: ids?.oldAssetId ?? null,
      newAssetId: ids?.newAssetId ?? null,
    };

    const summary = await runReplaceEverywhere(input).finally(invalidateReplaceEverywhereCaches);
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 },
    );
  }
}
