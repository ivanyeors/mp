import { describe, expect, it } from "vitest";
import {
  NO_FILTERS,
  UNFILED,
  activeFilterCount,
  assetMetaLine,
  filterAssets,
  folderCounts,
  formatBytes,
  libraryTags,
  matchesSearch,
  sortAssets,
  toLibraryAsset,
  usesLabel,
  type LibraryAsset,
  type LibraryFilters,
} from "@/lib/media-assets/library-view";

const asset = (over: Partial<LibraryAsset> & { id: string }): LibraryAsset => ({
  kind: "image",
  name: over.id,
  alt_text: "described",
  hosted_url: `https://cdn.test/${over.id}.webp`,
  drive_url: null,
  drive_file_id: null,
  mime_type: null,
  byte_size: null,
  width: null,
  height: null,
  folder_id: null,
  tags: [],
  last_used_at: null,
  created_at: "2026-11-01T00:00:00Z",
  ...over,
});

const hero = asset({
  id: "hero",
  name: "Hero banner.webp",
  alt_text: "A grey Mpillow on a bed",
  folder_id: "f-campaign",
  tags: ["campaign", "hero"],
  byte_size: 312_000,
  width: 2400,
  height: 1600,
  created_at: "2026-11-03T00:00:00Z",
  last_used_at: "2026-11-20T00:00:00Z",
});
const side = asset({
  id: "side",
  name: "side-sleep 10.jpg",
  alt_text: null,
  folder_id: "f-products",
  tags: ["lifestyle"],
  byte_size: 90_000,
  created_at: "2026-11-02T00:00:00Z",
  last_used_at: "2026-11-25T00:00:00Z",
});
const side2 = asset({
  id: "side2",
  name: "side-sleep 2.jpg",
  alt_text: "   ",
  folder_id: null,
  byte_size: null,
  created_at: "2026-11-04T00:00:00Z",
});
const video = asset({
  id: "video",
  kind: "video",
  name: "Fitting walkthrough",
  alt_text: null,
  hosted_url: null,
  drive_url: "https://drive.google.com/file/d/v1/view",
  drive_file_id: "v1",
  byte_size: 48_000_000,
  created_at: "2026-10-01T00:00:00Z",
});
const pdf = asset({
  id: "pdf",
  kind: "pdf",
  name: "Care guide",
  alt_text: null,
  hosted_url: null,
  drive_url: "https://drive.google.com/file/d/p1/view",
  drive_file_id: "p1",
  folder_id: "f-products",
  tags: ["care"],
  created_at: "2026-09-01T00:00:00Z",
});
const link = asset({
  id: "link",
  kind: "link",
  name: "Press kit",
  alt_text: null,
  hosted_url: null,
  created_at: "2026-08-01T00:00:00Z",
});
const all = [hero, side, side2, video, pdf, link];

const uses: Record<string, number> = { hero: 3, video: 1 };
const usesOf = (a: LibraryAsset) => uses[a.id] ?? 0;
const view = (patch: Partial<LibraryFilters>) =>
  filterAssets(all, { ...NO_FILTERS, ...patch }, usesOf).map((a) => a.id);

describe("library filters", () => {
  it("keeps everything with no filters", () => {
    expect(view({})).toEqual(all.map((a) => a.id));
  });

  it("filters by a folder, and by Unfiled", () => {
    expect(view({ folder: "f-products" })).toEqual(["side", "pdf"]);
    expect(view({ folder: UNFILED })).toEqual(["side2", "video", "link"]);
  });

  it("filters by kind, including links", () => {
    expect(view({ kind: "image" })).toEqual(["hero", "side", "side2"]);
    expect(view({ kind: "video" })).toEqual(["video"]);
    expect(view({ kind: "pdf" })).toEqual(["pdf"]);
    expect(view({ kind: "link" })).toEqual(["link"]);
  });

  it("filters by usage, counting a use however it was found", () => {
    expect(view({ usage: "in_use" })).toEqual(["hero", "video"]);
    expect(view({ usage: "unused" })).toEqual(["side", "side2", "pdf", "link"]);
  });

  it("Missing alt text finds images with no or blank alt text, not videos or PDFs", () => {
    expect(view({ usage: "missing_alt" })).toEqual(["side", "side2"]);
  });

  it("filters by tag", () => {
    expect(view({ tag: "hero" })).toEqual(["hero"]);
    expect(view({ tag: "care" })).toEqual(["pdf"]);
    expect(view({ tag: "missing" })).toEqual([]);
  });

  it("combines filters", () => {
    expect(view({ folder: "f-products", kind: "image" })).toEqual(["side"]);
    expect(view({ folder: UNFILED, usage: "in_use" })).toEqual(["video"]);
  });
});

