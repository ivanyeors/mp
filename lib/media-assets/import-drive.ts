import type { CreateMediaAssetInput, MediaAsset } from "@/lib/media-assets/types";
import {
  downloadFile,
  downloadThumbnail,
  resolveUrl,
  type DriveFileMeta,
} from "@/lib/media-assets/drive";
import {
  hostPreviewImage,
  ingestImageAsset,
  removeStoredObject,
  storeImageAtNewPath,
  storagePathFromHostedUrl,
  type IngestImageResult,
} from "@/lib/media-assets/ingest";
import { sha256Hex } from "@/lib/media-assets/fingerprint";
import type { ReplaceInput, ReplaceSummary } from "@/lib/media/replace";

export type DriveFileMetaLike = Pick<
  DriveFileMeta,
  "id" | "name" | "mimeType" | "thumbnailLink" | "size" | "webViewLink" | "sha256Checksum" | "isFolder"
>;

export type ImportDriveErrorCode =
  | "unsupported_kind"
  | "invalid_input"
  | "not_found"
  | "not_reimportable";

export class ImportDriveError extends Error {
  constructor(
    public readonly code: ImportDriveErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ImportDriveError";
  }
}

export type ImportDriveResult = {
  asset: MediaAsset;
  existing: boolean;
};

export type ImportDriveDeps = {
  resolveUrl: (pasteUrl: string) => Promise<DriveFileMetaLike>;
  downloadFile: (fileId: string) => Promise<Buffer>;
  downloadThumbnail: (thumbnailLink: string | null | undefined) => Promise<Buffer | null>;
  ingestImageAsset: (opts: {
    bytes: Buffer;
    originalName?: string;
    altText?: string | null;
    createdBy?: string | null;
    drive_file_id?: string | null;
    drive_url?: string | null;
    imported_at?: string | null;
    contentSha256?: string | null;
  }) => Promise<IngestImageResult>;
  hostPreviewImage: (opts: {
    bytes: Buffer;
    originalName?: string;
  }) => Promise<{ publicUrl: string; storagePath: string }>;
  storeImageAtNewPath: (opts: {
    bytes: Buffer;
    originalName?: string;
  }) => Promise<{
    publicUrl: string;
    storagePath: string;
    mimeType: string;
    byteSize: number;
    width: number;
    height: number;
    dhash: string | null;
  }>;
  removeStoredObject: (storagePath: string) => Promise<void>;
  createMediaAsset: (input: CreateMediaAssetInput) => Promise<MediaAsset>;
  getMediaAssetByDriveFileId: (driveFileId: string) => Promise<MediaAsset | null>;
  findMediaAssetByContentSha256: (contentSha256: string) => Promise<MediaAsset | null>;
  recordDriveProvenance: (
    id: string,
    provenance: { drive_file_id: string; drive_url: string },
  ) => Promise<MediaAsset>;
  getMediaAsset: (id: string) => Promise<MediaAsset | null>;
  patchMediaAssetHosted: (
    id: string,
    patch: {
      hosted_url: string;
      mime_type: string;
      byte_size: number;
      width: number;
      height: number;
      content_sha256: string | null;
      dhash: string | null;
      fingerprinted_at: string;
      imported_at: string;
    },
  ) => Promise<MediaAsset>;
  repointUses: (input: ReplaceInput) => Promise<ReplaceSummary>;
  stillShownBy: (url: string) => Promise<string | null>;
};

