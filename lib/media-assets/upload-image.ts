import { fitWithin } from "@/lib/images/shrink-photo";

export const UPLOAD_MAX_BYTES = 4_000_000;
export const UPLOAD_LONG_EDGE = 2400;

export type UploadedImage = {
  id: string;
  name: string;
  hosted_url: string;
  alt_text?: string | null;
  created_at: string;
  folder_id?: string | null;
  kind?: string;
  tags?: string[];
  byte_size?: number | null;
  width?: number | null;
  height?: number | null;
};

export const ALREADY_IN_LIBRARY = "Already in the library: using the existing file";

export type UploadImageResult =
  | { ok: true; asset: UploadedImage; existing?: true }
  | { ok: false; error: string };

export type UploadOutcome =
  | { kind: "uploaded"; asset: UploadedImage }
  | { kind: "duplicate"; existing: UploadedImage; error: string }
  | { kind: "failed"; error: string };

type Shrink = (file: File) => Promise<Blob | null>;
type Hash = (file: Blob) => Promise<string>;
export type Send = (
  url: string,
  init: { method: "POST"; body: FormData },
) => Promise<{ status: number; json: () => Promise<unknown> }>;

type UploadResponse = {
  ok?: boolean;
  error?: unknown;
  asset?: UploadedImage;
  duplicate?: UploadedImage;
};

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

export const tooLargeToUpload = (file: Pick<File, "name" | "size">) =>
  `${file.name} is ${megabytes(file.size)}, which is too large to upload. Save it under ${megabytes(UPLOAD_MAX_BYTES)} and try again.`;

export async function sha256OfFile(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function shrinkInBrowser(file: File): Promise<Blob | null> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, UPLOAD_LONG_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    return await new Promise((resolve) => canvas.toBlob(resolve, type, 0.9));
  } finally {
    bitmap.close();
  }
}

export function sendWithProgress(onProgress: (fraction: number) => void): Send {
  return (url, init) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(init.method, url);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
      };
      xhr.onload = () => {
        const text = xhr.responseText;
        resolve({ status: xhr.status, json: async () => JSON.parse(text) as unknown });
      };
      xhr.onerror = () => reject(new TypeError("Network request failed"));
      xhr.onabort = () => reject(new TypeError("Upload was cancelled"));
      xhr.send(init.body);
    });
}

export async function postImage(
  file: File,
  {
    contentSha256 = null,
    folderId = null,
    allowDuplicate = false,
    shrink = shrinkInBrowser,
    send = fetch,
  }: {
    contentSha256?: string | null;
    folderId?: string | null;
    allowDuplicate?: boolean;
    shrink?: Shrink;
    send?: Send;
  } = {},
): Promise<UploadOutcome> {
  if (!file.type.startsWith("image/")) {
    return { kind: "failed", error: `${file.name} is not an image. Choose a JPG, PNG or WebP file.` };
  }
  let body: Blob = file;
  if (file.size > UPLOAD_MAX_BYTES) {
    const smaller = await shrink(file).catch(() => null);
    if (!smaller || smaller.size > UPLOAD_MAX_BYTES) return { kind: "failed", error: tooLargeToUpload(file) };
    body = smaller;
  }
  const form = new FormData();
  form.append("file", body, file.name);
  if (contentSha256) form.append("content_sha256", contentSha256);
  if (folderId) form.append("folder_id", folderId);
  if (allowDuplicate) form.append("allow_duplicate", "1");
  try {
    const res = await send("/api/media", { method: "POST", body: form });
    if (res.status === 413) return { kind: "failed", error: tooLargeToUpload(file) };
    const data = (await res.json().catch(() => null)) as UploadResponse | null;
    const error =
      typeof data?.error === "string" && data.error.trim() ? data.error : `Couldn't upload ${file.name}.`;
    if (data?.ok && data.asset?.id && data.asset.hosted_url) return { kind: "uploaded", asset: data.asset };
    if (res.status === 409 && data?.duplicate?.id && data.duplicate.hosted_url) {
      return { kind: "duplicate", existing: data.duplicate, error };
    }
    return { kind: "failed", error };
  } catch {
    return { kind: "failed", error: `Couldn't upload ${file.name}. Check your connection and try again.` };
  }
}

export async function uploadImage(
  file: File,
  {
    shrink = shrinkInBrowser,
    send = fetch,
    hash = sha256OfFile,
  }: { shrink?: Shrink; send?: Send; hash?: Hash } = {},
): Promise<UploadImageResult> {
  const contentSha256 = file.type.startsWith("image/") ? await hash(file).catch(() => null) : null;
  const outcome = await postImage(file, { contentSha256, shrink, send });
  if (outcome.kind === "uploaded") return { ok: true, asset: outcome.asset };
  if (outcome.kind === "duplicate") return { ok: true, asset: outcome.existing, existing: true };
  return { ok: false, error: outcome.error };
}
