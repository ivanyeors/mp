import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  grants: new Set<string>(),
  list: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({ admin: true }) }));
vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async (permission: string) =>
    h.grants.has(permission) ? null : NextResponse.json({ error: "You don't have permission to do this" }, { status: 403 }),
  ),
}));
vi.mock("@/lib/media-assets/google-profile", async (original) => ({
  ...(await original<typeof import("@/lib/media-assets/google-profile")>()),
  listProfilePhotos: h.list,
  addProfilePhoto: h.add,
  removeProfilePhoto: h.remove,
}));

const { GET, POST, DELETE } = await import("@/app/api/media/google-profile/route");
const { ProfilePhotoError } = await import("@/lib/media-assets/google-profile");

const NAME = "accounts/123/locations/456/media/abc";
const post = (body: unknown) =>
  POST(new Request("http://x/api/media/google-profile", { method: "POST", body: JSON.stringify(body) }));
const del = (name: string) =>
  DELETE(new Request(`http://x/api/media/google-profile?name=${encodeURIComponent(name)}`, { method: "DELETE" }));

beforeEach(() => {
  vi.clearAllMocks();
  h.grants = new Set(["media", "media-edit"]);
  h.list.mockResolvedValue({ connected: true, photos: [], total: 0 });
  h.add.mockResolvedValue({ name: NAME });
  h.remove.mockResolvedValue(undefined);
});

describe("/api/media/google-profile", () => {
  it("lets Staff who can only view Media read the photos, and change nothing", async () => {
    h.grants = new Set(["media"]);

    expect(await (await GET()).json()).toEqual({ ok: true, connected: true, photos: [], total: 0 });
    expect((await post({ asset_id: "a1", category: "PRODUCT" })).status).toBe(403);
    expect((await del(NAME)).status).toBe(403);
    expect(h.add).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("refuses Staff without Media before Google is read", async () => {
    h.grants = new Set();
    expect((await GET()).status).toBe(403);
    expect(h.list).not.toHaveBeenCalled();
  });

  it("adds the chosen library image as the chosen kind of photo", async () => {
    const res = await post({ asset_id: "a1", category: "PRODUCT" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, photo: { name: NAME } });
    expect(h.add).toHaveBeenCalledWith({ admin: true }, { assetId: "a1", category: "PRODUCT" });
  });

  it("removes the photo named in the address", async () => {
    expect(await (await del(NAME)).json()).toEqual({ ok: true });
    expect(h.remove).toHaveBeenCalledWith(NAME);
  });

  it("answers with the reason and status a refusal carries", async () => {
    h.add.mockRejectedValue(new ProfilePhotoError(400, "Choose what the photo shows."));
    const res = await post({ asset_id: "a1" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Choose what the photo shows." });
  });

  it("keeps an unexpected failure's detail out of the answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.list.mockRejectedValue(new Error("refresh token rt-secret was rejected"));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Couldn't read the photos on Google." });
  });
});
