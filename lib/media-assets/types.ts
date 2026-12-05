export const MEDIA_ASSET_KINDS = ["image", "video", "pdf", "link"] as const;
export type MediaAssetKind = (typeof MEDIA_ASSET_KINDS)[number];

export type MediaFolder = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type MediaAsset = {
  id: string;
  kind: MediaAssetKind;
  name: string;
  alt_text: string | null;
  hosted_url: string | null;
  drive_file_id: string | null;
  drive_url: string | null;
  mime_type: string | null;
  byte_size: number | null;
  width: number | null;
  height: number | null;
  folder_id: string | null;
  tags: string[];
  content_sha256: string | null;
  dhash: string | null;
  fingerprinted_at: string | null;
  imported_at: string | null;
  last_used_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateMediaAssetInput = {
  kind: MediaAssetKind;
  name: string;
  alt_text?: string | null;
  hosted_url?: string | null;
  drive_file_id?: string | null;
  drive_url?: string | null;
  mime_type?: string | null;
  byte_size?: number | null;
  width?: number | null;
  height?: number | null;
  content_sha256?: string | null;
  dhash?: string | null;
  fingerprinted_at?: string | null;
  imported_at?: string | null;
  created_by?: string | null;
};

export type UpdateMediaAssetInput = {
  name?: string;
  alt_text?: string | null;
  folder_id?: string | null;
  tags?: string[];
};

export type CreateMediaFolderInput = { name: string };
export type UpdateMediaFolderInput = { name: string };

const SHA256_HEX = /^[0-9a-f]{64}$/;
const DHASH_HEX = /^[0-9a-f]{16}$/;

export function isContentSha256(value: unknown): value is string {
  return typeof value === "string" && SHA256_HEX.test(value);
}

export function parseContentSha256(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const hex = value.trim().toLowerCase();
  return isContentSha256(hex) ? hex : null;
}

export function isDhash(value: unknown): value is string {
  return typeof value === "string" && DHASH_HEX.test(value);
}

export function isMediaAssetKind(value: unknown): value is MediaAssetKind {
  return typeof value === "string" && (MEDIA_ASSET_KINDS as readonly string[]).includes(value);
}

export function validateCreateMediaAsset(input: CreateMediaAssetInput): string | null {
  if (!isMediaAssetKind(input.kind)) return "Invalid kind";
  const name = input.name?.trim();
  if (!name) return "Name is required";
  if (input.kind === "image" && !input.hosted_url?.trim()) {
    return "Image assets require hosted_url";
  }
  if ((input.kind === "video" || input.kind === "pdf") && !input.drive_url?.trim() && !input.drive_file_id?.trim()) {
    return "Video/PDF assets require Drive provenance";
  }
  if (input.content_sha256 != null && !isContentSha256(input.content_sha256)) {
    return "Invalid content_sha256";
  }
  if (input.dhash != null && !isDhash(input.dhash)) return "Invalid dhash";
  if (input.fingerprinted_at != null && Number.isNaN(Date.parse(input.fingerprinted_at))) {
    return "Invalid fingerprinted_at";
  }
  return null;
}

export function normalizeTags(tags: unknown): string[] | null {
  if (!Array.isArray(tags)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of tags) {
    if (typeof t !== "string") return null;
    const v = t.trim().toLowerCase();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export function validateUpdateMediaAsset(input: UpdateMediaAssetInput): string | null {
  if (input.name !== undefined && !input.name.trim()) return "Name cannot be empty";
  if (
    input.name === undefined &&
    input.alt_text === undefined &&
    input.folder_id === undefined &&
    input.tags === undefined
  ) {
    return "No fields to update";
  }
  if (input.folder_id !== undefined && input.folder_id !== null && !input.folder_id.trim()) {
    return "Invalid folder_id";
  }
  if (input.tags !== undefined && normalizeTags(input.tags) === null) {
    return "Invalid tags";
  }
  return null;
}

export function validateCreateMediaFolder(input: CreateMediaFolderInput): string | null {
  if (!input.name?.trim()) return "Name is required";
  return null;
}

export function validateUpdateMediaFolder(input: UpdateMediaFolderInput): string | null {
  if (!input.name?.trim()) return "Name cannot be empty";
  return null;
}

export function matchesFolderFilter(
  folderId: string | null | undefined,
  opts?: { folder_id?: string; unfiled?: boolean },
): boolean {
  if (opts?.unfiled) return folderId == null;
  if (opts?.folder_id) return folderId === opts.folder_id;
  return true;
}

export function matchesKindFilter(
  kind: string,
  kindFilter?: string | null,
): boolean {
  if (!kindFilter || kindFilter === "all") return true;
  return kind === kindFilter;
}

export function matchesTagFilter(
  tags: string[] | null | undefined,
  tag?: string | null,
): boolean {
  if (!tag?.trim()) return true;
  return (tags ?? []).includes(tag.trim().toLowerCase());
}

export function displayNameFromStoragePath(path: string): string {
  const base = path.split("/").pop() ?? path;
  return base;
}

export function planBucketBackfill(
  existingHostedUrls: Iterable<string>,
  bucketFiles: Array<{ name: string; url: string; created_at?: string; metadata?: { mimetype?: string; size?: number } | null }>,
): { toInsert: CreateMediaAssetInput[]; skipped: number } {
  const known = new Set(
    [...existingHostedUrls].filter((u) => typeof u === "string" && u.length > 0),
  );
  const toInsert: CreateMediaAssetInput[] = [];
  let skipped = 0;

  for (const file of bucketFiles) {
    if (!file.name || file.name === ".emptyFolderPlaceholder") {
      skipped++;
      continue;
    }
    if (!file.url || known.has(file.url)) {
      skipped++;
      continue;
    }
    known.add(file.url);
    toInsert.push({
      kind: "image",
      name: displayNameFromStoragePath(file.name),
      hosted_url: file.url,
      mime_type: file.metadata?.mimetype ?? null,
      byte_size: file.metadata?.size ?? null,
    });
  }

  return { toInsert, skipped };
}
