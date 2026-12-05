import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
    findMediaAssetByContentSha256,
    listMediaAssets,
    parseContentSha256,
} from "@/lib/media-assets";
import { ingestImageAsset } from "@/lib/media-assets/ingest";
import { sha256Hex } from "@/lib/media-assets/fingerprint";

export const runtime = "nodejs";

export async function GET() {
    const denied = await requireAdmin("media");
    if (denied) return denied;

    try {
        const assets = await listMediaAssets();
        if (assets.length > 0) {
            const files = assets
                .filter((a) => a.hosted_url)
                .map((a) => ({
                    id: a.id,
                    name: a.name,
                    url: a.hosted_url!,
                    created_at: a.created_at,
                }));
            return NextResponse.json({ ok: true, files });
        }
    } catch {}

    const admin = supabaseAdmin();
    const { data, error } = await admin.storage.from("media").list("", {
        sortBy: { column: "created_at", order: "desc" },
    });

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const files = data
        .filter((file) => file.name !== ".emptyFolderPlaceholder")
        .map((file) => {
            const { data: publicUrlData } = admin.storage.from("media").getPublicUrl(file.name);
            return {
                ...file,
                url: publicUrlData.publicUrl,
            };
        });

    return NextResponse.json({ ok: true, files });
}

export async function POST(req: Request) {
    const denied = await requireAdmin("media");
    if (denied) return denied;

    try {
        const formData = await req.formData();
        const file = formData.get("file");

        if (!(file instanceof File)) {
            return NextResponse.json({ error: "No file provided" }, { status: 400 });
        }
        if (!file.type.startsWith("image/")) {
            return NextResponse.json({ error: "Only image uploads are supported" }, { status: 400 });
        }

        const claimedSha256 = formData.get("content_sha256");
        const givenSha256 = claimedSha256 ? parseContentSha256(claimedSha256) : null;
        if (claimedSha256 && !givenSha256) {
            return NextResponse.json(
                { error: "content_sha256 must be 64 hexadecimal characters" },
                { status: 400 },
            );
        }

        const bytes = Buffer.from(await file.arrayBuffer());
        const contentSha256 = givenSha256 ?? sha256Hex(bytes);

        if (formData.get("allow_duplicate") !== "1") {
            const duplicate = await findMediaAssetByContentSha256(contentSha256);
            if (duplicate) {
                return NextResponse.json(
                    {
                        error: `This file is already in the Media Library as "${duplicate.name}".`,
                        duplicate,
                    },
                    { status: 409 },
                );
            }
        }

        const { asset, storagePath } = await ingestImageAsset({
            bytes,
            originalName: file.name,
            contentSha256,
        });

        return NextResponse.json({
            ok: true,
            file: {
                name: storagePath,
                url: asset.hosted_url,
                id: asset.id,
            },
            asset,
        });
    } catch (err) {
        return NextResponse.json(
            { error: err instanceof Error ? err.message : "Unknown error" },
            { status: 500 },
        );
    }
}
