import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { sha256Hex } from "@/lib/media-assets/fingerprint";
import { fakeMediaAdmin } from "./fake-media-admin";

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));

const { ingestImageAsset } = await import("@/lib/media-assets/ingest");

const PNG = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#c9a227" } }).png().toBuffer();

let db: FakeDb;

beforeEach(() => {
  db = { media_assets: [] };
});

describe("ingestImageAsset", () => {
  it("removes the uploaded object when the row insert fails, and still reports the failure", async () => {
    const { client, storage } = fakeMediaAdmin(db, { failInsertOn: "media_assets" });
    h.client = client;

    await expect(ingestImageAsset({ bytes: PNG, originalName: "hero.png" })).rejects.toThrow(
      /duplicate key value violates unique constraint/,
    );

    expect(storage.upload).toHaveBeenCalledTimes(1);
    const uploadedPath = storage.upload.mock.calls[0][0];
    expect(storage.remove).toHaveBeenCalledWith([uploadedPath]);
    expect(db.media_assets).toEqual([]);
  });

  it("keeps the uploaded object when the row is saved", async () => {
    const { client, storage } = fakeMediaAdmin(db);
    h.client = client;

    const { asset, storagePath } = await ingestImageAsset({ bytes: PNG, originalName: "hero.png", contentSha256: "e".repeat(64) });

    expect(storage.upload).toHaveBeenCalledWith(storagePath, expect.any(Buffer), expect.anything());
    expect(storage.remove).not.toHaveBeenCalled();
    expect(asset).toMatchObject({ content_sha256: "e".repeat(64), dhash: expect.stringMatching(/^[0-9a-f]{16}$/) });
    expect(db.media_assets).toHaveLength(1);
  });

  it("hashes the bytes it was given when no original hash comes with them", async () => {
    h.client = fakeMediaAdmin(db).client;
    const { asset } = await ingestImageAsset({ bytes: PNG, originalName: "public-file.png" });
    expect(asset.content_sha256).toBe(sha256Hex(PNG));
    expect(Date.parse(asset.fingerprinted_at!)).not.toBeNaN();
  });
});
