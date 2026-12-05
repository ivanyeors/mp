import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { sha256Hex } from "@/lib/media-assets/fingerprint";
import { fakeMediaAdmin, PUBLIC_MEDIA } from "@/lib/media-assets/__tests__/fake-media-admin";

const h = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async () => null),
  getAdminContext: vi.fn(async () => ({ memberId: "33333333-3333-4333-8333-333333333333" })),
}));

const { POST } = await import("@/app/api/media/route");

const PNG = await sharp({
  create: { width: 64, height: 48, channels: 3, background: { r: 40, g: 90, b: 160 } },
})
  .composite([{ input: Buffer.from('<svg width="32" height="48"><rect width="32" height="48" fill="#f4f1e8"/></svg>'), left: 0, top: 0 }])
  .png()
  .toBuffer();
const PNG_SHA = sha256Hex(PNG);
const BROWSER_SHA = "c".repeat(64);

const EXISTING = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "image",
  name: "Mpillow Premium hero.png",
  hosted_url: `${PUBLIC_MEDIA}hero_1.webp`,
  content_sha256: PNG_SHA,
  tags: [],
  created_at: "2026-01-01T00:00:00Z",
};

let db: FakeDb;
let storage: ReturnType<typeof fakeMediaAdmin>["storage"];

beforeEach(() => {
  db = {
    media_assets: [
      { ...EXISTING },
      { ...EXISTING, id: "22222222-2222-4222-8222-222222222222", hosted_url: `${PUBLIC_MEDIA}orig_2.webp`, content_sha256: BROWSER_SHA },
    ],
  };
  const fake = fakeMediaAdmin(db);
  h.client = fake.client;
  storage = fake.storage;
});

function upload(fields: Record<string, string> = {}, bytes: Buffer = PNG) {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], "hero.png", { type: "image/png" }));
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return POST(new Request("http://x/api/media", { method: "POST", body: form }));
}

describe("POST /api/media with a file already in the library", () => {
  it("answers 409 with the existing asset and writes nothing, hashing the received bytes when the form has no hash", async () => {
    const res = await upload();

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.duplicate).toMatchObject({ id: EXISTING.id, content_sha256: PNG_SHA });
    expect(body.error).toContain("Mpillow Premium hero.png");
    expect(storage.upload).not.toHaveBeenCalled();
    expect(db.media_assets).toHaveLength(2);
  });

  it("matches on the browser's hash of the original when the form carries one", async () => {
    const res = await upload({ content_sha256: BROWSER_SHA.toUpperCase() });

    expect(res.status).toBe(409);
    expect((await res.json()).duplicate.id).toBe("22222222-2222-4222-8222-222222222222");
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("uploads anyway with allow_duplicate=1, storing the hash, dHash and fingerprint time", async () => {
    const res = await upload({ allow_duplicate: "1" });

    expect(res.status).toBe(200);
    expect(storage.upload).toHaveBeenCalledTimes(1);
    const created = (await res.json()).asset;
    expect(created).toMatchObject({ kind: "image", content_sha256: PNG_SHA, width: 64, height: 48 });
    expect(created.dhash).toMatch(/^[0-9a-f]{16}$/);
    expect(Date.parse(created.fingerprinted_at)).not.toBeNaN();
    expect(db.media_assets).toHaveLength(3);
  });

  it("uploads a new file, keeping the browser's hash rather than the resized bytes' hash", async () => {
    const fresh = "d".repeat(64);
    const res = await upload({ content_sha256: fresh });

    expect(res.status).toBe(200);
    expect((await res.json()).asset.content_sha256).toBe(fresh);
    expect(storage.upload).toHaveBeenCalledTimes(1);
  });

  it("refuses a malformed content_sha256 before storing anything", async () => {
    const res = await upload({ content_sha256: "not-a-hash" });

    expect(res.status).toBe(400);
    expect(storage.upload).not.toHaveBeenCalled();
    expect(db.media_assets).toHaveLength(2);
  });
});
