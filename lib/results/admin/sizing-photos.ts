import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { photoDriveFromEnv, photoFromDataUrl, type PhotoDrive, type SizingPhotoFile } from "@/lib/results/sizing-photo-drive";

const TABLE = "mp_config_response_photos";

export const SIZING_PHOTO_VIEWS = ["front", "side"] as const;
export type SizingPhotoSlot = (typeof SIZING_PHOTO_VIEWS)[number];

const SERVABLE_TYPES = new Set(["image/webp", "image/jpeg", "image/png", "image/gif"]);

export interface ResultSizingPhoto {
  view: SizingPhotoSlot;
  checked: boolean;
  seenFromBehind: boolean;
  takenAt: string | null;
  uploadedAt: string | null;
  version: string;
}

interface PhotoMetaRow {
  view: string;
  screening_status: string | null;
  screened_view: string | null;
  taken_at: string | null;
  uploaded_at: string | null;
  updated_at: string;
}

const isSlot = (view: string): view is SizingPhotoSlot => (SIZING_PHOTO_VIEWS as readonly string[]).includes(view);

const toPhoto = (row: PhotoMetaRow & { view: SizingPhotoSlot }): ResultSizingPhoto => ({
  view: row.view,
  checked: row.screening_status === "passed",
  seenFromBehind: row.screening_status === "passed" && row.screened_view === "back",
  takenAt: row.taken_at,
  uploadedAt: row.uploaded_at,
  version: row.updated_at,
});

const byView = (a: ResultSizingPhoto, b: ResultSizingPhoto) => SIZING_PHOTO_VIEWS.indexOf(a.view) - SIZING_PHOTO_VIEWS.indexOf(b.view);

export async function loadResultSizingPhotos(admin: SupabaseClient, resultId: string): Promise<ResultSizingPhoto[]> {
  const { data, error } = await admin
    .from(TABLE)
    .select("view,screening_status,screened_view,taken_at,uploaded_at,updated_at")
    .eq("response_id", resultId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as PhotoMetaRow[])
    .filter((row): row is PhotoMetaRow & { view: SizingPhotoSlot } => isSlot(row.view))
    .map(toPhoto)
    .sort(byView);
}

export async function loadSizingPhotosOf(admin: SupabaseClient, resultIds: readonly string[]): Promise<Map<string, ResultSizingPhoto[]>> {
  const byResult = new Map<string, ResultSizingPhoto[]>();
  if (resultIds.length === 0) return byResult;
  const { data, error } = await admin
    .from(TABLE)
    .select("response_id,view,screening_status,screened_view,taken_at,uploaded_at,updated_at")
    .in("response_id", [...resultIds]);
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as (PhotoMetaRow & { response_id: string })[]) {
    if (!isSlot(row.view)) continue;
    byResult.set(row.response_id, [...(byResult.get(row.response_id) ?? []), toPhoto({ ...row, view: row.view })]);
  }
  for (const photos of byResult.values()) photos.sort(byView);
  return byResult;
}

export type ReadSizingPhoto =
  | { ok: true; photo: SizingPhotoFile }
  | { ok: false; reason: "not_found" | "drive_not_connected" | "drive_failed" | "not_an_image"; message?: string };

export async function readResultSizingPhoto(
  admin: SupabaseClient,
  resultId: string,
  view: SizingPhotoSlot,
  { checkedOnly = false, drive = photoDriveFromEnv() }: { checkedOnly?: boolean; drive?: PhotoDrive | null } = {},
): Promise<ReadSizingPhoto> {
  const { data, error } = await admin
    .from(TABLE)
    .select("data_url,drive_file_id,screening_status")
    .eq("response_id", resultId)
    .eq("view", view)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { data_url: string | null; drive_file_id: string | null; screening_status: string | null } | null;
  if (!row || (checkedOnly && row.screening_status !== "passed")) return { ok: false, reason: "not_found" };

  let photo: SizingPhotoFile | null;
  if (row.data_url) {
    photo = photoFromDataUrl(row.data_url);
  } else if (!row.drive_file_id) {
    return { ok: false, reason: "not_found" };
  } else if (!drive) {
    return { ok: false, reason: "drive_not_connected" };
  } else {
    try {
      photo = await drive.download(row.drive_file_id);
    } catch (e) {
      return { ok: false, reason: "drive_failed", message: e instanceof Error ? e.message : String(e) };
    }
  }
  if (!photo || !SERVABLE_TYPES.has(photo.mimeType)) return { ok: false, reason: "not_an_image" };
  return { ok: true, photo };
}

const REFUSED = {
  not_found: { status: 404, error: "No photo for this view" },
  drive_not_connected: { status: 503, error: "Google Drive for Sizing photos isn't connected" },
  drive_failed: { status: 502, error: "Google Drive couldn't send this photo" },
  not_an_image: { status: 415, error: "The stored photo isn't an image this page can show" },
} as const;

export async function serveSizingPhoto(
  admin: SupabaseClient,
  resultId: string,
  view: SizingPhotoSlot,
  opts: { checkedOnly?: boolean } = {},
): Promise<Response> {
  const read = await readResultSizingPhoto(admin, resultId, view, opts).catch((e: unknown) => {
    console.error(`[sizing-photo] ${resultId} ${view} could not be read:`, e instanceof Error ? e.message : e);
    return null;
  });
  if (!read) return NextResponse.json({ error: "Could not read this photo" }, { status: 500 });
  if (!read.ok) {
    if (read.message) console.error(`[sizing-photo] ${resultId} ${view} ${read.reason}: ${read.message}`);
    const { status, error } = REFUSED[read.reason];
    return NextResponse.json({ error }, { status });
  }
  return new Response(new Uint8Array(read.photo.bytes), {
    headers: {
      "Content-Type": read.photo.mimeType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
