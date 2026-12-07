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

export async function loadResultSizingPhotos(admin: SupabaseClient, resultId: string): Promise<ResultSizingPhoto[]> {
  const { data, error } = await admin
    .from(TABLE)
    .select("view,screening_status,screened_view,taken_at,uploaded_at,updated_at")
    .eq("response_id", resultId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as PhotoMetaRow[])
    .filter((row): row is PhotoMetaRow & { view: SizingPhotoSlot } => isSlot(row.view))
    .map((row) => ({
      view: row.view,
      checked: row.screening_status === "passed",
      seenFromBehind: row.screening_status === "passed" && row.screened_view === "back",
      takenAt: row.taken_at,
      uploadedAt: row.uploaded_at,
      version: row.updated_at,
    }))
    .sort((a, b) => SIZING_PHOTO_VIEWS.indexOf(a.view) - SIZING_PHOTO_VIEWS.indexOf(b.view));
}

export type ReadSizingPhoto =
  | { ok: true; photo: SizingPhotoFile }
  | { ok: false; reason: "not_found" | "drive_not_connected" | "drive_failed" | "not_an_image"; message?: string };

export async function readResultSizingPhoto(
  admin: SupabaseClient,
  resultId: string,
  view: SizingPhotoSlot,
  drive: PhotoDrive | null = photoDriveFromEnv(),
): Promise<ReadSizingPhoto> {
  const { data, error } = await admin
    .from(TABLE)
    .select("data_url,drive_file_id")
    .eq("response_id", resultId)
    .eq("view", view)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { data_url: string | null; drive_file_id: string | null } | null;
  if (!row) return { ok: false, reason: "not_found" };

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
