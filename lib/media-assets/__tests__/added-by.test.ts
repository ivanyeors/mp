import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import type { DriveFileMeta } from "@/lib/media-assets/drive";
import { fakeMediaAdmin } from "./fake-media-admin";

const MEMBER_ID = "22222222-2222-4222-8222-222222222222";

const h = vi.hoisted(() => ({
  client: null as unknown,
  file: null as unknown,
  driveBytes: Buffer.alloc(0),
}));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async () => null),
  requireAdminContext: vi.fn(async () => ({ memberId: MEMBER_ID, role: "owner" })),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/media-assets/drive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/media-assets/drive")>()),
  resolveUrl: vi.fn(async () => h.file),
  downloadFile: vi.fn(async () => h.driveBytes),
  downloadThumbnail: vi.fn(async () => null),
}));

const { POST: importDrive } = await import("@/app/api/media/import/drive/route");
const { GET: getAsset } = await import("@/app/api/media-assets/[id]/route");
const { memberDisplayName } = await import("@/lib/staff/member-name");

let db: FakeDb;

const driveFile = (over: Partial<DriveFileMeta>) =>
  ({
    id: "1DriveFile",
    name: "Hero.png",
    mimeType: "image/png",
    thumbnailLink: null,
    size: 1234,
    webViewLink: "https://drive.google.com/file/d/1DriveFile/view",
    sha256Checksum: null,
    isFolder: false,
    ...over,
  }) as DriveFileMeta;

const postImport = () =>
  importDrive(
    new Request("http://test/api/media/import/drive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileId: "1DriveFile" }),
    }),
  );

const readAsset = (id: string) =>
  getAsset(new Request(`http://test/api/media-assets/${id}`), { params: Promise.resolve({ id }) });

beforeEach(async () => {
  h.driveBytes = await sharp({ create: { width: 20, height: 10, channels: 3, background: "#123456" } }).png().toBuffer();
  db = {
    media_assets: [],
    admin_users: [{ id: MEMBER_ID, email: "sam@mpillow.test" }],
    mp_staff: [],
  };
  h.client = fakeMediaAdmin(db).client;
});

describe("created_by on Drive imports", () => {
  it("records the signed-in member on an imported image", async () => {
    h.file = driveFile({});
    const res = await postImport();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.existing).toBe(false);
    expect(db.media_assets).toHaveLength(1);
    expect(db.media_assets[0]).toMatchObject({ kind: "image", created_by: MEMBER_ID });
  });

  it("records the signed-in member on an imported video link", async () => {
    h.file = driveFile({ name: "Walkthrough.mp4", mimeType: "video/mp4" });
    const res = await postImport();

    expect(res.status).toBe(200);
    expect(db.media_assets[0]).toMatchObject({ kind: "video", created_by: MEMBER_ID });
  });
});

describe("who added a file", () => {
  it("names the member by their one Staff profile", async () => {
    db.mp_staff = [
      { id: "s1", name: "Sam Tan", admin_user_id: MEMBER_ID, archived_at: null },
      { id: "s2", name: "Old profile", admin_user_id: MEMBER_ID, archived_at: "2026-01-01T00:00:00Z" },
    ];
    h.file = driveFile({});
    const { asset } = await (await postImport()).json();

    const body = await (await readAsset(asset.id)).json();

    expect(body.ok).toBe(true);
    expect(body.added_by).toBe("Sam Tan");
  });

  it("falls back to the member's email when there is no single live profile", async () => {
    expect(await memberDisplayName(MEMBER_ID)).toBe("sam@mpillow.test");
    db.mp_staff = [
      { id: "s1", name: "Sam Tan", admin_user_id: MEMBER_ID, archived_at: null },
      { id: "s2", name: "Sam (shop)", admin_user_id: MEMBER_ID, archived_at: null },
    ];
    expect(await memberDisplayName(MEMBER_ID)).toBe("sam@mpillow.test");
  });

  it("sends no name for a file nobody is recorded as adding", async () => {
    db.media_assets = [{ id: "a-old", kind: "image", name: "Old.webp", created_by: null, tags: [] }];

    const body = await (await readAsset("a-old")).json();

    expect(body.added_by).toBeNull();
  });
});
