import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createFakeSupabase,
  POSTGREST_MAX_ROWS,
  type FakeRow,
  type FakeSupabaseOptions,
  type FakeTables,
} from "@/lib/media/__tests__/usage-fixtures";
import type { MediaAsset } from "@/lib/media-assets/types";

type Write =
  | { table: string; op: "update"; ids: string[]; patch: Record<string, unknown> }
  | { table: string; op: "delete"; ids: string[] }
  | { op: "remove"; bucket: string; paths: string[] };

type StorageRemove = (paths: string[]) => Promise<{ data: unknown; error: { message: string } | null }>;

const h = vi.hoisted(() => ({
  client: null as unknown,
  tableCalls: 0,
}));

vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.client }));
vi.mock("@/lib/media/slide-media", () => ({
  getSlideMediaMap: () => ({}),
  SLIDE_PUBLIC_PATHS: [] as Array<{ publicPath: string; consumer: string }>,
}));

const { bulkMediaAssets, BulkRequestError, BULK_MAX_IDS } = await import("@/lib/media-assets/bulk");

const CONSUMER_TABLES = [
  "blog_posts",
  "categories",
  "email_campaigns",
  "item_overlay_mappings",
  "items",
  "landing_sections",
  "partners",
  "partners_page",
  "product_images",
  "product_variants",
  "site_settings",
  "slide_in_sections",
];

const uuid = (n: number) => `${n.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`;
const FOLDER = "f0000000-0000-4000-8000-000000000001";
const OTHER_FOLDER = "f0000000-0000-4000-8000-000000000002";
const BASE = "https://cdn.example/storage/v1/object/public/media";

function asset(n: number, overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: uuid(n),
    kind: "image",
    name: `Photo ${n}`,
    alt_text: null,
    hosted_url: `${BASE}/photo-${n}.webp`,
    drive_file_id: null,
    drive_url: null,
    content_sha256: null,
    dhash: null,
    fingerprinted_at: null,
    mime_type: "image/webp",
    byte_size: 1000,
    width: 2400,
    height: 1600,
    folder_id: null,
    tags: [],
    imported_at: null,
    last_used_at: null,
    created_by: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

function registryQuery(table: string, rows: FakeRow[], writes: Write[], inSizes: number[]) {
  let op: "select" | "update" | "delete" = "select";
  let patch: Record<string, unknown> = {};
  let ids: string[] = [];
  let range: [number, number] | null = null;
  const predicates: Array<(row: FakeRow) => boolean> = [];
  const run = () => {
    const matched = rows.filter((row) => predicates.every((p) => p(row)));
    if (op === "update") {
      writes.push({ table, op, ids, patch });
      for (const row of matched) Object.assign(row, patch);
    }
    if (op === "delete") {
      writes.push({ table, op, ids });
      for (const row of matched) rows.splice(rows.indexOf(row), 1);
    }
    const page = range ? matched.slice(range[0], range[1] + 1) : matched;
    return { data: page.map((row) => ({ ...row })), error: null };
  };
  const query = {
    select: () => query,
    order: () => query,
    range: (from: number, to: number) => {
      range = [from, to];
      return query;
    },
    update: (next: Record<string, unknown>) => {
      op = "update";
      patch = next;
      return query;
    },
    delete: () => {
      op = "delete";
      return query;
    },
    in: (column: string, values: string[]) => {
      ids = values;
      inSizes.push(values.length);
      predicates.push((row) => values.includes(row[column] as string));
      return query;
    },
    eq: (column: string, value: string) => {
      predicates.push((row) => row[column] === value);
      return query;
    },
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: <T>(resolve: (value: ReturnType<typeof run>) => T) => Promise.resolve(run()).then(resolve),
  };
  return query;
}

function setup(
  assets: MediaAsset[],
  consumerTables: FakeTables = {},
  opts: { consumers?: FakeSupabaseOptions; remove?: StorageRemove } = {},
) {
  const registry: FakeTables = {
    media_assets: assets.map((a) => ({ ...a })),
    media_folders: [{ id: FOLDER, name: "Campaign-24" }, { id: OTHER_FOLDER, name: "Products" }],
  };
  const writes: Write[] = [];
  const inSizes: number[] = [];
  const consumers = createFakeSupabase(consumerTables, opts.consumers);
  h.client = {
    from: (table: string) => {
      h.tableCalls++;
      return table in registry
        ? registryQuery(table, registry[table], writes, inSizes)
        : consumers.client.from(table);
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          writes.push({ op: "remove", bucket, paths });
          return opts.remove ? opts.remove(paths) : { data: [], error: null };
        },
      }),
    },
  };
  return { registry, writes, inSizes, consumerReads: consumers.log };
}

