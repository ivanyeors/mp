import { describe, it, expect, vi } from "vitest";
import {
  ImportDriveError,
  importFromDrive,
  reimportImageFromDrive,
  type ImportDriveDeps,
  type DriveFileMetaLike,
} from "@/lib/media-assets/import-drive";
import type { MediaAsset } from "@/lib/media-assets/types";
import { storagePathFromHostedUrl } from "@/lib/media-assets/ingest";
import { sha256Hex } from "@/lib/media-assets/fingerprint";
import { MediaAssetInUseError } from "@/lib/media-assets";
import { emptyReplaceSummary } from "@/lib/media/replace";

function meta(partial: Partial<DriveFileMetaLike> & Pick<DriveFileMetaLike, "id" | "mimeType">): DriveFileMetaLike {
  return {
    name: partial.name ?? "file",
    thumbnailLink: partial.thumbnailLink ?? null,
    size: partial.size ?? null,
    webViewLink: partial.webViewLink ?? `https://drive.google.com/file/d/${partial.id}/view`,
    sha256Checksum: partial.sha256Checksum ?? null,
    isFolder: partial.isFolder ?? false,
    ...partial,
  };
}

function asset(partial: Partial<MediaAsset> & Pick<MediaAsset, "id" | "kind" | "name">): MediaAsset {
  return {
    alt_text: null,
    hosted_url: null,
    drive_file_id: null,
    drive_url: null,
    mime_type: null,
    byte_size: null,
    width: null,
    height: null,
    folder_id: null,
    tags: [],
    content_sha256: null,
    dhash: null,
    fingerprinted_at: null,
    imported_at: null,
    last_used_at: null,
    created_by: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...partial,
  };
}

