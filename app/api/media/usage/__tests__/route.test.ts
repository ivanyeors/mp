import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeTables } from "@/lib/media/__tests__/usage-fixtures";

const h = vi.hoisted(() => ({ client: null as unknown, assets: [] as unknown[] }));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => null }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/media/slide-media", () => ({ getSlideMediaMap: () => ({}), SLIDE_PUBLIC_PATHS: [] }));
vi.mock("@/lib/media-assets", () => ({ listMediaAssets: async () => h.assets }));

const { GET } = await import("@/app/api/media/usage/route");

const VIDEO = { id: "a0000000-0000-4000-8000-0000000000v1", hosted_url: null, kind: "video" };
const PHOTO = { id: "a0000000-0000-4000-8000-0000000000p1", hosted_url: "https://cdn.test/photo.webp", kind: "image" };

const tables: FakeTables = {
  blog_posts: [
    {
      id: "post-1",
      slug: "how-a-fitting-works",
      image_url: PHOTO.hosted_url,
      media_asset_id: null,
      content: {
        "en-US": { title: "How a fitting works", body: "", video: { media_asset_id: VIDEO.id } },
      },
    },
  ],
};

describe("GET /api/media/usage", () => {
  beforeEach(() => {
    h.client = createFakeSupabase(tables).client;
    h.assets = [VIDEO, PHOTO];
  });

  it("returns uses by asset id, so a Drive video with no hosted URL counts as used", async () => {
    const res = await GET(new Request("http://localhost/api/media/usage"));
    const body = await res.json();

    expect(body.ok).toBe(true);
    expect(body.byAssetId[VIDEO.id]).toEqual([
      { type: "blog_inline", label: "How a fitting works", ref_id: "post-1", href: "/settings/blogs/post-1" },
    ]);
    expect(Object.values(body.usages).flat()).not.toContainEqual(
      expect.objectContaining({ type: "blog_inline" }),
    );
  });

  it("still returns uses by hosted URL for the pickers that read them", async () => {
    const res = await GET(new Request("http://localhost/api/media/usage"));
    const body = await res.json();

    expect(body.usages[PHOTO.hosted_url]).toEqual([
      { type: "blog_featured", label: "How a fitting works", ref_id: "post-1", href: "/settings/blogs/post-1" },
    ]);
    expect(body.byAssetId[PHOTO.id]).toEqual(body.usages[PHOTO.hosted_url]);
  });
});
