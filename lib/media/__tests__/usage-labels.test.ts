import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  indexUsages,
  listAssetUsages,
  resolveUsages,
  type AssetRef,
  type UsageConsumerRows,
} from "@/lib/media/image-usages";
import { createFakeSupabase } from "./usage-fixtures";

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/media/slide-media", () => ({
  getSlideMediaMap: () => ({}),
  SLIDE_PUBLIC_PATHS: [] as Array<{ publicPath: string; consumer: string }>,
}));

const ASSET: AssetRef = {
  id: "11111111-1111-4111-8111-111111111111",
  hosted_url: "https://cdn.example/media/premium.webp",
};
const PRODUCT_ID = "22222222-2222-4222-8222-222222222222";
const premium = {
  slug: "mpillow-premium",
  content: { "zh-CN": { title: "高级枕头" }, "en-US": { title: "Mpillow Premium", body: "Long copy" } },
};

describe("usage labels from fixture rows", () => {
  const rows: UsageConsumerRows = {
    productImages: [{ id: "pi1", product_id: PRODUCT_ID, url: ASSET.hosted_url!, product_title: "Mpillow Premium" }],
    variants: [
      {
        id: "v1",
        product_id: PRODUCT_ID,
        image_url: ASSET.hosted_url,
        title: "Grey / L",
        option1: "Grey",
        option2: "L",
        product_title: "Mpillow Premium",
      },
      { id: "v2", product_id: PRODUCT_ID, image_url: ASSET.hosted_url, title: "Default Title", product_title: "Mbolster" },
    ],
  };

  it("names the product, and the variant's product and option, with a link to the product", () => {
    expect(resolveUsages(ASSET, rows)).toEqual([
      { type: "product_image", label: "Mpillow Premium", ref_id: "pi1", href: `/settings/products/${PRODUCT_ID}` },
      { type: "product_variant", label: "Mpillow Premium · Grey / L", ref_id: "v1", href: `/settings/products/${PRODUCT_ID}` },
      { type: "product_variant", label: "Mbolster", ref_id: "v2", href: `/settings/products/${PRODUCT_ID}` },
    ]);
    expect(indexUsages([ASSET], rows).byAssetId[ASSET.id]).toEqual(resolveUsages(ASSET, rows));
  });

  it("never shows a bare id prefix when the product's name is known", () => {
    const labels = resolveUsages(ASSET, rows).map((u) => u.label);
    expect(labels.join(" ")).not.toMatch(/Product 22222222|Variant v1/);
  });
});

describe("usage labels through the consumer reads", () => {
  beforeEach(() => {
    h.client = createFakeSupabase({
      product_images: [
        { id: "pi1", product_id: PRODUCT_ID, url: ASSET.hosted_url, media_asset_id: null, products: premium },
      ],
      product_variants: [
        { id: "v1", product_id: PRODUCT_ID, image_url: ASSET.hosted_url, title: "Grey", option1: "Grey", products: [premium] },
        { id: "v-none", product_id: PRODUCT_ID, image_url: null, title: "White", option1: "White", products: premium },
      ],
      categories: [
        {
          id: "c1",
          slug: "pillows",
          image_url: null,
          media_asset_id: ASSET.id,
          content: { "en-US": { name: "Pillows", description: "" } },
        },
      ],
      landing_sections: [{ id: "s1", slug: "size-matters", content: { image: ASSET.hosted_url }, draft_content: null }],
      blog_posts: [
        { id: "b1", slug: "sleep-tips", image_url: ASSET.hosted_url, media_asset_id: null, content: { "en-US": { title: "Sleep tips", body: "" } } },
      ],
      partners: [{ id: "p1", name: "Spine Clinic", logo_url: ASSET.hosted_url, media_asset_id: null }],
      email_campaigns: [
        { id: "camp1", name: "December launch", content: { blocks: [{ type: "image", image: { asset: ASSET.id } }] } },
      ],
    }).client;
  });

  it("reads each product's name with its images and variants, and links every use", async () => {
    const usages = await listAssetUsages(ASSET);
    expect(usages).toEqual([
      { type: "blog_featured", label: "Sleep tips", ref_id: "b1", href: "/settings/blogs/b1" },
      { type: "landing_section", label: "Size matters", ref_id: "s1", href: "/settings/page-builder" },
      { type: "product_image", label: "Mpillow Premium", ref_id: "pi1", href: `/settings/products/${PRODUCT_ID}` },
      { type: "product_variant", label: "Mpillow Premium · Grey", ref_id: "v1", href: `/settings/products/${PRODUCT_ID}` },
      { type: "category", label: "Pillows", ref_id: "c1", href: "/settings/products?tab=categories" },
      { type: "partner", label: "Spine Clinic", ref_id: "p1", href: "/settings/partners" },
      { type: "email_campaign", label: "December launch", ref_id: "camp1", href: "/settings/campaigns/camp1" },
    ]);
  });
});