function deps(overrides: Partial<ImportDriveDeps> = {}): ImportDriveDeps {
  return {
    resolveUrl: vi.fn(),
    downloadFile: vi.fn(),
    downloadThumbnail: vi.fn().mockResolvedValue(null),
    ingestImageAsset: vi.fn(),
    hostPreviewImage: vi.fn(),
    storeImageAtNewPath: vi.fn(),
    removeStoredObject: vi.fn().mockResolvedValue(undefined),
    createMediaAsset: vi.fn(),
    getMediaAssetByDriveFileId: vi.fn().mockResolvedValue(null),
    findMediaAssetByContentSha256: vi.fn().mockResolvedValue(null),
    recordDriveProvenance: vi.fn(),
    getMediaAsset: vi.fn().mockResolvedValue(null),
    patchMediaAssetHosted: vi.fn(),
    repointUses: vi.fn().mockResolvedValue(emptyReplaceSummary()),
    stillShownBy: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

describe("importFromDrive", () => {
  it("image MIME downloads and ingests with Drive provenance", async () => {
    const file = meta({
      id: "img1",
      name: "hero.png",
      mimeType: "image/png",
      webViewLink: "https://drive.google.com/file/d/img1/view",
    });
    const created = asset({
      id: "a1",
      kind: "image",
      name: "hero.png",
      hosted_url: "https://cdn.example/hero.webp",
      drive_file_id: "img1",
      drive_url: file.webViewLink,
      imported_at: "2026-07-10T00:00:00Z",
    });
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(file),
      downloadFile: vi.fn().mockResolvedValue(Buffer.from("raw")),
      ingestImageAsset: vi.fn().mockResolvedValue({ asset: created, storagePath: "x.webp" }),
    });

    const result = await importFromDrive({ url: "https://drive.google.com/file/d/img1/view" }, d);

    expect(result.existing).toBe(false);
    expect(result.asset).toEqual(created);
    expect(d.downloadFile).toHaveBeenCalledWith("img1");
    expect(d.ingestImageAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        bytes: Buffer.from("raw"),
        originalName: "hero.png",
        drive_file_id: "img1",
        drive_url: file.webViewLink,
        imported_at: expect.any(String),
      }),
    );
    expect(d.createMediaAsset).not.toHaveBeenCalled();
  });

  it("video MIME creates link-only Asset without download", async () => {
    const file = meta({
      id: "vid1",
      name: "clip.mp4",
      mimeType: "video/mp4",
      webViewLink: "https://drive.google.com/file/d/vid1/view",
    });
    const created = asset({
      id: "a2",
      kind: "video",
      name: "clip.mp4",
      drive_file_id: "vid1",
      drive_url: file.webViewLink,
    });
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(file),
      createMediaAsset: vi.fn().mockResolvedValue(created),
    });

    const result = await importFromDrive({ fileId: "vid1" }, d);

    expect(result.existing).toBe(false);
    expect(result.asset.kind).toBe("video");
    expect(d.downloadFile).not.toHaveBeenCalled();
    expect(d.ingestImageAsset).not.toHaveBeenCalled();
    expect(d.hostPreviewImage).not.toHaveBeenCalled();
    expect(d.createMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "video",
        drive_file_id: "vid1",
        drive_url: file.webViewLink,
        mime_type: "video/mp4",
        hosted_url: null,
        imported_at: expect.any(String),
      }),
    );
  });

  it("video with Drive thumbnail hosts durable preview without downloading the video", async () => {
    const file = meta({
      id: "vid2",
      name: "clip.mp4",
      mimeType: "video/mp4",
      thumbnailLink: "https://example.com/thumb.jpg",
    });
    const created = asset({
      id: "a2b",
      kind: "video",
      name: "clip.mp4",
      drive_file_id: "vid2",
      hosted_url: "https://cdn.example/preview.webp",
    });
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(file),
      downloadThumbnail: vi.fn().mockResolvedValue(Buffer.from("thumb")),
      hostPreviewImage: vi.fn().mockResolvedValue({
        publicUrl: "https://cdn.example/preview.webp",
        storagePath: "preview.webp",
      }),
      createMediaAsset: vi.fn().mockResolvedValue(created),
    });

    await importFromDrive({ fileId: "vid2" }, d);

    expect(d.downloadFile).not.toHaveBeenCalled();
    expect(d.ingestImageAsset).not.toHaveBeenCalled();
    expect(d.downloadThumbnail).toHaveBeenCalledWith(file.thumbnailLink);
    expect(d.hostPreviewImage).toHaveBeenCalledWith(
      expect.objectContaining({ bytes: Buffer.from("thumb"), originalName: "clip.mp4" }),
    );
    expect(d.createMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "video",
        hosted_url: "https://cdn.example/preview.webp",
        mime_type: "video/mp4",
      }),
    );
  });

  it("PDF MIME creates link-only Asset without download", async () => {
    const file = meta({
      id: "pdf1",
      name: "spec.pdf",
      mimeType: "application/pdf",
    });
    const created = asset({ id: "a3", kind: "pdf", name: "spec.pdf", drive_file_id: "pdf1" });
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(file),
      createMediaAsset: vi.fn().mockResolvedValue(created),
    });

    await importFromDrive({ fileId: "pdf1" }, d);

    expect(d.createMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "pdf", drive_file_id: "pdf1", hosted_url: null }),
    );
    expect(d.downloadFile).not.toHaveBeenCalled();
  });

  it("PDF thumb host failure still creates link Asset", async () => {
    const file = meta({
      id: "pdf2",
      name: "spec.pdf",
      mimeType: "application/pdf",
      thumbnailLink: "https://example.com/thumb.jpg",
    });
    const created = asset({ id: "a3b", kind: "pdf", name: "spec.pdf", drive_file_id: "pdf2" });
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(file),
      downloadThumbnail: vi.fn().mockResolvedValue(Buffer.from("thumb")),
      hostPreviewImage: vi.fn().mockRejectedValue(new Error("upload failed")),
      createMediaAsset: vi.fn().mockResolvedValue(created),
    });

    await importFromDrive({ fileId: "pdf2" }, d);

    expect(d.downloadFile).not.toHaveBeenCalled();
    expect(d.createMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "pdf", hosted_url: null }),
    );
  });

  it("duplicate drive_file_id returns existing Asset without ingest", async () => {
    const existing = asset({
      id: "a0",
      kind: "image",
      name: "hero.png",
      drive_file_id: "img1",
      hosted_url: "https://cdn.example/hero.webp",
    });
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(meta({ id: "img1", mimeType: "image/png" })),
      getMediaAssetByDriveFileId: vi.fn().mockResolvedValue(existing),
    });

    const result = await importFromDrive({ fileId: "img1" }, d);

    expect(result).toEqual({ asset: existing, existing: true });
    expect(d.downloadFile).not.toHaveBeenCalled();
    expect(d.ingestImageAsset).not.toHaveBeenCalled();
    expect(d.createMediaAsset).not.toHaveBeenCalled();
  });

  it("unsupported MIME throws unsupported_kind", async () => {
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(
        meta({ id: "doc1", mimeType: "application/vnd.google-apps.document" }),
      ),
    });

    await expect(importFromDrive({ fileId: "doc1" }, d)).rejects.toMatchObject({
      code: "unsupported_kind",
    });
    expect(d.downloadFile).not.toHaveBeenCalled();
  });

  it("folders throw unsupported_kind", async () => {
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(
        meta({
          id: "fold1",
          mimeType: "application/vnd.google-apps.folder",
          isFolder: true,
        }),
      ),
    });

    await expect(importFromDrive({ fileId: "fold1" }, d)).rejects.toBeInstanceOf(ImportDriveError);
  });
});

