import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IMAGE_LONG_EDGE_CAP } from "../optimize";
import { UPLOAD_LONG_EDGE, UPLOAD_MAX_BYTES, postImage, sendWithProgress, sha256OfFile, uploadImage } from "../upload-image";

const ASSET = { id: "6f1c2b9e-3d4a-4e8b-9c1d-2a3b4c5d6e7f", name: "poster.png", hosted_url: "https://cdn.test/poster.webp", created_at: "2026-11-23T00:00:00Z" };
const answers = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(async () => ({ status, json: async () => (body === undefined ? Promise.reject(new Error("not JSON")) : body) }) as Response);
const sized = (name: string, type: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type });
const sent = (send: ReturnType<typeof answers>) => (send.mock.calls[0][1]!.body as FormData).get("file") as File;
const neverShrinks = vi.fn(async () => null);

describe("uploading an image to the Media Library", () => {
  it("sends a small image as it is and gives back its asset", async () => {
    const send = answers(200, { ok: true, asset: ASSET });
    const file = sized("poster.png", "image/png", 1000);
    expect(await uploadImage(file, { send, shrink: neverShrinks })).toEqual({ ok: true, asset: ASSET });
    expect(send.mock.calls[0][0]).toBe("/api/media");
    expect(sent(send)).toMatchObject({ name: "poster.png", size: 1000, type: "image/png" });
    expect(neverShrinks).not.toHaveBeenCalled();
  });

  it("makes an image over the limit smaller first, under its own name", async () => {
    const send = answers(200, { ok: true, asset: ASSET });
    const shrink = vi.fn(async () => new Blob([new Uint8Array(2000)], { type: "image/jpeg" }));
    const res = await uploadImage(sized("studio photo.jpg", "image/jpeg", UPLOAD_MAX_BYTES + 1), { send, shrink });
    expect(res.ok).toBe(true);
    expect(sent(send)).toMatchObject({ name: "studio photo.jpg", size: 2000, type: "image/jpeg" });
  });

  it("makes it no smaller than the library keeps", () => {
    expect(UPLOAD_LONG_EDGE).toBe(IMAGE_LONG_EDGE_CAP);
  });

  it("says the size when an image can't be made small enough, and sends nothing", async () => {
    const send = answers(200, { ok: true, asset: ASSET });
    const big = sized("banner.png", "image/png", 7_200_000);
    const tooLarge = { ok: false, error: "banner.png is 7.2 MB, which is too large to upload. Save it under 4.0 MB and try again." };
    expect(await uploadImage(big, { send, shrink: neverShrinks })).toEqual(tooLarge);
    expect(await uploadImage(big, { send, shrink: async () => new Blob([new Uint8Array(UPLOAD_MAX_BYTES + 1)]) })).toEqual(tooLarge);
    expect(await uploadImage(big, { send, shrink: async () => Promise.reject(new Error("no canvas")) })).toEqual(tooLarge);
    expect(send).not.toHaveBeenCalled();
  });

  it("refuses a file that is not an image before sending it", async () => {
    const send = answers(200, { ok: true, asset: ASSET });
    expect(await uploadImage(sized("brief.pdf", "application/pdf", 10), { send })).toEqual({ ok: false, error: "brief.pdf is not an image. Choose a JPG, PNG or WebP file." });
    expect(send).not.toHaveBeenCalled();
  });

  it("gives back the file already in the library when the server answers 409 with it", async () => {
    const file = sized("poster copy.png", "image/png", 1000);
    const duplicate = { ...ASSET, alt_text: "Mpillow Premium poster", kind: "image" };
    const send = answers(409, { error: 'This file is already in the Media Library as "poster.png".', duplicate });
    expect(await uploadImage(file, { send, shrink: neverShrinks })).toEqual({ ok: true, asset: duplicate, existing: true });
  });

  it("still fails a 409 that names no usable file", async () => {
    const file = sized("poster.png", "image/png", 10);
    const error = 'This file is already in the Media Library as "poster.png".';
    expect(await uploadImage(file, { send: answers(409, { error }) })).toEqual({ ok: false, error });
    expect(await uploadImage(file, { send: answers(409, { error, duplicate: { id: ASSET.id, hosted_url: null } }) })).toEqual({ ok: false, error });
    expect(await uploadImage(file, { send: answers(500, { error, duplicate: ASSET }) })).toEqual({ ok: false, error });
  });

  it("always answers with a sentence when the upload fails", async () => {
    const file = sized("poster.png", "image/png", 10);
    expect(await uploadImage(file, { send: answers(500, { error: "Input buffer contains unsupported image format" }) })).toEqual({
      ok: false,
      error: "Input buffer contains unsupported image format",
    });
    expect(await uploadImage(file, { send: answers(500, { error: { formErrors: [] } }) })).toEqual({ ok: false, error: "Couldn't upload poster.png." });
    expect(await uploadImage(file, { send: answers(502, undefined) })).toEqual({ ok: false, error: "Couldn't upload poster.png." });
    expect(await uploadImage(file, { send: answers(413, undefined) })).toEqual({
      ok: false,
      error: "poster.png is 0.0 MB, which is too large to upload. Save it under 4.0 MB and try again.",
    });
    expect(await uploadImage(file, { send: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) })).toEqual({
      ok: false,
      error: "Couldn't upload poster.png. Check your connection and try again.",
    });
  });
});