beforeEach(() => {
  h.client = null;
  h.tableCalls = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("bulk move", () => {
  it("moves every asset into a folder with one update", async () => {
    const a = asset(1);
    const b = asset(2, { folder_id: OTHER_FOLDER });
    const { writes } = setup([a, b]);

    const result = await bulkMediaAssets({ action: "move", ids: [b.id, a.id], folderId: FOLDER });

    expect(writes).toEqual([
      { table: "media_assets", op: "update", ids: [b.id, a.id], patch: { folder_id: FOLDER } },
    ]);
    expect(result).toEqual({
      assets: [
        { ...b, folder_id: FOLDER },
        { ...a, folder_id: FOLDER },
      ],
      missing: [],
    });
  });

  it("moves to Unfiled with folderId null", async () => {
    const a = asset(1, { folder_id: FOLDER });
    const { writes } = setup([a]);

    const result = await bulkMediaAssets({ action: "move", ids: [a.id], folderId: null });

    expect(writes).toEqual([
      { table: "media_assets", op: "update", ids: [a.id], patch: { folder_id: null } },
    ]);
    expect(result).toEqual({ assets: [{ ...a, folder_id: null }], missing: [] });
  });

  it("refuses a folder that does not exist, and moves nothing", async () => {
    const a = asset(1);
    const { writes } = setup([a]);

    const err = await bulkMediaAssets({
      action: "move",
      ids: [a.id],
      folderId: "f0000000-0000-4000-8000-0000000000ff",
    }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(BulkRequestError);
    expect(err).toMatchObject({ message: "That folder does not exist" });
    expect(writes).toEqual([]);
  });
});

describe("bulk tags", () => {
  it("add_tags then remove_tags leave each asset's other tags in place", async () => {
    const a = asset(1, { tags: ["sofa", "2026"] });
    const b = asset(2, { tags: [] });
    const c = asset(3, { tags: ["studio"] });
    setup([a, b, c]);

    const added = await bulkMediaAssets({
      action: "add_tags",
      ids: [a.id, b.id, c.id],
      tags: [" Shoot ", "SOFA", "shoot"],
    });
    expect(added).toEqual({
      assets: [
        { ...a, tags: ["sofa", "2026", "shoot"] },
        { ...b, tags: ["shoot", "sofa"] },
        { ...c, tags: ["studio", "shoot", "sofa"] },
      ],
      missing: [],
    });

    const removed = await bulkMediaAssets({
      action: "remove_tags",
      ids: [a.id, b.id, c.id],
      tags: ["Sofa"],
    });
    expect(removed).toEqual({
      assets: [
        { ...a, tags: ["2026", "shoot"] },
        { ...b, tags: ["shoot"] },
        { ...c, tags: ["studio", "shoot"] },
      ],
      missing: [],
    });
  });

  it("writes only assets whose tags change, one update per resulting tag set", async () => {
    const a = asset(1, { tags: ["shoot"] });
    const b = asset(2, { tags: [] });
    const c = asset(3, { tags: [] });
    const { writes } = setup([a, b, c]);

    const result = await bulkMediaAssets({ action: "add_tags", ids: [a.id, b.id, c.id], tags: ["shoot"] });

    expect(writes).toEqual([
      { table: "media_assets", op: "update", ids: [b.id, c.id], patch: { tags: ["shoot"] } },
    ]);
    expect(result).toEqual({
      assets: [a, { ...b, tags: ["shoot"] }, { ...c, tags: ["shoot"] }],
      missing: [],
    });
  });
});

describe("bulk requests are checked before anything is read or written", () => {
  const id = uuid(1);
  const tooMany = Array.from({ length: BULK_MAX_IDS + 1 }, (_, i) => uuid(i + 1));

  it.each([
    ["not an object", [id], "Send a JSON object"],
    ["an unknown action", { action: "archive", ids: [id] }, "action must be move, add_tags, remove_tags or delete"],
    ["no ids", { action: "delete" }, "ids must list 1 to 500 assets"],
    ["empty ids", { action: "delete", ids: [] }, "ids must list 1 to 500 assets"],
    ["501 ids", { action: "delete", ids: tooMany }, "ids must list 1 to 500 assets"],
    ["an id that is not a uuid", { action: "delete", ids: [id, "hero.webp"] }, "ids[1] is not an asset id"],
    ["an id that is not a string", { action: "move", ids: [7], folderId: null }, "ids[0] is not an asset id"],
    ["an upper-case id", { action: "delete", ids: ["ABCDEF01-0000-4000-8000-000000000000"] }, "ids[0] is not an asset id"],
    ["a repeated id", { action: "delete", ids: [id, uuid(2), id] }, "ids[2] repeats an earlier id"],
    ["a move without folderId", { action: "move", ids: [id] }, "folderId must be a folder id, or null for Unfiled"],
    ["a move to a folder name", { action: "move", ids: [id], folderId: "Products" }, "folderId must be a folder id, or null for Unfiled"],
    ["no tags", { action: "add_tags", ids: [id] }, "tags must be a list of words"],
    ["tags that are not words", { action: "add_tags", ids: [id], tags: [1] }, "tags must be a list of words"],
    ["empty tags", { action: "add_tags", ids: [id], tags: [] }, "Give at least one tag"],
    ["blank tags", { action: "remove_tags", ids: [id], tags: ["  ", ""] }, "Give at least one tag"],
  ])("refuses %s", async (_name, body, reason) => {
    setup([asset(1)]);
    const err = await bulkMediaAssets(body).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BulkRequestError);
    expect(err).toMatchObject({ message: reason });
    expect(h.tableCalls).toBe(0);
  });

  it("accepts exactly 500 ids", async () => {
    setup([]);
    const ids = tooMany.slice(0, BULK_MAX_IDS);
    await expect(bulkMediaAssets({ action: "move", ids, folderId: null })).resolves.toEqual({
      assets: [],
      missing: ids,
    });
  });
});

describe("bulk delete", () => {
  const unused = [asset(1), asset(2), asset(3)];
  const usedByBlog = asset(4, { name: "Blog hero" });
  const usedByCampaign = asset(5, { name: "Launch banner" });
  const consumerTables: FakeTables = {
    blog_posts: [
      {
        id: "b1",
        slug: "sleep-tips",
        image_url: usedByBlog.hosted_url,
        content: { "en-US": { title: "Sleep tips", body: "" } },
        media_asset_id: null,
      },
    ],
    email_campaigns: [
      {
        id: "c1",
        name: "December launch",
        content: { v: 1, blocks: [{ id: "a", type: "image", image: { asset: usedByCampaign.id, alt: "" } }] },
      },
    ],
  };

  it("deletes the unused, skips the used with their usages, and scans usage once", async () => {
    const all = [unused[0], usedByBlog, unused[1], usedByCampaign, unused[2]];
    const { registry, writes, consumerReads } = setup(all, consumerTables);

    const result = await bulkMediaAssets({ action: "delete", ids: all.map((a) => a.id) });

    expect(result).toEqual({
      deleted: unused.map((a) => a.id),
      skipped: [
        {
          id: usedByBlog.id,
          name: "Blog hero",
          usages: [{ type: "blog_featured", label: "Sleep tips", ref_id: "b1", href: "/settings/blogs/b1" }],
          deletable: true,
        },
        {
          id: usedByCampaign.id,
          name: "Launch banner",
          usages: [{ type: "email_campaign", label: "December launch", ref_id: "c1", href: "/settings/campaigns/c1" }],
          deletable: false,
        },
      ],
      missing: [],
      orphanedFiles: [],
    });
    expect(writes).toEqual([
      { table: "media_assets", op: "delete", ids: unused.map((a) => a.id) },
      { op: "remove", bucket: "media", paths: ["photo-1.webp", "photo-2.webp", "photo-3.webp"] },
    ]);
    expect(registry.media_assets.map((row) => row.id)).toEqual([usedByBlog.id, usedByCampaign.id]);
    expect(consumerReads.map((q) => q.table).sort()).toEqual(CONSUMER_TABLES);
  });

  it("always skips an asset an Email campaign uses, and deletes nothing when all are used", async () => {
    const { writes } = setup([usedByCampaign], consumerTables);

    const result = await bulkMediaAssets({ action: "delete", ids: [usedByCampaign.id] });

    expect(result).toMatchObject({ deleted: [], skipped: [{ id: usedByCampaign.id, deletable: false }] });
    expect(writes).toEqual([]);
  });

  it.each(["item_overlay_mappings", "blog_posts", "email_campaigns"])(
    "refuses the whole batch, deleting nothing, when %s cannot be read",
    async (table) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const { writes, registry } = setup([...unused, usedByBlog], consumerTables, {
        consumers: { failTables: [table] },
      });

      await expect(
        bulkMediaAssets({ action: "delete", ids: [...unused, usedByBlog].map((a) => a.id) }),
      ).rejects.toThrow(`Could not read ${table} to check where media is used`);

      expect(writes).toEqual([]);
      expect(registry.media_assets).toHaveLength(4);
    },
  );

  it("reads a consumer table past the 1,000-row page and skips an asset used only there", async () => {
    const overlayOnly = asset(6, { name: "Cover overlay" });
    const overlays = Array.from({ length: POSTGREST_MAX_ROWS + 5 }, (_, i) => ({
      item_id: i + 1,
      media_asset_id: i === POSTGREST_MAX_ROWS + 2 ? overlayOnly.id : uuid(9000 + i),
      items: { name: `Cover ${i + 1}` },
    }));
    const { writes, consumerReads } = setup([unused[0], overlayOnly], {
      item_overlay_mappings: overlays,
    });

    const result = await bulkMediaAssets({ action: "delete", ids: [unused[0].id, overlayOnly.id] });

    expect(result).toMatchObject({
      deleted: [unused[0].id],
      skipped: [
        {
          id: overlayOnly.id,
          usages: [
            {
              type: "item_overlay",
              label: "Overlay: Cover 1003",
              ref_id: "1003",
              href: "/settings/inventory/configure?tab=visualize",
            },
          ],
          deletable: true,
        },
      ],
    });
    expect(writes.filter((w) => w.op === "delete")).toEqual([
      { table: "media_assets", op: "delete", ids: [unused[0].id] },
    ]);
    const overlayPages = consumerReads.filter((q) => q.table === "item_overlay_mappings");
    expect(overlayPages.map((q) => [q.order, q.range, q.returned])).toEqual([
      ["item_id", [0, 999], 1000],
      ["item_id", [1000, 1999], 5],
    ]);
  });

  it.each([
    ["answers an error", async () => ({ data: null, error: { message: "Object store unavailable" } })],
    ["throws", async () => Promise.reject(new Error("socket hang up"))],
  ] as Array<[string, StorageRemove]>)(
    "still reports the deleted rows when removing their files %s, and names the orphaned files",
    async (_name, remove) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const { registry } = setup(unused, {}, { remove });

      const result = await bulkMediaAssets({ action: "delete", ids: unused.map((a) => a.id) });

      const paths = ["photo-1.webp", "photo-2.webp", "photo-3.webp"];
      expect(result).toEqual({
        deleted: unused.map((a) => a.id),
        skipped: [],
        missing: [],
        orphanedFiles: paths,
      });
      expect(registry.media_assets).toEqual([]);
      expect(error).toHaveBeenCalledTimes(1);
      expect(String(error.mock.calls[0][0])).toContain(paths.join(", "));
    },
  );
});