describe("importFromDrive: a file already in the library", () => {
  const SHA = "a".repeat(64);

  it("returns the uploaded asset with the same content hash and records this Drive file on it", async () => {
    const uploaded = asset({ id: "up1", kind: "image", name: "hero.png", hosted_url: "https://cdn.example/hero.webp" });
    const withProvenance = asset({ ...uploaded, drive_file_id: "img9", drive_url: "https://drive.google.com/file/d/img9/view" });
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(meta({ id: "img9", mimeType: "image/jpeg", sha256Checksum: SHA })),
      findMediaAssetByContentSha256: vi.fn().mockResolvedValue(uploaded),
      recordDriveProvenance: vi.fn().mockResolvedValue(withProvenance),
    });

    const result = await importFromDrive({ fileId: "img9" }, d);

    expect(result).toEqual({ asset: withProvenance, existing: true });
    expect(d.findMediaAssetByContentSha256).toHaveBeenCalledWith(SHA);
    expect(d.recordDriveProvenance).toHaveBeenCalledWith("up1", {
      drive_file_id: "img9",
      drive_url: "https://drive.google.com/file/d/img9/view",
    });
    expect(d.downloadFile).not.toHaveBeenCalled();
    expect(d.ingestImageAsset).not.toHaveBeenCalled();
  });

  it("leaves another Drive file's provenance alone", async () => {
    const fromOtherDriveFile = asset({ id: "a7", kind: "image", name: "hero.png", drive_file_id: "img1" });
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(meta({ id: "img9", mimeType: "image/jpeg", sha256Checksum: SHA })),
      findMediaAssetByContentSha256: vi.fn().mockResolvedValue(fromOtherDriveFile),
    });

    expect(await importFromDrive({ fileId: "img9" }, d)).toEqual({ asset: fromOtherDriveFile, existing: true });
    expect(d.recordDriveProvenance).not.toHaveBeenCalled();
    expect(d.downloadFile).not.toHaveBeenCalled();
  });

  it("stores Drive's checksum on a new import of any kind, and leaves it null when Drive has none", async () => {
    const d = deps({
      resolveUrl: vi
        .fn()
        .mockResolvedValueOnce(meta({ id: "img2", mimeType: "image/png", sha256Checksum: SHA }))
        .mockResolvedValueOnce(meta({ id: "pdf9", mimeType: "application/pdf", sha256Checksum: "b".repeat(64) }))
        .mockResolvedValueOnce(meta({ id: "vid9", mimeType: "video/mp4" })),
      downloadFile: vi.fn().mockResolvedValue(Buffer.from("raw")),
      ingestImageAsset: vi.fn().mockResolvedValue({ asset: asset({ id: "n1", kind: "image", name: "x" }), storagePath: "x.webp" }),
      createMediaAsset: vi.fn().mockResolvedValue(asset({ id: "n2", kind: "pdf", name: "y" })),
    });

    await importFromDrive({ fileId: "img2" }, d);
    await importFromDrive({ fileId: "pdf9" }, d);
    await importFromDrive({ fileId: "vid9" }, d);

    expect(d.ingestImageAsset).toHaveBeenCalledWith(expect.objectContaining({ contentSha256: SHA }));
    expect(d.createMediaAsset).toHaveBeenNthCalledWith(1, expect.objectContaining({ kind: "pdf", content_sha256: "b".repeat(64) }));
    expect(d.createMediaAsset).toHaveBeenNthCalledWith(2, expect.objectContaining({ kind: "video", content_sha256: null }));
    expect(d.findMediaAssetByContentSha256).toHaveBeenCalledTimes(2);
  });

  it("removes the hosted preview when the video's row can't be inserted", async () => {
    const d = deps({
      resolveUrl: vi.fn().mockResolvedValue(meta({ id: "vid3", mimeType: "video/mp4", thumbnailLink: "https://example.com/t.jpg" })),
      downloadThumbnail: vi.fn().mockResolvedValue(Buffer.from("thumb")),
      hostPreviewImage: vi.fn().mockResolvedValue({ publicUrl: "https://cdn.example/p.webp", storagePath: "p.webp" }),
      createMediaAsset: vi.fn().mockRejectedValue(new Error("duplicate key value violates unique constraint")),
    });

    await expect(importFromDrive({ fileId: "vid3" }, d)).rejects.toThrow("duplicate key");
    expect(d.removeStoredObject).toHaveBeenCalledWith("p.webp");
  });
});

