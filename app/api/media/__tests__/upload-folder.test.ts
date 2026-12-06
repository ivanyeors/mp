import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { fakeMediaAdmin } from "@/lib/media-assets/__tests__/fake-media-admin";

const h = vi.hoisted(() => ({ client: null as unknown, memberId: null as string | null }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async () => null),
  getAdminContext: vi.fn(async () => (h.memberId ? { memberId: h.memberId } : null)),
}));

const { POST } = await import("@/app/api/media/route");

const PNG = await sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 200, g: 120, b: 40 } } })
  .png()
  .toBuffer();

const CAMPAIGN = "44444444-4444-4444-8444-444444444444";
const MEMBER = "55555555-5555-4555-8555-555555555555";

let db: FakeDb;
let storage: ReturnType<typeof fakeMediaAdmin>["storage"];

beforeEach(() => {
  h.memberId = MEMBER;
  db = { media_assets: [], media_folders: [{ id: CAMPAIGN, name: "Campaign-24" }] };
  const fake = fakeMediaAdmin(db);
  h.client = fake.client;
  storage = fake.storage;
});

function upload(fields: Record<string, string> = {}) {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(PNG)], "shoot.png", { type: "image/png" }));
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return POST(new Request("http://x/api/media", { method: "POST", body: form }));
}

describe("POST /api/media folder and author", () => {
  it("stores the folder being viewed and the signed-in admin as who added it", async () => {
    const res = await upload({ folder_id: CAMPAIGN });

    expect(res.status).toBe(200);
    expect((await res.json()).asset).toMatchObject({ folder_id: CAMPAIGN, created_by: MEMBER });
    expect(db.media_assets).toHaveLength(1);
    expect(db.media_assets[0]).toMatchObject({ folder_id: CAMPAIGN, created_by: MEMBER });
  });

  it("takes who added it from the session, never from a created_by field in the form", async () => {
    const someoneElse = "77777777-7777-4777-8777-777777777777";
    const res = await upload({ folder_id: CAMPAIGN, created_by: someoneElse });

    expect(res.status).toBe(200);
    expect(db.media_assets).toHaveLength(1);
    expect(db.media_assets[0].created_by).toBe(MEMBER);
    expect((await res.json()).asset.created_by).toBe(MEMBER);
  });

  it("leaves a file unfiled when no folder is sent, still recording who added it", async () => {
    const res = await upload();

    expect(res.status).toBe(200);
    expect(db.media_assets[0]).toMatchObject({ folder_id: null, created_by: MEMBER });
  });

  it("refuses a folder id that isn't a uuid or isn't a folder, before storing anything", async () => {
    for (const folder_id of ["not-a-folder", "66666666-6666-4666-8666-666666666666", "' or 1=1 --"]) {
      const res = await upload({ folder_id });
      expect(res.status, folder_id).toBe(400);
      expect((await res.json()).error).toBe("That folder does not exist");
    }
    expect(storage.upload).not.toHaveBeenCalled();
    expect(db.media_assets).toHaveLength(0);
  });

  it("refuses a file sent in place of the folder id", async () => {
    const form = new FormData();
    form.set("file", new File([new Uint8Array(PNG)], "shoot.png", { type: "image/png" }));
    form.set("folder_id", new File([CAMPAIGN], CAMPAIGN));
    const res = await POST(new Request("http://x/api/media", { method: "POST", body: form }));

    expect(res.status).toBe(400);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("answers 401 and stores nothing when there is no admin session to name", async () => {
    h.memberId = null;
    const res = await upload({ folder_id: CAMPAIGN });

    expect(res.status).toBe(401);
    expect(storage.upload).not.toHaveBeenCalled();
    expect(db.media_assets).toHaveLength(0);
  });
});
