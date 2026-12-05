import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  run: vi.fn(),
  invalidate: vi.fn(),
  assets: new Map<string, { id: string; kind: string; hosted_url: string | null }>(),
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn(async () => null) }));
vi.mock("@/lib/media/replace", () => ({ runReplaceEverywhere: h.run }));
vi.mock("@/lib/media/replace-caches", () => ({ invalidateReplaceEverywhereCaches: h.invalidate }));
vi.mock("@/lib/media-assets", () => ({ getMediaAsset: vi.fn(async (id: string) => h.assets.get(id) ?? null) }));

const { POST } = await import("@/app/api/media/replace/route");

const OLD_ID = "11111111-1111-4111-8111-111111111111";
const NEW_ID = "22222222-2222-4222-8222-222222222222";
const PDF_ID = "33333333-3333-4333-8333-333333333333";
const GONE_ID = "44444444-4444-4444-8444-444444444444";

const post = (body: unknown) =>
  POST(new Request("http://test/api/media/replace", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  h.run.mockReset().mockResolvedValue({ blogFeatured: 1 });
  h.invalidate.mockReset();
  h.assets.clear();
  h.assets.set(OLD_ID, { id: OLD_ID, kind: "image", hosted_url: "https://cdn/a.webp" });
  h.assets.set(NEW_ID, { id: NEW_ID, kind: "image", hosted_url: "https://cdn/b.webp" });
  h.assets.set(PDF_ID, { id: PDF_ID, kind: "pdf", hosted_url: null });
});

describe("POST /api/media/replace", () => {
  it("replaces a video or PDF by asset id alone, with no URL to rewrite", async () => {
    const res = await post({ oldUrl: "", newUrl: "", oldAssetId: OLD_ID, newAssetId: NEW_ID });

    expect(res.status).toBe(200);
    expect(h.run).toHaveBeenCalledWith({ oldUrl: "", newUrl: "", oldAssetId: OLD_ID, newAssetId: NEW_ID });
    expect(h.invalidate).toHaveBeenCalledTimes(1);
  });

  it("replaces an image by URL and id together", async () => {
    await post({ oldUrl: "https://cdn/a.webp", newUrl: "https://cdn/b.webp", oldAssetId: OLD_ID, newAssetId: NEW_ID });

    expect(h.run).toHaveBeenCalledWith({
      oldUrl: "https://cdn/a.webp",
      newUrl: "https://cdn/b.webp",
      oldAssetId: OLD_ID,
      newAssetId: NEW_ID,
    });
  });

  it("refuses ids that are not asset ids when there are no URLs", async () => {
    const res = await post({ oldAssetId: "a1", newAssetId: "a2" });

    expect(res.status).toBe(400);
    expect(h.run).not.toHaveBeenCalled();
  });

  it("refuses an id that is not in the library", async () => {
    const res = await post({ oldUrl: "", newUrl: "", oldAssetId: OLD_ID, newAssetId: GONE_ID });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/no longer in the library/);
    expect(h.run).not.toHaveBeenCalled();
  });

  it("refuses replacing one kind with another", async () => {
    const res = await post({ oldUrl: "", newUrl: "", oldAssetId: OLD_ID, newAssetId: PDF_ID });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Choose another image to replace it with.");
    expect(h.run).not.toHaveBeenCalled();
  });

  it("refuses URLs that are not the files' own", async () => {
    const res = await post({ oldUrl: "https://cdn/x.webp", newUrl: "https://cdn/b.webp", oldAssetId: OLD_ID, newAssetId: NEW_ID });

    expect(res.status).toBe(400);
    expect(h.run).not.toHaveBeenCalled();
  });

  it("refuses replacing a file with itself", async () => {
    const res = await post({ oldUrl: "https://cdn/a.webp", newUrl: "https://cdn/a.webp", oldAssetId: OLD_ID, newAssetId: OLD_ID });

    expect(res.status).toBe(400);
    expect(h.run).not.toHaveBeenCalled();
  });
});