const field = (send: ReturnType<typeof answers>, name: string, call = 0) =>
  (send.mock.calls[call][1]!.body as FormData).get(name);
const nodeSha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const patterned = (size: number) => Uint8Array.from({ length: size }, (_, i) => (i * 31 + 7) % 251);

describe("fingerprinting the original file", () => {
  it("hashes the bytes chosen, not the resized bytes sent, when the image is over the limit", async () => {
    const original = patterned(UPLOAD_MAX_BYTES + 512);
    const resized = patterned(3000).reverse();
    const send = answers(200, { ok: true, asset: ASSET });
    const shrink = vi.fn(async () => new Blob([resized], { type: "image/jpeg" }));

    await uploadImage(new File([original], "studio.jpg", { type: "image/jpeg" }), { send, shrink });

    expect(shrink).toHaveBeenCalledTimes(1);
    expect((field(send, "file") as File).size).toBe(3000);
    expect(field(send, "content_sha256")).toBe(nodeSha(original));
    expect(field(send, "content_sha256")).not.toBe(nodeSha(resized));
  });

  it("sends the hash of a small image as it is", async () => {
    const bytes = patterned(1000);
    const send = answers(200, { ok: true, asset: ASSET });
    await uploadImage(new File([bytes], "poster.png", { type: "image/png" }), { send, shrink: neverShrinks });
    expect(field(send, "content_sha256")).toBe(nodeSha(bytes));
    expect(await sha256OfFile(new Blob([bytes]))).toBe(nodeSha(bytes));
  });

  it("still uploads, letting the server hash it, when the browser can't hash", async () => {
    const send = answers(200, { ok: true, asset: ASSET });
    const res = await uploadImage(sized("poster.png", "image/png", 10), { send, hash: async () => Promise.reject(new Error("no subtle")) });
    expect(res.ok).toBe(true);
    expect(field(send, "content_sha256")).toBeNull();
  });
});

describe("uploading from the library queue", () => {
  const file = sized("Hero copy.webp", "image/webp", 1000);

  it("sees a 409 as a duplicate instead of quietly using the existing file", async () => {
    const duplicate = { ...ASSET, name: "Hero.webp" };
    const send = answers(409, { error: 'This file is already in the Media Library as "Hero.webp".', duplicate });
    expect(await postImage(file, { send, contentSha256: "a".repeat(64) })).toEqual({
      kind: "duplicate",
      existing: duplicate,
      error: 'This file is already in the Media Library as "Hero.webp".',
    });
  });

  it("sends the hash, the folder and allow_duplicate only when given", async () => {
    const send = answers(200, { ok: true, asset: ASSET });
    await postImage(file, { send, contentSha256: "b".repeat(64), folderId: "f-campaign", allowDuplicate: true });
    await postImage(file, { send });
    expect([field(send, "content_sha256"), field(send, "folder_id"), field(send, "allow_duplicate")]).toEqual(["b".repeat(64), "f-campaign", "1"]);
    expect([field(send, "content_sha256", 1), field(send, "folder_id", 1), field(send, "allow_duplicate", 1)]).toEqual([null, null, null]);
  });

  it("keeps today's size and connection errors", async () => {
    expect(await postImage(sized("banner.png", "image/png", 7_200_000), { send: answers(200, {}), shrink: neverShrinks })).toEqual({
      kind: "failed",
      error: "banner.png is 7.2 MB, which is too large to upload. Save it under 4.0 MB and try again.",
    });
    expect(await postImage(file, { send: vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) })).toEqual({
      kind: "failed",
      error: "Couldn't upload Hero copy.webp. Check your connection and try again.",
    });
  });
});

describe("sending with progress", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reports upload progress and answers with the status and body", async () => {
    const opened: string[] = [];
    class FakeXhr {
      upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 0;
      responseText = "";
      open(method: string, url: string) {
        opened.push(`${method} ${url}`);
      }
      send() {
        this.upload.onprogress?.({ lengthComputable: true, loaded: 25, total: 100 });
        this.upload.onprogress?.({ lengthComputable: false, loaded: 0, total: 0 });
        this.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
        this.status = 409;
        this.responseText = JSON.stringify({ error: "dup" });
        this.onload?.();
      }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const progress: number[] = [];

    const res = await sendWithProgress((f) => progress.push(f))("/api/media", { method: "POST", body: new FormData() });

    expect(opened).toEqual(["POST /api/media"]);
    expect(progress).toEqual([0.25, 1]);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "dup" });
  });
});
