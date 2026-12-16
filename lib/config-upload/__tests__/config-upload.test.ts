import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  assertUploadAllowed,
  listConfigUploads,
  saveConfigUpload,
  UploadRefusedError,
  MAX_FILE_BYTES,
  MAX_IMAGES_PER_SESSION,
} from "@/lib/config-upload";

const h = vi.hoisted(() => ({
  upload: vi.fn(),
  bucket: vi.fn(),
  createSignedUrls: vi.fn(),
  insert: vi.fn(),
  rows: vi.fn(),
  optimize: vi.fn(),
}));

vi.mock("@/lib/media-assets/optimize", () => ({
  optimizeImageForWeb: h.optimize,
  optimizedStorageName: (name?: string) =>
    `${(name ?? "image").replace(/\.[^.]+$/, "")}_123.webp`,
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => {
        h.bucket(bucket);
        return { upload: h.upload, createSignedUrls: h.createSignedUrls };
      },
    },
    from: () => ({
      insert: h.insert,
      select: () => ({ eq: () => ({ order: h.rows }) }),
    }),
  }),
}));

const SID = "11111111-1111-1111-1111-111111111111";

describe("assertUploadAllowed", () => {
  it("accepts a normal image below every limit", () => {
    expect(() => assertUploadAllowed(0, 2_000_000, "image/jpeg")).not.toThrow();
    expect(() => assertUploadAllowed(MAX_IMAGES_PER_SESSION - 1, 1_000, "image/png")).not.toThrow();
  });

  it("rejects the 11th image", () => {
    expect(() => assertUploadAllowed(MAX_IMAGES_PER_SESSION, 1_000, "image/jpeg")).toThrow(
      UploadRefusedError,
    );
  });

  it("rejects a file over 15 MB", () => {
    expect(() => assertUploadAllowed(0, MAX_FILE_BYTES + 1, "image/jpeg")).toThrow(
      /15 MB/,
    );
  });

  it("rejects a non-image mime", () => {
    expect(() => assertUploadAllowed(0, 1_000, "application/pdf")).toThrow(/image/i);
  });
});

describe("saveConfigUpload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.optimize.mockResolvedValue({
      buffer: Buffer.from("webpbytes"),
      mimeType: "image/webp",
      extension: "webp",
      width: 1200,
      height: 800,
      byteSize: 9,
    });
    h.upload.mockResolvedValue({ error: null });
    h.createSignedUrls.mockImplementation(async (paths: string[]) => ({
      data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}?token=t`, error: null })),
      error: null,
    }));
    h.insert.mockImplementation((row: Record<string, unknown>) => ({
      select: () => ({
        single: async () => ({
          data: { id: "row-1", created_at: "2026-07-26T00:00:00Z", ...row },
          error: null,
        }),
      }),
    }));
  });

  it("optimizes, stores under a per-session path, and inserts a row (no Media Asset)", async () => {
    const result = await saveConfigUpload({
      sessionId: SID,
      bytes: Buffer.from("raw-bytes"),
      originalName: "photo.jpg",
    });

    expect(h.optimize).toHaveBeenCalledTimes(1);

    expect(h.upload).toHaveBeenCalledWith(
      `config-uploads/${SID}/photo_123.webp`,
      expect.any(Buffer),
      expect.objectContaining({ contentType: "image/webp", upsert: false }),
    );

    expect(h.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: SID,
        storage_path: `config-uploads/${SID}/photo_123.webp`,
        mime_type: "image/webp",
        byte_size: 9,
        width: 1200,
        height: 800,
      }),
    );

    expect(result.sessionId).toBe(SID);
    expect(result.signedUrl).toBe(`https://signed/config-uploads/${SID}/photo_123.webp?token=t`);
    expect(result.storagePath).toBe(`config-uploads/${SID}/photo_123.webp`);
  });

  it("keeps the photo in the private bucket and stores no permanent link", async () => {
    await saveConfigUpload({ sessionId: SID, bytes: Buffer.from("raw-bytes"), originalName: "photo.jpg" });

    expect(h.bucket.mock.calls.map(([bucket]) => bucket)).toEqual(["config-private", "config-private"]);
    expect(h.insert.mock.calls[0][0]).not.toHaveProperty("hosted_url");
  });

  it("throws when storage upload fails", async () => {
    h.upload.mockResolvedValue({ error: { message: "boom" } });
    await expect(
      saveConfigUpload({ sessionId: SID, bytes: Buffer.from("x"), originalName: "a.png" }),
    ).rejects.toThrow(/boom/);
  });
});

describe("listConfigUploads", () => {
  const row = (name: string) => ({
    id: name,
    session_id: SID,
    storage_path: `config-uploads/${SID}/${name}.webp`,
    hosted_url: `https://cdn/storage/v1/object/public/media/config-uploads/${SID}/${name}.webp`,
    mime_type: "image/webp",
    byte_size: 9,
    width: null,
    height: null,
    created_at: "2026-12-14T00:00:00Z",
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hands out a signed link per photo, never the stored public one", async () => {
    h.rows.mockResolvedValue({ data: [row("a")], error: null });
    h.createSignedUrls.mockResolvedValue({
      data: [{ path: row("a").storage_path, signedUrl: "https://signed/a?token=t", error: null }],
      error: null,
    });

    const images = await listConfigUploads(SID);

    expect(h.bucket).toHaveBeenCalledWith("config-private");
    expect(h.createSignedUrls).toHaveBeenCalledWith([row("a").storage_path], 600);
    expect(images.map((i) => i.signedUrl)).toEqual(["https://signed/a?token=t"]);
    expect(JSON.stringify(images)).not.toContain("/object/public/");
  });

  it("leaves out a photo that is not in the private bucket yet", async () => {
    h.rows.mockResolvedValue({ data: [row("a"), row("b")], error: null });
    h.createSignedUrls.mockResolvedValue({
      data: [
        { path: row("a").storage_path, signedUrl: "https://signed/a?token=t", error: null },
        { path: row("b").storage_path, signedUrl: null, error: "Object not found" },
      ],
      error: null,
    });

    expect((await listConfigUploads(SID)).map((i) => i.id)).toEqual(["a"]);
  });
});
