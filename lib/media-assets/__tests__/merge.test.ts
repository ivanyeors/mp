import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import type { MediaAsset } from "@/lib/media-assets/types";
import { fakeMediaAdmin, PUBLIC_MEDIA } from "./fake-media-admin";

const h = vi.hoisted(() => ({ client: null as unknown, revalidateTag: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn(async () => null) }));
vi.mock("next/cache", () => ({ revalidateTag: h.revalidateTag, unstable_cache: <T>(fn: T) => fn }));

const { mergeMediaAssets, mergedMetadata, MergeRequestError } = await import("@/lib/media-assets/merge");
const { indexAssetsByPublicTag } = await import("@/lib/media/migrate-public");
const { planSlideMigration } = await import("@/lib/media/slide-media");
const { POST } = await import("@/app/api/media-assets/merge/route");

const KEEPER = "11111111-1111-4111-8111-111111111111";
const DUP = "22222222-2222-4222-8222-222222222222";
const IN_CAMPAIGN = "33333333-3333-4333-8333-333333333333";
const UNUSED = "44444444-4444-4444-8444-444444444444";
const VIDEO = "55555555-5555-4555-8555-555555555555";

const KEEPER_URL = `${PUBLIC_MEDIA}keeper_1.webp`;
const DUP_URL = `${PUBLIC_MEDIA}dup_2.webp`;

function row(partial: Partial<MediaAsset> & Pick<MediaAsset, "id">): MediaAsset {
  return {
    kind: "image",
    name: `${partial.id}.webp`,
    alt_text: null,
    hosted_url: `${PUBLIC_MEDIA}${partial.id}.webp`,
    drive_file_id: null,
    drive_url: null,
    mime_type: "image/webp",
    byte_size: 1000,
    width: 1200,
    height: 800,
    folder_id: null,
    tags: [],
    content_sha256: null,
    dhash: null,
    fingerprinted_at: null,
    imported_at: null,
    last_used_at: null,
    created_by: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...partial,
  };
}

let db: FakeDb;
let storage: ReturnType<typeof fakeMediaAdmin>["storage"];

function seed(opts: Parameters<typeof fakeMediaAdmin>[1] = {}) {
  db = {
    media_assets: [
      row({ id: KEEPER, hosted_url: KEEPER_URL, tags: ["pillow"] }),
      row({ id: DUP, hosted_url: DUP_URL, tags: ["hero", "pillow"], alt_text: "Mpillow Premium on a made bed", folder_id: "folder-products" }),
      row({ id: IN_CAMPAIGN, tags: ["launch"], alt_text: "Campaign alt" }),
      row({ id: UNUSED }),
      row({ id: VIDEO, kind: "video", hosted_url: null, drive_file_id: "vid1" }),
    ],
    blog_posts: [
      {
        id: "blog-1",
        slug: "sleep-tips",
        image_url: DUP_URL,
        media_asset_id: DUP,
        content: { "en-US": { title: "Sleep tips", body: `Our pick: ![pillow](${DUP_URL})` } },
      },
    ],
    site_settings: [
      { key: "landing_hero", value: DUP_URL },
      { key: "landing_hero_asset_id", value: DUP },
      { key: "landing_founder", value: `${PUBLIC_MEDIA}someone-else.webp` },
    ],
    product_images: [{ id: "pimg-1", product_id: "prod-1", url: DUP_URL, media_asset_id: DUP, position: 0 }],
    items: [
      { id: 7, name: "Satin White Cover", primary_media_asset_id: DUP },
      { id: 8, name: "Fibrecool Case", primary_media_asset_id: null },
    ],
    item_overlay_mappings: [
      { item_id: 7, media_asset_id: DUP, color: null, fit: null },
      { item_id: 9, media_asset_id: null, color: "#1f2a44", fit: null },
    ],
    email_campaigns: [
      { id: "camp-1", name: "December launch", content: { blocks: [{ type: "image", image: { asset: IN_CAMPAIGN } }] } },
    ],
  };
  const fake = fakeMediaAdmin(db, opts);
  h.client = fake.client;
  storage = fake.storage;
}

