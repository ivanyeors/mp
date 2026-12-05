import type { UploadOutcome, UploadedImage } from "./upload-image";

export const MAX_UPLOADING = 3;

export type UploadStatus = "hashing" | "uploading" | "done" | "duplicate" | "failed";

export type UploadItem = {
  id: string;
  file: File;
  name: string;
  folderId: string | null;
  previewUrl: string | null;
  status: UploadStatus;
  hashed: boolean;
  sha256: string | null;
  progress: number;
  allowDuplicate: boolean;
  asset: UploadedImage | null;
  usedExisting: boolean;
  error: string | null;
};

export type NewUpload = { id: string; file: File; folderId: string | null; previewUrl?: string | null };

const FINISHED: ReadonlySet<UploadStatus> = new Set(["done", "duplicate", "failed"]);

export const isFinished = (item: Pick<UploadItem, "status">) => FINISHED.has(item.status);

const update = (items: UploadItem[], id: string, change: (item: UploadItem) => UploadItem | null) => {
  let changed = false;
  const next = items.map((item) => {
    if (item.id !== id) return item;
    const updated = change(item);
    if (!updated || updated === item) return item;
    changed = true;
    return updated;
  });
  return changed ? next : items;
};

export function enqueue(items: UploadItem[], uploads: NewUpload[]): UploadItem[] {
  return [
    ...items,
    ...uploads.map(
      ({ id, file, folderId, previewUrl = null }): UploadItem => ({
        id,
        file,
        name: file.name,
        folderId,
        previewUrl,
        status: "hashing",
        hashed: false,
        sha256: null,
        progress: 0,
        allowDuplicate: false,
        asset: null,
        usedExisting: false,
        error: null,
      }),
    ),
  ];
}

export function nextToHash(items: UploadItem[]): UploadItem | null {
  return items.find((item) => item.status === "hashing" && !item.hashed) ?? null;
}

export function markHashed(items: UploadItem[], id: string, sha256: string | null): UploadItem[] {
  return update(items, id, (item) => (item.status === "hashing" ? { ...item, hashed: true, sha256 } : null));
}

export function startUploads(items: UploadItem[]): { items: UploadItem[]; started: UploadItem[] } {
  let free = MAX_UPLOADING - items.filter((item) => item.status === "uploading").length;
  const started: UploadItem[] = [];
  const next = items.map((item) => {
    if (free <= 0 || item.status !== "hashing" || !item.hashed) return item;
    free -= 1;
    const uploading = { ...item, status: "uploading" as const, progress: 0 };
    started.push(uploading);
    return uploading;
  });
  return { items: started.length ? next : items, started };
}

export function setProgress(items: UploadItem[], id: string, fraction: number): UploadItem[] {
  const progress = Math.min(1, Math.max(0, fraction));
  return update(items, id, (item) =>
    item.status === "uploading" && Math.round(item.progress * 100) !== Math.round(progress * 100)
      ? { ...item, progress }
      : null,
  );
}

export function settle(items: UploadItem[], id: string, outcome: UploadOutcome): UploadItem[] {
  return update(items, id, (item) => {
    if (item.status !== "uploading") return null;
    if (outcome.kind === "uploaded") return { ...item, status: "done", progress: 1, asset: outcome.asset, error: null };
    if (outcome.kind === "duplicate") return { ...item, status: "duplicate", asset: outcome.existing, error: null };
    return { ...item, status: "failed", error: outcome.error };
  });
}

export function retry(items: UploadItem[], id: string): UploadItem[] {
  return update(items, id, (item) =>
    item.status === "failed"
      ? { ...item, status: "hashing", hashed: false, sha256: null, progress: 0, error: null }
      : null,
  );
}

export function uploadAnyway(items: UploadItem[], id: string): UploadItem[] {
  return update(items, id, (item) =>
    item.status === "duplicate"
      ? { ...item, status: "hashing", allowDuplicate: true, asset: null, progress: 0, error: null }
      : null,
  );
}

export function keepExisting(items: UploadItem[], id: string): UploadItem[] {
  return update(items, id, (item) =>
    item.status === "duplicate" && item.asset ? { ...item, status: "done", usedExisting: true } : null,
  );
}

export function dismiss(items: UploadItem[], id: string): UploadItem[] {
  const next = items.filter((item) => item.id !== id || !isFinished(item));
  return next.length === items.length ? items : next;
}

export function clearFinished(items: UploadItem[]): UploadItem[] {
  const next = items.filter((item) => !isFinished(item));
  return next.length === items.length ? items : next;
}

export type QueueCounts = Record<UploadStatus, number> & {
  total: number;
  uploaded: number;
  alreadyInLibrary: number;
};

export function queueCounts(items: readonly UploadItem[]): QueueCounts {
  const counts: QueueCounts = { hashing: 0, uploading: 0, done: 0, duplicate: 0, failed: 0, total: items.length, uploaded: 0, alreadyInLibrary: 0 };
  for (const item of items) {
    counts[item.status] += 1;
    if (item.status === "done" && !item.usedExisting) counts.uploaded += 1;
    if (item.status === "duplicate" || item.usedExisting) counts.alreadyInLibrary += 1;
  }
  return counts;
}

export function queueHeading(items: readonly UploadItem[]): string {
  const counts = queueCounts(items);
  if (counts.hashing + counts.uploading > 0) {
    const finished = counts.done + counts.duplicate + counts.failed;
    return `Uploading · ${finished} of ${counts.total} finished`;
  }
  const parts = [
    counts.uploaded > 0 ? `${counts.uploaded} uploaded` : null,
    counts.alreadyInLibrary > 0 ? `${counts.alreadyInLibrary} already in library` : null,
    counts.failed > 0 ? `${counts.failed} failed` : null,
  ];
  return parts.filter(Boolean).join(" · ") || "Nothing uploaded";
}

export function splitImages<F extends Pick<File, "type">>(files: readonly F[]): { images: F[]; skipped: number } {
  const images = files.filter((file) => file.type.startsWith("image/"));
  return { images, skipped: files.length - images.length };
}

export function notImagesMessage(skipped: number): string {
  return skipped === 1
    ? "1 file wasn't an image, so it wasn't added."
    : `${skipped} files weren't images, so they weren't added.`;
}

export function duplicateMessage(item: Pick<UploadItem, "asset">): string {
  return item.asset ? `Already in the library as "${item.asset.name}"` : "Already in the library";
}
