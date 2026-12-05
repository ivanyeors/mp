import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { fakeMediaAdmin } from "@/lib/media-assets/__tests__/fake-media-admin";

const h = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));

const { runReplaceEverywhere } = await import("@/lib/media/replace");
const { listAssetUsages } = await import("@/lib/media/image-usages");

const OLD_URL = "https://cdn.test/media/hero_1.webp";
const NEW_URL = "https://cdn.test/media/hero_2.webp";
const VIDEO_USED = "a0000000-0000-4000-8000-000000000101";
const VIDEO_NEW = "a0000000-0000-4000-8000-000000000102";

let db: FakeDb;

const id = (prefix: string, n: number) => `${prefix}-${String(n).padStart(4, "0")}`;

describe("Replace everywhere reads every row, not only the first page", () => {
  beforeEach(() => {
    db = {
      product_images: Array.from({ length: 1500 }, (_, i) => ({
        id: id("pimg", i),
        product_id: "prod-1",
        url: i === 1400 ? OLD_URL : `https://cdn.test/media/other_${i}.webp`,
        media_asset_id: null,
      })),
      blog_posts: Array.from({ length: 1200 }, (_, i) => ({
        id: id("post", i),
        slug: `post-${i}`,
        image_url: null,
        media_asset_id: null,
        content: { "en-US": { title: `Post ${i}`, body: i === 1100 ? `![hero](${OLD_URL})` : "No pictures." } },
      })),
    };
    h.client = fakeMediaAdmin(db, { maxRows: 1000 }).client;
  });

  it("repoints a use that sits past the first 1,000 rows", async () => {
    const summary = await runReplaceEverywhere({ oldUrl: OLD_URL, newUrl: NEW_URL });

    expect(db.product_images[1400].url).toBe(NEW_URL);
    expect(JSON.stringify(db.blog_posts[1100].content)).toContain(NEW_URL);
    expect(summary).toMatchObject({ productImages: 1, blogInline: 1 });
  });
});

describe("Replace everywhere by asset id reaches every use the usage scan counts", () => {
  beforeEach(() => {
    db = {
      blog_posts: [
        {
          id: "a0000000-0000-4000-8000-00000000b001",
          slug: "sample-draft-what-a-fitting-looks-like",
          status: "draft",
          content: {
            "en-US": {
              title: "Sample draft: what a fitting looks like",
              description: "A sample draft for the media library preview.",
              sub_header: "",
              body: "## Before you come in\n\n![Measuring neck depth](/NeckDepth.webp)\n\nSample text for the preview only.",
              seo_keywords: [],
              video: { media_asset_id: VIDEO_USED },
            },
          },
          image_url: "/basic-mpillow.webp",
          media_asset_id: null,
        },
        {
          id: "b0000000-0000-4000-8000-00000000b002",
          slug: "fitting-video-in-body",
          content: { "en-US": { title: "Fitting video", body: `Watch it:\n\n<video data-asset="${VIDEO_USED}"></video>` } },
          image_url: null,
          media_asset_id: null,
        },
      ],
      site_settings: [
        { key: "landing_fitting_video", value: VIDEO_USED },
        { key: "landing_tour_asset_id", value: VIDEO_USED },
      ],
      landing_sections: [{ id: "sec-1", slug: "fitting", content: { video: { assetId: VIDEO_USED } }, draft_content: null }],
      slide_in_sections: [
        { id: "slide-1", page: "premium", slug: "fitting", content: { media: { assetId: VIDEO_USED } }, draft_content: null },
      ],
      partners_page: [{ id: "pp-1", content: { hero: { media_asset_id: VIDEO_USED } } }],
      product_images: [{ id: "pimg-1", product_id: "prod-1", url: "/clip-poster.webp", media_asset_id: VIDEO_USED }],
      categories: [{ id: "cat-1", slug: "pillows", content: {}, image_url: null, media_asset_id: VIDEO_USED }],
      partners: [{ id: "partner-1", name: "Clinic", logo_url: null, media_asset_id: VIDEO_USED }],
      items: [{ id: 7, name: "Mpillow Premium", primary_media_asset_id: VIDEO_USED }],
      item_overlay_mappings: [{ item_id: 7, media_asset_id: VIDEO_USED }],
      email_campaigns: [
        { id: "camp-1", name: "December fitting", content: { blocks: [{ image: { asset: VIDEO_USED } }] } },
      ],
    };
    h.client = fakeMediaAdmin(db).client;
  });

  it("leaves no use on the old video but the email campaign, and moves the rest to the new one", async () => {
    const before = await listAssetUsages({ id: VIDEO_USED, hosted_url: null });
    expect(before.length).toBeGreaterThan(10);
    expect(before.map((u) => u.type)).toEqual(expect.arrayContaining(["blog_inline", "email_campaign"]));

    await runReplaceEverywhere({ oldUrl: "", newUrl: "", oldAssetId: VIDEO_USED, newAssetId: VIDEO_NEW });

    const left = await listAssetUsages({ id: VIDEO_USED, hosted_url: null });
    expect(left.map((u) => u.type)).toEqual(["email_campaign"]);
    const moved = await listAssetUsages({ id: VIDEO_NEW, hosted_url: null });
    expect(moved.map((u) => `${u.type}:${u.ref_id}`).sort()).toEqual(
      before
        .filter((u) => u.type !== "email_campaign")
        .map((u) => `${u.type}:${u.ref_id}`)
        .sort(),
    );
    expect(db.blog_posts[1].content).toEqual({
      "en-US": { title: "Fitting video", body: `Watch it:\n\n<video data-asset="${VIDEO_NEW}"></video>` },
    });
    expect(db.site_settings).toEqual([
      expect.objectContaining({ key: "landing_fitting_video", value: VIDEO_NEW }),
      expect.objectContaining({ key: "landing_tour_asset_id", value: VIDEO_NEW }),
    ]);
  });
});
