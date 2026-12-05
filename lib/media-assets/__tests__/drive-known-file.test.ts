import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import type { DriveFileMetaLike, ImportDriveDeps } from "@/lib/media-assets/import-drive";
import { fakeMediaAdmin, PUBLIC_MEDIA } from "./fake-media-admin";

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));

const registry = await import("@/lib/media-assets");
const { importFromDrive } = await import("@/lib/media-assets/import-drive");

const SHA = "9f".repeat(32);
const UPLOADED = "11111111-1111-4111-8111-111111111111";
const DRIVE_FILE: DriveFileMetaLike = {
  id: "1AbCdEfGhIjKlMnOp",
  name: "IMG_0412.JPG",
  mimeType: "image/jpeg",
  thumbnailLink: null,
  size: 3_400_000,
  webViewLink: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view",
  sha256Checksum: SHA,
  isFolder: false,
};

let db: FakeDb;
let deps: ImportDriveDeps;

beforeEach(() => {
  db = {
    media_assets: [
      {
        id: UPLOADED,
        kind: "image",
        name: "IMG_0412.JPG",
        hosted_url: `${PUBLIC_MEDIA}IMG_0412_1.webp`,
        drive_file_id: null,
        drive_url: null,
        content_sha256: SHA,
        tags: [],
        created_at: "2026-11-01T00:00:00Z",
      },
    ],
  };
  h.client = fakeMediaAdmin(db).client;
  const notCalled = (name: string) => vi.fn(async () => Promise.reject(new Error(`${name} should not run`)));
  deps = {
    resolveUrl: vi.fn(async () => DRIVE_FILE),
    downloadFile: notCalled("downloadFile"),
    downloadThumbnail: vi.fn(async () => null),
    ingestImageAsset: notCalled("ingestImageAsset"),
    hostPreviewImage: notCalled("hostPreviewImage"),
    storeImageAtNewPath: notCalled("storeImageAtNewPath"),
    removeStoredObject: notCalled("removeStoredObject"),
    createMediaAsset: notCalled("createMediaAsset"),
    getMediaAssetByDriveFileId: registry.getMediaAssetByDriveFileId,
    findMediaAssetByContentSha256: registry.findMediaAssetByContentSha256,
    recordDriveProvenance: registry.recordDriveProvenance,
    getMediaAsset: registry.getMediaAsset,
    patchMediaAssetHosted: notCalled("patchMediaAssetHosted"),
    repointUses: notCalled("repointUses"),
    stillShownBy: notCalled("stillShownBy"),
  };
});

describe("Drive import of a file someone already uploaded", () => {
  it("returns the uploaded asset as existing and records the Drive file on it", async () => {
    const result = await importFromDrive({ url: DRIVE_FILE.webViewLink! }, deps);

    expect(result.existing).toBe(true);
    expect(result.asset).toMatchObject({
      id: UPLOADED,
      drive_file_id: DRIVE_FILE.id,
      drive_url: DRIVE_FILE.webViewLink,
    });
    expect(db.media_assets).toHaveLength(1);
    expect(db.media_assets[0]).toMatchObject({ drive_file_id: DRIVE_FILE.id, drive_url: DRIVE_FILE.webViewLink });
  });

  it("finds it by Drive id the next time, without asking by hash", async () => {
    await importFromDrive({ fileId: DRIVE_FILE.id }, deps);
    const findByHash = vi.fn(registry.findMediaAssetByContentSha256);
    const again = await importFromDrive({ fileId: DRIVE_FILE.id }, { ...deps, findMediaAssetByContentSha256: findByHash });

    expect(again).toMatchObject({ existing: true, asset: { id: UPLOADED } });
    expect(findByHash).not.toHaveBeenCalled();
  });
});