async function defaultDeps(): Promise<ImportDriveDeps> {
  const registry = await import("@/lib/media-assets");
  const { runReplaceEverywhere } = await import("@/lib/media/replace");
  const { listImageUsages, pastOrdersShowing } = await import("@/lib/media/image-usages");
  return {
    resolveUrl,
    downloadFile,
    downloadThumbnail,
    ingestImageAsset,
    hostPreviewImage,
    storeImageAtNewPath,
    removeStoredObject,
    createMediaAsset: registry.createMediaAsset,
    getMediaAssetByDriveFileId: registry.getMediaAssetByDriveFileId,
    findMediaAssetByContentSha256: registry.findMediaAssetByContentSha256,
    recordDriveProvenance: registry.recordDriveProvenance,
    getMediaAsset: registry.getMediaAsset,
    patchMediaAssetHosted: registry.patchMediaAssetHosted,
    repointUses: runReplaceEverywhere,
    stillShownBy: async (url) => {
      const orders = await pastOrdersShowing(url);
      if (orders > 0) return `${orders} past ${orders === 1 ? "order shows" : "orders show"} it`;
      const uses = await listImageUsages(url);
      if (uses.length > 0) return `${uses.length === 1 ? "1 place still uses" : `${uses.length} places still use`} it`;
      return null;
    },
  };
}

function kindFromMime(mimeType: string): "image" | "video" | "pdf" | null {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType === "application/pdf") return "pdf";
  return null;
}

export async function importFromDrive(
  opts: { url?: string; fileId?: string; name?: string; createdBy?: string | null },
  deps?: ImportDriveDeps,
): Promise<ImportDriveResult> {
  const d = deps ?? (await defaultDeps());
  const paste = opts.url?.trim() || opts.fileId?.trim();
  if (!paste) throw new ImportDriveError("invalid_input", "url or fileId is required");

  const file = await d.resolveUrl(paste);
  if (file.isFolder) {
    throw new ImportDriveError("unsupported_kind", "Folders cannot be imported");
  }

  const existing = await d.getMediaAssetByDriveFileId(file.id);
  if (existing) return { asset: existing, existing: true };

  const kind = kindFromMime(file.mimeType);
  if (!kind) {
    throw new ImportDriveError(
      "unsupported_kind",
      `Unsupported Drive MIME type: ${file.mimeType}`,
    );
  }

  const name = opts.name?.trim() || file.name || file.id;
  const driveUrl = file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`;
  const contentSha256 = file.sha256Checksum ?? null;

  if (contentSha256) {
    const known = await d.findMediaAssetByContentSha256(contentSha256);
    if (known) {
      const asset = known.drive_file_id
        ? known
        : await d.recordDriveProvenance(known.id, { drive_file_id: file.id, drive_url: driveUrl });
      return { asset, existing: true };
    }
  }

  const importedAt = new Date().toISOString();

  if (kind === "image") {
    const bytes = await d.downloadFile(file.id);
    const { asset } = await d.ingestImageAsset({
      bytes,
      originalName: name,
      createdBy: opts.createdBy ?? null,
      drive_file_id: file.id,
      drive_url: driveUrl,
      imported_at: importedAt,
      contentSha256,
    });
    return { asset, existing: false };
  }

  let preview: { publicUrl: string; storagePath: string } | null = null;
  const thumbBytes = await d.downloadThumbnail(file.thumbnailLink);
  if (thumbBytes) {
    try {
      preview = await d.hostPreviewImage({ bytes: thumbBytes, originalName: name });
    } catch {
      // ponytail: thumb host failure is non-fatal; Asset still imports as Drive link
    }
  }

  try {
    const asset = await d.createMediaAsset({
      kind,
      name,
      // ponytail: hosted_url = durable preview thumb for video/PDF; full file stays on Drive
      hosted_url: preview?.publicUrl ?? null,
      drive_file_id: file.id,
      drive_url: driveUrl,
      mime_type: file.mimeType,
      byte_size: file.size,
      content_sha256: contentSha256,
      imported_at: importedAt,
      created_by: opts.createdBy ?? null,
    });
    return { asset, existing: false };
  } catch (err) {
    if (preview) await d.removeStoredObject(preview.storagePath).catch(() => undefined);
    throw err;
  }
}

export type ReimportResult = {
  asset: MediaAsset;
  repointed: ReplaceSummary | null;
  oldFileKept: boolean;
  oldFileKeptReason: string | null;
};

const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err)).replace(/\.$/, "");

async function shownBy(d: ImportDriveDeps, url: string): Promise<string | null> {
  try {
    return await d.stillShownBy(url);
  } catch (err) {
    return `where it is shown couldn't be checked (${reasonOf(err)})`;
  }
}