const asset = (id: string) => db.media_assets.find((a) => a.id === id) as MediaAsset | undefined;

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  h.revalidateTag.mockClear();
  seed();
});

describe("mergeMediaAssets", () => {
  it("points every use at the keeper, unions tags, fills empty alt and folder, and deletes the duplicate", async () => {
    const { results } = await mergeMediaAssets({ keeperId: KEEPER, duplicateIds: [DUP] });

    expect(results).toEqual([{ id: DUP, outcome: "merged" }]);
    expect(db.blog_posts[0]).toMatchObject({ image_url: KEEPER_URL, media_asset_id: KEEPER });
    expect(JSON.stringify(db.blog_posts[0].content)).toContain(KEEPER_URL);
    expect(JSON.stringify(db.blog_posts[0].content)).not.toContain(DUP_URL);
    expect(db.site_settings.find((s) => s.key === "landing_hero")?.value).toBe(KEEPER_URL);
    expect(db.site_settings.find((s) => s.key === "landing_hero_asset_id")?.value).toBe(KEEPER);
    expect(db.site_settings.find((s) => s.key === "landing_founder")?.value).toBe(`${PUBLIC_MEDIA}someone-else.webp`);
    expect(db.product_images[0]).toMatchObject({ url: KEEPER_URL, media_asset_id: KEEPER });
    expect(db.items).toEqual([
      { id: 7, name: "Satin White Cover", primary_media_asset_id: KEEPER },
      { id: 8, name: "Fibrecool Case", primary_media_asset_id: null },
    ]);
    expect(db.item_overlay_mappings).toEqual([
      { item_id: 7, media_asset_id: KEEPER, color: null, fit: null },
      { item_id: 9, media_asset_id: null, color: "#1f2a44", fit: null },
    ]);

    expect(asset(KEEPER)).toMatchObject({
      tags: ["pillow", "hero"],
      alt_text: "Mpillow Premium on a made bed",
      folder_id: "folder-products",
    });
    expect(asset(DUP)).toBeUndefined();
    expect(storage.remove).toHaveBeenCalledWith(["dup_2.webp"]);
  });

  it("keeps a duplicate an Email campaign uses, reports its uses, and still merges the rest of the batch", async () => {
    const { results } = await mergeMediaAssets({ keeperId: KEEPER, duplicateIds: [IN_CAMPAIGN, DUP, UNUSED] });

    expect(results).toEqual([
      {
        id: IN_CAMPAIGN,
        outcome: "kept",
        usages: [{ type: "email_campaign", label: "December launch", ref_id: "camp-1", href: "/settings/campaigns/camp-1" }],
      },
      { id: DUP, outcome: "merged" },
      { id: UNUSED, outcome: "merged" },
    ]);
    expect(asset(IN_CAMPAIGN)).toBeDefined();
    expect(asset(DUP)).toBeUndefined();
    expect(asset(UNUSED)).toBeUndefined();
    expect(asset(KEEPER)).toMatchObject({ tags: ["pillow", "launch", "hero"], alt_text: "Campaign alt" });
  });

  it("stops only the duplicate whose step fails", async () => {
    seed({ failUpdateOn: "items" });
    const { results } = await mergeMediaAssets({ keeperId: KEEPER, duplicateIds: [DUP, UNUSED] });

    expect(results[0]).toMatchObject({ id: DUP, outcome: "failed", error: expect.stringContaining("items") });
    expect(results[1]).toEqual({ id: UNUSED, outcome: "merged" });
    expect(asset(DUP)).toBeDefined();
    expect(asset(KEEPER)?.tags).toEqual(["pillow"]);
  });

  it("refuses kinds that differ, a keeper among the duplicates, an unknown id and more than 50 ids, changing nothing", async () => {
    const before = JSON.stringify(db);
    const unknown = "66666666-6666-4666-8666-666666666666";
    const tooMany = Array.from({ length: 51 }, (_, i) => `77777777-7777-4777-8777-${String(i).padStart(12, "0")}`);

    for (const body of [
      { keeperId: KEEPER, duplicateIds: [VIDEO] },
      { keeperId: KEEPER, duplicateIds: [DUP, KEEPER] },
      { keeperId: KEEPER, duplicateIds: [unknown] },
      { keeperId: unknown, duplicateIds: [DUP] },
      { keeperId: KEEPER, duplicateIds: tooMany },
      { keeperId: KEEPER, duplicateIds: [] },
      { keeperId: "not-an-id", duplicateIds: [DUP] },
    ]) {
      await expect(mergeMediaAssets(body), JSON.stringify(body).slice(0, 80)).rejects.toBeInstanceOf(MergeRequestError);
    }
    expect(JSON.stringify(db)).toBe(before);
  });
});