describe("reimportImageFromDrive", () => {
  const OLD_URL = "https://cdn.example/media/hero_1.webp";
  const NEW_URL = "https://cdn.example/media/hero_2.webp";
  const existing = asset({ id: "a1", kind: "image", name: "hero.png", drive_file_id: "img1", hosted_url: OLD_URL });
  const stored = {
    publicUrl: NEW_URL,
    storagePath: "hero_2.webp",
    mimeType: "image/webp",
    byteSize: 99,
    width: 10,
    height: 8,
    dhash: "0f0f0f0f0f0f0f0f",
  };
  const reimportDeps = (overrides: Partial<ImportDriveDeps> = {}) =>
    deps({
      getMediaAsset: vi.fn().mockResolvedValue(existing),
      downloadFile: vi.fn().mockResolvedValue(Buffer.from("raw")),
      storeImageAtNewPath: vi.fn().mockResolvedValue(stored),
      patchMediaAssetHosted: vi.fn().mockResolvedValue(asset({ ...existing, hosted_url: NEW_URL })),
      ...overrides,
    });

  const order = (fn: unknown) => (fn as { mock: { invocationCallOrder: number[] } }).mock.invocationCallOrder[0];

  it("stores the new bytes at a new path, repoints uses, then records the new file on the row, then removes the old file", async () => {
    const d = reimportDeps();

    const result = await reimportImageFromDrive("a1", d);

    expect(d.downloadFile).toHaveBeenCalledWith("img1");
    expect(d.storeImageAtNewPath).toHaveBeenCalledWith({ bytes: Buffer.from("raw"), originalName: "hero.png" });
    expect(d.patchMediaAssetHosted).toHaveBeenCalledWith(
      "a1",
      expect.objectContaining({
        hosted_url: NEW_URL,
        mime_type: "image/webp",
        byte_size: 99,
        imported_at: expect.any(String),
        content_sha256: sha256Hex(Buffer.from("raw")),
        dhash: "0f0f0f0f0f0f0f0f",
        fingerprinted_at: expect.any(String),
      }),
    );
    expect(d.repointUses).toHaveBeenCalledWith({ oldUrl: OLD_URL, newUrl: NEW_URL, oldAssetId: null, newAssetId: null });
    expect(d.stillShownBy).toHaveBeenCalledWith(OLD_URL);
    expect(d.removeStoredObject).toHaveBeenCalledWith("hero_1.webp");
    expect(d.removeStoredObject).not.toHaveBeenCalledWith("hero_2.webp");
    expect(order(d.storeImageAtNewPath)).toBeLessThan(order(d.repointUses));
    expect(order(d.repointUses)).toBeLessThan(order(d.patchMediaAssetHosted));
    expect(order(d.patchMediaAssetHosted)).toBeLessThan(order(d.stillShownBy));
    expect(order(d.stillShownBy)).toBeLessThan(order(d.removeStoredObject));
    expect(result).toMatchObject({ oldFileKept: false, oldFileKeptReason: null });
    expect(result.asset.id).toBe("a1");
  });

  it("keeps the old file, and says why, when something still shows its URL after the repoint", async () => {
    const d = reimportDeps({ stillShownBy: vi.fn(async (url: string) => (url === OLD_URL ? "3 past orders show it" : null)) });

    const result = await reimportImageFromDrive("a1", d);

    expect(d.repointUses).toHaveBeenCalled();
    expect(d.patchMediaAssetHosted).toHaveBeenCalled();
    expect(d.removeStoredObject).not.toHaveBeenCalled();
    expect(result).toMatchObject({ oldFileKept: true, oldFileKeptReason: "3 past orders show it" });
  });

  it("keeps the old file when where it is shown can't be checked", async () => {
    const d = reimportDeps({ stillShownBy: vi.fn().mockRejectedValue(new Error("Could not read order_items.")) });

    const result = await reimportImageFromDrive("a1", d);

    expect(d.removeStoredObject).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      oldFileKept: true,
      oldFileKeptReason: "where it is shown couldn't be checked (Could not read order_items)",
    });
  });

  it("reports the old file as kept, with the storage error, when removing it fails", async () => {
    const d = reimportDeps({ removeStoredObject: vi.fn().mockRejectedValue(new Error("Object not found")) });

    const result = await reimportImageFromDrive("a1", d);

    expect(d.removeStoredObject).toHaveBeenCalledWith("hero_1.webp");
    expect(result).toMatchObject({ oldFileKept: true, oldFileKeptReason: "it couldn't be removed (Object not found)" });
  });

  it("moves every use back and removes the new file when repointing fails part way", async () => {
    const repointUses = vi
      .fn()
      .mockRejectedValueOnce(new Error("update blog_posts failed"))
      .mockResolvedValueOnce(emptyReplaceSummary());
    const d = reimportDeps({ repointUses });

    await expect(reimportImageFromDrive("a1", d)).rejects.toThrow(
      "Re-import failed: update blog_posts failed. Every use is back on the old file.",
    );
    expect(repointUses.mock.calls).toEqual([
      [{ oldUrl: OLD_URL, newUrl: NEW_URL, oldAssetId: null, newAssetId: null }],
      [{ oldUrl: NEW_URL, newUrl: OLD_URL, oldAssetId: null, newAssetId: null }],
    ]);
    expect(d.patchMediaAssetHosted).not.toHaveBeenCalled();
    expect(d.stillShownBy).toHaveBeenCalledWith(NEW_URL);
    expect(vi.mocked(d.removeStoredObject).mock.calls).toEqual([["hero_2.webp"]]);
  });

  it("moves every use back when the row can't be updated after the repoint", async () => {
    const d = reimportDeps({ patchMediaAssetHosted: vi.fn().mockRejectedValue(new Error("row locked")) });

    await expect(reimportImageFromDrive("a1", d)).rejects.toThrow("Re-import failed: row locked. Every use is back on the old file.");
    expect(d.repointUses).toHaveBeenLastCalledWith({ oldUrl: NEW_URL, newUrl: OLD_URL, oldAssetId: null, newAssetId: null });
    expect(vi.mocked(d.removeStoredObject).mock.calls).toEqual([["hero_2.webp"]]);
  });

  it("keeps the new file when something still shows it after moving uses back", async () => {
    const repointUses = vi.fn().mockRejectedValueOnce(new Error("update blog_posts failed")).mockResolvedValueOnce(emptyReplaceSummary());
    const d = reimportDeps({ repointUses, stillShownBy: vi.fn(async (url: string) => (url === NEW_URL ? "1 place still uses it" : null)) });

    await expect(reimportImageFromDrive("a1", d)).rejects.toThrow(
      "Re-import failed: update blog_posts failed. Uses were moved back to the old file, but the new file was kept because 1 place still uses it.",
    );
    expect(d.removeStoredObject).not.toHaveBeenCalled();
  });

  it("names the new file it couldn't remove after moving uses back", async () => {
    const repointUses = vi.fn().mockRejectedValueOnce(new Error("update blog_posts failed")).mockResolvedValueOnce(emptyReplaceSummary());
    const d = reimportDeps({ repointUses, removeStoredObject: vi.fn().mockRejectedValue(new Error("Object not found")) });

    await expect(reimportImageFromDrive("a1", d)).rejects.toThrow(
      "Re-import failed: update blog_posts failed. Every use is back on the old file; the new file couldn't be removed (Object not found).",
    );
    expect(d.removeStoredObject).toHaveBeenCalledWith("hero_2.webp");
  });

  it("keeps both files, and says so, when moving the uses back also fails", async () => {
    const repointUses = vi
      .fn()
      .mockRejectedValueOnce(new Error("update blog_posts failed"))
      .mockRejectedValueOnce(new Error("network down"));
    const d = reimportDeps({ repointUses });

    await expect(reimportImageFromDrive("a1", d)).rejects.toThrow(
      "Re-import failed: update blog_posts failed. Moving its uses back to the old file also failed (network down), so both the old and the new file are kept.",
    );
    expect(d.patchMediaAssetHosted).not.toHaveBeenCalled();
    expect(d.removeStoredObject).not.toHaveBeenCalled();
  });

  it("updates in place, with nothing to repoint or remove, when the asset had no hosted file", async () => {
    const d = reimportDeps({ getMediaAsset: vi.fn().mockResolvedValue({ ...existing, hosted_url: null }) });

    const result = await reimportImageFromDrive("a1", d);

    expect(d.repointUses).not.toHaveBeenCalled();
    expect(d.removeStoredObject).not.toHaveBeenCalled();
    expect(result).toMatchObject({ repointed: null, oldFileKept: false, oldFileKeptReason: null });
  });

  it("rejects video/PDF and assets without Drive id", async () => {
    const d = deps({
      getMediaAsset: vi.fn().mockResolvedValue(
        asset({ id: "v1", kind: "video", name: "clip", drive_file_id: "vid1" }),
      ),
    });
    await expect(reimportImageFromDrive("v1", d)).rejects.toMatchObject({
      code: "not_reimportable",
    });
    expect(d.downloadFile).not.toHaveBeenCalled();
  });

  it("rejects missing asset", async () => {
    const d = deps({ getMediaAsset: vi.fn().mockResolvedValue(null) });
    await expect(reimportImageFromDrive("missing", d)).rejects.toMatchObject({
      code: "not_found",
    });
  });
});

describe("slice 09 helpers", () => {
  it("storagePathFromHostedUrl takes last segment", () => {
    expect(storagePathFromHostedUrl("https://cdn/media/foo_1.webp")).toBe("foo_1.webp");
    expect(storagePathFromHostedUrl("https://cdn/media/foo_1.webp?v=2")).toBe("foo_1.webp");
  });

  it("MediaAssetInUseError carries usages", () => {
    const err = new MediaAssetInUseError([
      { type: "landing_slot", label: "Hero", ref_id: "landing_hero" },
    ]);
    expect(err.usages).toHaveLength(1);
    expect(err.message).toBe("Asset is in use");
  });
});