async function moveUsesBack(
  d: ImportDriveDeps,
  oldUrl: string,
  stored: { publicUrl: string; storagePath: string },
  cause: unknown,
): Promise<Error> {
  const reason = reasonOf(cause);
  try {
    await d.repointUses({ oldUrl: stored.publicUrl, newUrl: oldUrl, oldAssetId: null, newAssetId: null });
  } catch (undo) {
    return new Error(
      `Re-import failed: ${reason}. Moving its uses back to the old file also failed (${reasonOf(undo)}), so both the old and the new file are kept.`,
    );
  }
  const newFileShownBy = await shownBy(d, stored.publicUrl);
  if (newFileShownBy) {
    return new Error(
      `Re-import failed: ${reason}. Uses were moved back to the old file, but the new file was kept because ${newFileShownBy}.`,
    );
  }
  try {
    await d.removeStoredObject(stored.storagePath);
  } catch (removeErr) {
    return new Error(
      `Re-import failed: ${reason}. Every use is back on the old file; the new file couldn't be removed (${reasonOf(removeErr)}).`,
    );
  }
  return new Error(`Re-import failed: ${reason}. Every use is back on the old file.`);
}

export async function reimportImageFromDrive(
  assetId: string,
  deps?: ImportDriveDeps,
): Promise<ReimportResult> {
  const d = deps ?? (await defaultDeps());
  const asset = await d.getMediaAsset(assetId);
  if (!asset) throw new ImportDriveError("not_found", "Asset not found");
  if (asset.kind !== "image" || !asset.drive_file_id) {
    throw new ImportDriveError(
      "not_reimportable",
      "Only image Assets with Drive provenance can be re-imported",
    );
  }

  const bytes = await d.downloadFile(asset.drive_file_id);
  const stored = await d.storeImageAtNewPath({ bytes, originalName: asset.name });
  const oldUrl = asset.hosted_url && asset.hosted_url !== stored.publicUrl ? asset.hosted_url : null;
  const now = new Date().toISOString();

  // ponytail: uses, the row and the files change in separate steps, not one transaction. A failure moves the uses back; if that fails too, both files are kept. Upgrade: one database function that repoints uses and the row together.
  let repointed: ReplaceSummary | null = null;
  let updated: MediaAsset;
  try {
    if (oldUrl) repointed = await d.repointUses({ oldUrl, newUrl: stored.publicUrl, oldAssetId: null, newAssetId: null });
    updated = await d.patchMediaAssetHosted(assetId, {
      hosted_url: stored.publicUrl,
      mime_type: stored.mimeType,
      byte_size: stored.byteSize,
      width: stored.width,
      height: stored.height,
      content_sha256: sha256Hex(bytes),
      dhash: stored.dhash,
      fingerprinted_at: now,
      imported_at: now,
    });
  } catch (err) {
    if (oldUrl) throw await moveUsesBack(d, oldUrl, stored, err);
    await d.removeStoredObject(stored.storagePath).catch(() => undefined);
    throw err;
  }

  if (!oldUrl) return { asset: updated, repointed, oldFileKept: false, oldFileKeptReason: null };

  let keptBecause = await shownBy(d, oldUrl);
  const oldPath = storagePathFromHostedUrl(oldUrl);
  if (!keptBecause && (!oldPath || oldPath === stored.storagePath)) keptBecause = "its storage path couldn't be read";
  if (!keptBecause && oldPath) {
    try {
      await d.removeStoredObject(oldPath);
    } catch (err) {
      keptBecause = `it couldn't be removed (${reasonOf(err)})`;
    }
  }
  return { asset: updated, repointed, oldFileKept: keptBecause !== null, oldFileKeptReason: keptBecause };
}