describe("mergeMediaAssets: public-file migration tags", () => {
  const NECK_DEPTH = { publicPath: "/NeckDepth.webp", consumer: "premium" };

  it("leaves a duplicate's public: tag behind, so a later slide migration never takes the keeper for that public file", async () => {
    asset(DUP)!.tags = ["hero", "public:/neckdepth.webp"];
    expect(planSlideMigration({ paths: [NECK_DEPTH], existingByTag: indexAssetsByPublicTag(db.media_assets as MediaAsset[]) }).assets[0])
      .toMatchObject({ status: "reuse", assetId: DUP });

    const { results } = await mergeMediaAssets({ keeperId: KEEPER, duplicateIds: [DUP] });

    expect(results).toEqual([{ id: DUP, outcome: "merged" }]);
    expect(asset(KEEPER)?.tags).toEqual(["pillow", "hero"]);
    const existingByTag = indexAssetsByPublicTag(db.media_assets as MediaAsset[]);
    expect(existingByTag.has("public:/neckdepth.webp")).toBe(false);
    expect(planSlideMigration({ paths: [NECK_DEPTH], existingByTag }).assets[0]).toMatchObject({ status: "ingest" });
  });

  it("keeps the keeper's own public: tag", () => {
    const keeper = row({ id: KEEPER, tags: ["public:/basic-mpillow.webp"] });
    const duplicate = row({ id: DUP, tags: ["public:/001.webp", "basic"] });
    expect(mergedMetadata(keeper, duplicate)).toEqual({ tags: ["public:/basic-mpillow.webp", "basic"] });
    expect(mergedMetadata(keeper, row({ id: DUP, tags: ["public:/001.webp"] }))).toBeNull();
  });
});

