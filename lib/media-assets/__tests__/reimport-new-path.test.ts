import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { sha256Hex } from "@/lib/media-assets/fingerprint";
import { fakeMediaAdmin, PUBLIC_MEDIA } from "./fake-media-admin";

const h = vi.hoisted(() => ({ client: null as unknown, revalidateTag: vi.fn(), driveBytes: Buffer.alloc(0) }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn(async () => null) }));
vi.mock("next/cache", () => ({ revalidateTag: h.revalidateTag, unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/media-assets/drive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/media-assets/drive")>()),
  downloadFile: vi.fn(async () => h.driveBytes),
}));

const { POST } = await import("@/app/api/media-assets/[id]/reimport/route");

const ASSET_ID = "11111111-1111-4111-8111-111111111111";
const OLD_URL = `${PUBLIC_MEDIA}hero_1700000000000.webp`;

let db: FakeDb;
let storage: ReturnType<typeof fakeMediaAdmin>["storage"];

beforeEach(async () => {
  h.revalidateTag.mockClear();
  h.driveBytes = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#7a8b9c" } }).png().toBuffer();
  db = {
    media_assets: [
      {
        id: ASSET_ID,
        kind: "image",
        name: "hero.png",
        hosted_url: OLD_URL,
        drive_file_id: "1DriveHero",
        drive_url: "https://drive.google.com/file/d/1DriveHero/view",
        content_sha256: "a".repeat(64),
        dhash: "ffffffffffffffff",
        tags: [],
        created_at: "2026-11-01T00:00:00Z",
      },
    ],
    blog_posts: [
      {
        id: "blog-1",
        slug: "sleep-tips",
        image_url: OLD_URL,
        media_asset_id: ASSET_ID,
        content: { "en-US": { title: "Sleep tips", body: `![pillow](${OLD_URL})` } },
      },
    ],
    site_settings: [
      { key: "landing_hero", value: OLD_URL },
      { key: "landing_hero_asset_id", value: ASSET_ID },
    ],
    product_images: [{ id: "pimg-1", product_id: "prod-1", url: OLD_URL, media_asset_id: ASSET_ID, position: 0 }],
  };
  const fake = fakeMediaAdmin(db);
  h.client = fake.client;
  storage = fake.storage;
});

const reimport = () =>
  POST(new Request(`http://test/api/media-assets/${ASSET_ID}/reimport`, { method: "POST" }), {
    params: Promise.resolve({ id: ASSET_ID }),
  });

describe("Re-import from Drive", () => {
  it("writes a new storage path, repoints every use to it, then removes the old object", async () => {
    const res = await reimport();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(storage.upload).toHaveBeenCalledTimes(1);
    const [newPath, , uploadOpts] = storage.upload.mock.calls[0] as unknown as [string, Buffer, { upsert: boolean }];
    expect(newPath).toMatch(/^hero_\d+\.webp$/);
    expect(newPath).not.toBe("hero_1700000000000.webp");
    expect(uploadOpts.upsert).toBe(false);
    const NEW_URL = `${PUBLIC_MEDIA}${newPath}`;

    const row = db.media_assets[0];
    expect(row).toMatchObject({
      id: ASSET_ID,
      hosted_url: NEW_URL,
      mime_type: "image/webp",
      content_sha256: sha256Hex(h.driveBytes),
    });
    expect(row.dhash).toMatch(/^[0-9a-f]{16}$/);
    expect(row.dhash).not.toBe("ffffffffffffffff");

    expect(db.blog_posts[0]).toMatchObject({ image_url: NEW_URL, media_asset_id: ASSET_ID });
    expect(JSON.stringify(db.blog_posts[0].content)).toContain(NEW_URL);
    expect(JSON.stringify(db.blog_posts[0].content)).not.toContain(OLD_URL);
    expect(db.site_settings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "landing_hero", value: NEW_URL }),
        expect.objectContaining({ key: "landing_hero_asset_id", value: ASSET_ID }),
      ]),
    );
    expect(db.product_images[0]).toMatchObject({ url: NEW_URL, media_asset_id: ASSET_ID });

    expect(storage.remove).toHaveBeenCalledWith(["hero_1700000000000.webp"]);
    expect(storage.remove).not.toHaveBeenCalledWith([newPath]);
    expect(body).toMatchObject({ ok: true, asset: { id: ASSET_ID, hosted_url: NEW_URL }, oldFileKept: false });
    expect(body.repointed).toMatchObject({ blogFeatured: 1, blogInline: 1, productImages: 1, landingSlots: ["landing_hero"] });
    expect(h.revalidateTag).toHaveBeenCalled();
  });
});