describe("library search", () => {
  it("matches the name, case-insensitively", () => {
    expect(view({ search: "HERO BANNER" })).toEqual(["hero"]);
  });

  it("matches alt text", () => {
    expect(view({ search: "grey mpillow" })).toEqual(["hero"]);
  });

  it("matches a tag that is not in the name or alt text", () => {
    expect(hero.name.toLowerCase()).not.toContain("campaign");
    expect(hero.alt_text!.toLowerCase()).not.toContain("campaign");
    expect(view({ search: "campaign" })).toEqual(["hero"]);
    expect(view({ search: "lifestyle" })).toEqual(["side"]);
  });

  it("needs every word to match somewhere", () => {
    expect(view({ search: "side 10" })).toEqual(["side"]);
    expect(view({ search: "hero lifestyle" })).toEqual([]);
  });

  it("ignores blank search", () => {
    expect(matchesSearch(link, "   ")).toBe(true);
  });
});

describe("library sort", () => {
  const sorted = (sort: Parameters<typeof sortAssets>[1]) => sortAssets(all, sort).map((a) => a.id);

  it("sorts by date added", () => {
    expect(sorted("newest")).toEqual(["side2", "hero", "side", "video", "pdf", "link"]);
    expect(sorted("oldest")).toEqual(["link", "pdf", "video", "side", "hero", "side2"]);
  });

  it("sorts by name, numbers in order and case ignored", () => {
    expect(sorted("name_asc")).toEqual(["pdf", "video", "hero", "link", "side2", "side"]);
    expect(sorted("name_desc")).toEqual(["side", "side2", "link", "hero", "video", "pdf"]);
  });

  it("Largest puts a null byte_size last", () => {
    expect(sorted("largest")).toEqual(["video", "hero", "side", "side2", "pdf", "link"]);
  });

  it("Smallest also puts a null byte_size last", () => {
    expect(sorted("smallest")).toEqual(["side", "hero", "video", "side2", "pdf", "link"]);
  });

  it("Recently used puts never-used files last, newest first among them", () => {
    expect(sorted("recently_used")).toEqual(["side", "hero", "side2", "video", "pdf", "link"]);
  });

  it("does not change the list it was given", () => {
    const before = all.map((a) => a.id);
    sortAssets(all, "name_desc");
    expect(all.map((a) => a.id)).toEqual(before);
  });
});

describe("library counts and labels", () => {
  it("counts files per folder, unfiled and in all", () => {
    expect(folderCounts(all)).toEqual({
      all: 6,
      unfiled: 3,
      byFolder: { "f-campaign": 1, "f-products": 2 },
    });
  });

  it("lists every tag once, A–Z", () => {
    expect(libraryTags(all)).toEqual(["campaign", "care", "hero", "lifestyle"]);
  });

  it("counts active filters, not the folder", () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...NO_FILTERS, folder: "f-products" })).toBe(0);
    expect(activeFilterCount({ folder: UNFILED, kind: "pdf", usage: "unused", tag: "care", search: " x " })).toBe(4);
  });

  it("writes the meta line for images and Drive files", () => {
    expect(assetMetaLine(hero)).toBe("2400×1600 · 312 KB");
    expect(assetMetaLine(side)).toBe("90 KB");
    expect(assetMetaLine(side2)).toBe("Image");
    expect(assetMetaLine(pdf)).toBe("PDF · Drive link");
    expect(assetMetaLine(video)).toBe("Video · Drive link");
    expect(assetMetaLine(link)).toBe("Link");
  });

  it("formats sizes", () => {
    expect(formatBytes(820)).toBe("820 B");
    expect(formatBytes(312_400)).toBe("312 KB");
    expect(formatBytes(999_600)).toBe("1.0 MB");
    expect(formatBytes(48_000_000)).toBe("48.0 MB");
  });

  it("labels uses", () => {
    expect(usesLabel(0)).toBe("Unused");
    expect(usesLabel(1)).toBe("1 use");
    expect(usesLabel(3)).toBe("3 uses");
  });

  it("fills missing fields from the API with nulls and an image kind", () => {
    expect(
      toLibraryAsset({ id: "x", name: "x.webp", created_at: "2026-11-01T00:00:00Z", kind: "bogus" }),
    ).toMatchObject({ kind: "image", alt_text: null, tags: [], byte_size: null, folder_id: null });
  });
});
