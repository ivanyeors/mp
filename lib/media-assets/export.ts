import { zipSync } from "fflate";
import { toCsv } from "@/lib/csv";
import type { MediaAsset } from "./types";

// ponytail: the zip is built in memory, so 300 hosted images is the ceiling a
// browser tab holds comfortably. Upgrade: a streaming zip written to disk.
export const MAX_ZIP_FILES = 300;
const ZIP_FETCH_CONCURRENCY = 4;
export const DRIVE_LINK_SKIP_REASON = "Drive link: in the CSV, not the zip";

export const MEDIA_CSV_HEADER = [
  "name",
  "kind",
  "url",
  "drive_url",
  "alt_text",
  "folder",
  "tags",
  "width",
  "height",
  "bytes",
  "uses",
  "last_used_at",
  "created_at",
] as const;

export type ExportableAsset = Pick<
  MediaAsset,
  | "id"
  | "kind"
  | "name"
  | "alt_text"
  | "hosted_url"
  | "drive_url"
  | "mime_type"
  | "byte_size"
  | "width"
  | "height"
  | "folder_id"
  | "tags"
  | "last_used_at"
  | "created_at"
>;

const UTF8_BOM = "﻿";
const SPREADSHEET_FORMULA_START = /^[=+\-@\t\r]/;

function spreadsheetSafe(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return SPREADSHEET_FORMULA_START.test(text) ? `'${text}` : text;
}

export function hostedFileUrl(asset: Pick<MediaAsset, "kind" | "hosted_url">): string | null {
  return asset.kind === "video" || asset.kind === "pdf" ? null : asset.hosted_url;
}

export function assetsToCsv(
  assets: ExportableAsset[],
  lookups: {
    usageCount: (assetId: string) => number | null;
    folderName: (folderId: string) => string | undefined;
  },
): string {
  const rows = assets.map((asset) =>
    [
      asset.name,
      asset.kind,
      hostedFileUrl(asset),
      asset.drive_url,
      asset.alt_text,
      asset.folder_id ? lookups.folderName(asset.folder_id) : null,
      asset.tags.join("|"),
      asset.width,
      asset.height,
      asset.byte_size,
      lookups.usageCount(asset.id),
      asset.last_used_at,
      asset.created_at,
    ].map(spreadsheetSafe),
  );
  return UTF8_BOM + toCsv(MEDIA_CSV_HEADER, rows);
}

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/webp": ".webp",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "image/svg+xml": ".svg",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "application/pdf": ".pdf",
};
const MEDIA_EXTENSION = /\.(webp|jpe?g|png|gif|avif|svg|heic|heif|tiff?|bmp|mp4|mov|webm|pdf)$/i;

export function zipEntryNames(assets: Pick<MediaAsset, "name" | "mime_type">[]): string[] {
  const taken = new Set<string>();
  return assets.map((asset) => {
    const clean = asset.name.replace(/[/\\]/g, "").trim();
    const ownExtension = clean.match(MEDIA_EXTENSION)?.[0] ?? "";
    const extension = EXTENSION_BY_MIME[asset.mime_type ?? ""] ?? ownExtension;
    const base = clean.slice(0, clean.length - ownExtension.length).trim() || "file";
    let name = `${base}${extension}`;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${n})${extension}`;
    taken.add(name.toLowerCase());
    return name;
  });
}

export type ZipEntry = { name: string; bytes: Uint8Array };
export type ZipSkip = { asset: ExportableAsset; reason: string };
export type ZipFetch = (url: string) => Promise<Pick<Response, "ok" | "status" | "arrayBuffer">>;

export function buildZip(entries: ZipEntry[]): Uint8Array {
  return zipSync(Object.fromEntries(entries.map((e) => [e.name, e.bytes])), { level: 0 });
}

async function downloadEntry(
  asset: ExportableAsset,
  name: string,
  fetchFn: ZipFetch,
): Promise<ZipEntry | ZipSkip> {
  if (!asset.hosted_url) return { asset, reason: "No hosted file" };
  try {
    const res = await fetchFn(asset.hosted_url);
    if (!res.ok) return { asset, reason: `Download failed (${res.status})` };
    return { name, bytes: new Uint8Array(await res.arrayBuffer()) };
  } catch {
    return { asset, reason: "Download failed" };
  }
}

export async function collectZipEntries(
  assets: ExportableAsset[],
  fetchFn: ZipFetch,
  onProgress: (done: number, total: number) => void = () => {},
): Promise<{ entries: ZipEntry[]; skipped: ZipSkip[] }> {
  if (assets.length > MAX_ZIP_FILES) {
    throw new Error(`A zip holds at most ${MAX_ZIP_FILES} files. Select ${MAX_ZIP_FILES} or fewer.`);
  }
  const images = assets.filter((a) => a.kind === "image");
  const skipped: ZipSkip[] = assets
    .filter((a) => a.kind !== "image")
    .map((asset) => ({ asset, reason: DRIVE_LINK_SKIP_REASON }));

  const names = zipEntryNames(images);
  const outcomes: (ZipEntry | ZipSkip)[] = new Array(images.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < images.length) {
      const i = next++;
      outcomes[i] = await downloadEntry(images[i], names[i], fetchFn);
      onProgress(++done, images.length);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(ZIP_FETCH_CONCURRENCY, images.length) }, worker),
  );

  const entries: ZipEntry[] = [];
  for (const outcome of outcomes) {
    if ("bytes" in outcome) entries.push(outcome);
    else skipped.push(outcome);
  }
  return { entries, skipped };
}