describe("mergeMediaAssets: files with no hosted URL (videos, PDFs)", () => {
  const CLIP = "88888888-8888-4888-8888-888888888888";
  const CLIP_PREVIEW = `${PUBLIC_MEDIA}clip-preview.webp`;
  const MANUAL = "99999999-9999-4999-8999-999999999999";
  const MANUAL_COPY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  it("points uses by id at the keeper and deletes the duplicate when neither has a hosted file", async () => {
    db.media_assets.push(
      row({ id: MANUAL, kind: "pdf", hosted_url: null, drive_file_id: "pdf1" }),
      row({ id: MANUAL_COPY, kind: "pdf", hosted_url: null, drive_file_id: "pdf2", tags: ["care"] }),
    );
    db.items.push({ id: 10, name: "Care card", primary_media_asset_id: MANUAL_COPY });
    db.item_overlay_mappings.push({ item_id: 10, media_asset_id: MANUAL_COPY, color: null, fit: null });
    const settingsBefore = JSON.stringify(db.site_settings);

    const { results } = await mergeMediaAssets({ keeperId: MANUAL, duplicateIds: [MANUAL_COPY] });

    expect(results).toEqual([{ id: MANUAL_COPY, outcome: "merged" }]);
    expect(db.items.find((i) => i.id === 10)?.primary_media_asset_id).toBe(MANUAL);
    expect(db.item_overlay_mappings.find((m) => m.item_id === 10)?.media_asset_id).toBe(MANUAL);
    expect(JSON.stringify(db.site_settings)).toBe(settingsBefore);
    expect(asset(MANUAL)?.tags).toEqual(["care"]);
    expect(asset(MANUAL_COPY)).toBeUndefined();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it("keeps the duplicate, reporting the use, when a use by its URL alone remains after its id uses moved", async () => {
    db.media_assets.push(row({ id: CLIP, kind: "video", hosted_url: CLIP_PREVIEW, drive_file_id: "vid2" }));
    db.items.push({ id: 11, name: "Unboxing clip", primary_media_asset_id: CLIP });
    db.blog_posts.push({ id: "blog-2", slug: "unboxing", image_url: CLIP_PREVIEW, media_asset_id: null, content: {} });

    const { results } = await mergeMediaAssets({ keeperId: VIDEO, duplicateIds: [CLIP] });

    expect(results).toEqual([
      { id: CLIP, outcome: "kept", usages: [expect.objectContaining({ type: "blog_featured", ref_id: "blog-2" })] },
    ]);
    expect(db.items.find((i) => i.id === 11)?.primary_media_asset_id).toBe(VIDEO);
    expect(db.blog_posts.find((b) => b.id === "blog-2")?.image_url).toBe(CLIP_PREVIEW);
    expect(asset(CLIP)).toBeDefined();
    expect(storage.remove).not.toHaveBeenCalled();
  });
});

describe("POST /api/media-assets/merge", () => {
  const post = (body: unknown) =>
    POST(new Request("http://x/api/media-assets/merge", { method: "POST", body: JSON.stringify(body) }));

  it("answers 400 when the kinds differ", async () => {
    const res = await post({ keeperId: KEEPER, duplicateIds: [VIDEO] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Only files of the same kind can be merged" });
    expect(asset(VIDEO)).toBeDefined();
  });

  it("answers 400 for a keeper among the duplicates, and for more than 50 ids", async () => {
    expect((await post({ keeperId: KEEPER, duplicateIds: [KEEPER] })).status).toBe(400);
    const tooMany = Array.from({ length: 51 }, (_, i) => `77777777-7777-4777-8777-${String(i).padStart(12, "0")}`);
    expect((await post({ keeperId: KEEPER, duplicateIds: tooMany })).status).toBe(400);
  });

  it("invalidates every cached reader of a table the merge rewrites", async () => {
    const res = await post({ keeperId: KEEPER, duplicateIds: [DUP] });
    expect(res.status).toBe(200);
    expect(h.revalidateTag.mock.calls.map(([tag]) => tag).sort()).toEqual(
      ["blog-posts", "categories", "locations", "site-settings", "slide-in-sections"],
    );
  });

  it("invalidates them even when a step fails part-way", async () => {
    seed({ failUpdateOn: "items" });
    const res = await post({ keeperId: KEEPER, duplicateIds: [DUP] });
    expect((await res.json()).results[0]).toMatchObject({ outcome: "failed" });
    expect(db.site_settings.find((s) => s.key === "landing_hero")?.value).toBe(KEEPER_URL);
    expect(h.revalidateTag.mock.calls.map(([tag]) => tag)).toContain("site-settings");
  });

  it("returns each duplicate's outcome", async () => {
    const res = await post({ keeperId: KEEPER, duplicateIds: [DUP, IN_CAMPAIGN] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results.map((r: { id: string; outcome: string }) => [r.id, r.outcome])).toEqual([
      [DUP, "merged"],
      [IN_CAMPAIGN, "kept"],
    ]);
  });
});

describe("mergedMetadata", () => {
  it("fills alt text and folder only where the keeper's are empty, and adds only new tags", () => {
    const keeper = row({ id: KEEPER, alt_text: "Kept alt", folder_id: "folder-a", tags: ["pillow"] });
    const duplicate = row({ id: DUP, alt_text: "Other alt", folder_id: "folder-b", tags: ["pillow"] });
    expect(mergedMetadata(keeper, duplicate)).toBeNull();

    const blankKeeper = row({ id: KEEPER, alt_text: "  ", tags: ["pillow"] });
    expect(mergedMetadata(blankKeeper, duplicate)).toEqual({
      alt_text: "Other alt",
      folder_id: "folder-b",
    });
    expect(mergedMetadata(keeper, row({ id: DUP, tags: ["Hero", "pillow"] }))).toEqual({ tags: ["pillow", "hero"] });
  });
});
