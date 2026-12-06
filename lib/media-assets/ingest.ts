import { supabaseAdmin } from "@/lib/supabase/server";
import { createMediaAsset, type MediaAsset } from "@/lib/media-assets";
import { optimizeImageForWeb, optimizedStorageName } from "@/lib/media-assets/optimize";
import { dhashOrNull, sha256Hex } from "@/lib/media-assets/fingerprint";

export type IngestImageResult = {
  asset: MediaAsset;
  storagePath: string;
};

export async function ingestImageAsset(opts: {
  bytes: Buffer;
  originalName?: string;
  altText?: string | null;
  createdBy?: string | null;
  folderId?: string | null;
  drive_file_id?: string | null;
  drive_url?: string | null;
  imported_at?: string | null;
  contentSha256?: string | null;
}): Promise<IngestImageResult> {
  const optimized = await optimizeImageForWeb(opts.bytes);
  const dhash = await dhashOrNull(optimized.buffer);
  const storagePath = optimizedStorageName(opts.originalName);
  const admin = supabaseAdmin();

  const { error: uploadError } = await admin.storage
    .from("media")
    .upload(storagePath, optimized.buffer, {
      contentType: optimized.mimeType,
      cacheControl: "31536000",
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message);

  const { data: pub } = admin.storage.from("media").getPublicUrl(storagePath);
  try {
    const asset = await createMediaAsset({
      kind: "image",
      name: opts.originalName?.trim() || storagePath,
      alt_text: opts.altText ?? null,
      hosted_url: pub.publicUrl,
      drive_file_id: opts.drive_file_id ?? null,
      drive_url: opts.drive_url ?? null,
      mime_type: optimized.mimeType,
      byte_size: optimized.byteSize,
      width: optimized.width,
      height: optimized.height,
      content_sha256: opts.contentSha256 ?? sha256Hex(opts.bytes),
      dhash,
      fingerprinted_at: new Date().toISOString(),
      imported_at: opts.imported_at ?? null,
      created_by: opts.createdBy ?? null,
      folder_id: opts.folderId ?? null,
    });
    return { asset, storagePath };
  } catch (err) {
    await removeStoredObject(storagePath).catch(() => undefined);
    throw err;
  }
}

export async function hostPreviewImage(opts: {
  bytes: Buffer;
  originalName?: string;
}): Promise<{ publicUrl: string; storagePath: string }> {
  // ponytail: 800px cap for thumbs; bump if library grid goes retina-heavy
  const optimized = await optimizeImageForWeb(opts.bytes, { longEdgeCap: 800 });
  const storagePath = optimizedStorageName(
    opts.originalName ? `${opts.originalName}-preview` : "preview",
  );
  const admin = supabaseAdmin();

  const { error: uploadError } = await admin.storage
    .from("media")
    .upload(storagePath, optimized.buffer, {
      contentType: optimized.mimeType,
      cacheControl: "31536000",
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message);

  const { data: pub } = admin.storage.from("media").getPublicUrl(storagePath);
  return { publicUrl: pub.publicUrl, storagePath };
}

export async function storeImageAtNewPath(opts: {
  bytes: Buffer;
  originalName?: string;
}): Promise<{
  publicUrl: string;
  storagePath: string;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  dhash: string | null;
}> {
  const optimized = await optimizeImageForWeb(opts.bytes);
  const dhash = await dhashOrNull(optimized.buffer);
  const storagePath = optimizedStorageName(opts.originalName);
  const admin = supabaseAdmin();

  const { error: uploadError } = await admin.storage
    .from("media")
    .upload(storagePath, optimized.buffer, {
      contentType: optimized.mimeType,
      cacheControl: "31536000",
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message);

  const { data: pub } = admin.storage.from("media").getPublicUrl(storagePath);
  return {
    publicUrl: pub.publicUrl,
    storagePath,
    mimeType: optimized.mimeType,
    byteSize: optimized.byteSize,
    width: optimized.width,
    height: optimized.height,
    dhash,
  };
}

export async function removeStoredObject(storagePath: string): Promise<void> {
  const { error } = await supabaseAdmin().storage.from("media").remove([storagePath]);
  if (error) throw new Error(error.message);
}

export function storagePathFromHostedUrl(hostedUrl: string): string | null {
  const path = hostedUrl.split("/").pop()?.split("?")[0];
  return path || null;
}