describe("ids that match no row", () => {
  const gone = uuid(77);

  it("are listed as missing by delete, move and the tag actions", async () => {
    const a = asset(1);
    setup([a]);

    await expect(bulkMediaAssets({ action: "move", ids: [gone, a.id], folderId: FOLDER })).resolves.toEqual({
      assets: [{ ...a, folder_id: FOLDER }],
      missing: [gone],
    });
    await expect(bulkMediaAssets({ action: "add_tags", ids: [a.id, gone], tags: ["shoot"] })).resolves.toEqual({
      assets: [{ ...a, folder_id: FOLDER, tags: ["shoot"] }],
      missing: [gone],
    });
    await expect(bulkMediaAssets({ action: "remove_tags", ids: [gone], tags: ["shoot"] })).resolves.toEqual({
      assets: [],
      missing: [gone],
    });
    await expect(bulkMediaAssets({ action: "delete", ids: [gone, a.id] })).resolves.toEqual({
      deleted: [a.id],
      skipped: [],
      missing: [gone],
      orphanedFiles: [],
    });
  });
});

describe("no .in() list is longer than 100 ids", () => {
  const many = Array.from({ length: 250 }, (_, i) => asset(i + 1, { tags: i % 2 ? ["old"] : [] }));
  const ids = many.map((a) => a.id);

  it.each([
    ["move", { action: "move", ids, folderId: FOLDER }],
    ["add_tags", { action: "add_tags", ids, tags: ["shoot"] }],
    ["remove_tags", { action: "remove_tags", ids, tags: ["old"] }],
    ["delete", { action: "delete", ids }],
  ])("%s over 250 ids", async (action, body) => {
    const { inSizes, registry, writes } = setup(many);

    const result = await bulkMediaAssets(body);

    expect(inSizes.length).toBeGreaterThan(2);
    expect(Math.max(...inSizes)).toBeLessThanOrEqual(100);
    if (action === "delete") {
      expect(result).toMatchObject({ deleted: ids, missing: [] });
      expect(registry.media_assets).toEqual([]);
      expect(writes.filter((w) => w.op === "remove").flatMap((w) => ("paths" in w ? w.paths : []))).toHaveLength(250);
    } else {
      expect(result).toMatchObject({ missing: [] });
      expect((result as { assets: MediaAsset[] }).assets.map((a) => a.id)).toEqual(ids);
    }
  });
});
