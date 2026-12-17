import { supabaseAdmin } from "@/lib/supabase/server";
import { optimizeImageForWeb, optimizedStorageName } from "@/lib/media-assets/optimize";
import { MAX_IMAGES_PER_SESSION, MAX_FILE_BYTES, type ConfigUpload } from "./limits";

const BUCKET = "config-private";
const SIGNED_URL_SECONDS = 10 * 60;

export { MAX_IMAGES_PER_SESSION, MAX_FILE_BYTES, type ConfigUpload };

export class UploadRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadRefusedError";
  }
}

export function assertUploadAllowed(
  existingCount: number,
  fileSize: number,
  mimeType: string,
): void {
  if (existingCount >= MAX_IMAGES_PER_SESSION) {
    throw new UploadRefusedError(`Up to ${MAX_IMAGES_PER_SESSION} images per session.`);
  }
  if (fileSize > MAX_FILE_BYTES) {
    throw new UploadRefusedError(
      `Each image must be ${Math.round(MAX_FILE_BYTES / (1024 * 1024))} MB or smaller.`,
    );
  }
  if (!mimeType.startsWith("image/")) {
    throw new UploadRefusedError("Only image files are allowed.");
  }
}

export async function saveConfigUpload(opts: {
  sessionId: string;
  bytes: Buffer;
  originalName?: string;
}): Promise<ConfigUpload> {
  const optimized = await optimizeImageForWeb(opts.bytes);
  const storagePath = `config-uploads/${opts.sessionId}/${optimizedStorageName(opts.originalName)}`;
  const admin = supabaseAdmin();

  const { error: uploadError } = await admin.storage.from(BUCKET).upload(storagePath, optimized.buffer, {
    contentType: optimized.mimeType,
    cacheControl: "31536000",
    upsert: false,
  });
  if (uploadError) throw new Error(uploadError.message);

  const { data, error } = await admin
    .from("config_upload")
    .insert({
      session_id: opts.sessionId,
      storage_path: storagePath,
      mime_type: optimized.mimeType,
      byte_size: optimized.byteSize,
      width: optimized.width,
      height: optimized.height,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  const [saved] = await withSignedUrls([data as Row]);
  if (!saved) throw new Error("Could not sign the reference photo link.");
  return saved;
}

export async function sessionWaitsForPayment(sessionId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("mp_config_responses")
    .select("status")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.status === "awaiting_payment";
}

export async function configUploadSession(id: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("config_upload")
    .select("session_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return typeof data?.session_id === "string" ? data.session_id : null;
}

export async function listConfigUploads(sessionId: string): Promise<ConfigUpload[]> {
  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("config_upload")
    .select("*")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return withSignedUrls((data ?? []) as Row[]);
}

async function withSignedUrls(rows: Row[]): Promise<ConfigUpload[]> {
  if (rows.length === 0) return [];
  const { data, error } = await supabaseAdmin()
    .storage.from(BUCKET)
    .createSignedUrls(
      rows.map((r) => r.storage_path),
      SIGNED_URL_SECONDS,
    );
  if (error) throw new Error(error.message);
  const signedByPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return rows.flatMap((r) => {
    const signedUrl = signedByPath.get(r.storage_path);
    return signedUrl ? [mapRow(r, signedUrl)] : [];
  });
}

export async function deleteConfigUpload(id: string): Promise<void> {
  const admin = supabaseAdmin();
  const { data: row, error: readErr } = await admin
    .from("config_upload")
    .select("storage_path")
    .eq("id", id)
    .maybeSingle();
  if (readErr) throw new Error(readErr.message);
  if (!row) return;

  await admin.storage.from(BUCKET).remove([row.storage_path as string]);
  const { error } = await admin.from("config_upload").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

type Row = {
  id: string;
  session_id: string;
  storage_path: string;
  mime_type: string;
  byte_size: number | string;
  width: number | null;
  height: number | null;
  created_at: string;
};

function mapRow(r: Row, signedUrl: string): ConfigUpload {
  return {
    id: r.id,
    sessionId: r.session_id,
    storagePath: r.storage_path,
    signedUrl,
    mimeType: r.mime_type,
    byteSize: Number(r.byte_size),
    width: r.width ?? null,
    height: r.height ?? null,
    createdAt: r.created_at,
  };
}
