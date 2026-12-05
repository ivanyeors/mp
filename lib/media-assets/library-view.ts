import { isMediaAssetKind, type MediaAssetKind } from "./types";

export type LibraryAsset = {
  id: string;
  kind: MediaAssetKind;
  name: string;
  alt_text: string | null;
  hosted_url: string | null;
  drive_url: string | null;
  drive_file_id: string | null;
  byte_size: number | null;
  width: number | null;
  height: number | null;
  folder_id: string | null;
  tags: string[];
  last_used_at: string | null;
  created_at: string;
  mime_type?: string | null;
  created_by?: string | null;
};

export type RawLibraryAsset = {
  id: string;
  name: string;
  created_at: string;
  kind?: string | null;
  alt_text?: string | null;
  hosted_url?: string | null;
  drive_url?: string | null;
  drive_file_id?: string | null;
  byte_size?: number | null;
  width?: number | null;
  height?: number | null;
  folder_id?: string | null;
  tags?: string[] | null;
  last_used_at?: string | null;
  mime_type?: string | null;
  created_by?: string | null;
};

export function toLibraryAsset(raw: RawLibraryAsset): LibraryAsset {
  return {
    id: raw.id,
    kind: isMediaAssetKind(raw.kind) ? raw.kind : "image",
    name: raw.name,
    alt_text: raw.alt_text ?? null,
    hosted_url: raw.hosted_url ?? null,
    drive_url: raw.drive_url ?? null,
    drive_file_id: raw.drive_file_id ?? null,
    byte_size: typeof raw.byte_size === "number" ? raw.byte_size : null,
    width: typeof raw.width === "number" ? raw.width : null,
    height: typeof raw.height === "number" ? raw.height : null,
    folder_id: raw.folder_id ?? null,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    last_used_at: raw.last_used_at ?? null,
    created_at: raw.created_at,
    mime_type: raw.mime_type ?? null,
    created_by: raw.created_by ?? null,
  };
}

export type KindFilter = "all" | MediaAssetKind;
export type UsageFilter = "all" | "in_use" | "unused" | "missing_alt";
export type LibrarySort =
  | "newest"
  | "oldest"
  | "name_asc"
  | "name_desc"
  | "largest"
  | "smallest"
  | "recently_used";

export const ALL_MEDIA = "all";
export const UNFILED = "unfiled";

export type LibraryFilters = {
  folder: string;
  kind: KindFilter;
  usage: UsageFilter;
  tag: string | null;
  search: string;
};

export const NO_FILTERS: LibraryFilters = {
  folder: ALL_MEDIA,
  kind: "all",
  usage: "all",
  tag: null,
  search: "",
};

export const KIND_OPTIONS: ReadonlyArray<{ value: KindFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "pdf", label: "PDFs" },
  { value: "link", label: "Links" },
];

export const USAGE_OPTIONS: ReadonlyArray<{ value: UsageFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "in_use", label: "In use" },
  { value: "unused", label: "Unused" },
  { value: "missing_alt", label: "Missing alt text" },
];

export const SORT_OPTIONS: ReadonlyArray<{ value: LibrarySort; label: string }> = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "name_desc", label: "Name Z–A" },
  { value: "largest", label: "Largest" },
  { value: "smallest", label: "Smallest" },
  { value: "recently_used", label: "Recently used" },
];

export const KIND_LABEL: Record<MediaAssetKind, string> = {
  image: "Image",
  video: "Video",
  pdf: "PDF",
  link: "Link",
};

export function matchesSearch(
  asset: Pick<LibraryAsset, "name" | "alt_text" | "tags">,
  search: string,
): boolean {
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const fields = [asset.name, asset.alt_text ?? "", ...asset.tags].map((f) => f.toLowerCase());
  return terms.every((term) => fields.some((f) => f.includes(term)));
}

export function missingAltText(asset: Pick<LibraryAsset, "kind" | "alt_text">): boolean {
  return asset.kind === "image" && !asset.alt_text?.trim();
}

function matchesFolder(asset: LibraryAsset, folder: string): boolean {
  if (folder === ALL_MEDIA) return true;
  if (folder === UNFILED) return asset.folder_id == null;
  return asset.folder_id === folder;
}

function matchesUsage(asset: LibraryAsset, usage: UsageFilter, uses: number): boolean {
  switch (usage) {
    case "in_use":
      return uses > 0;
    case "unused":
      return uses === 0;
    case "missing_alt":
      return missingAltText(asset);
    default:
      return true;
  }
}

export function filterAssets(
  assets: readonly LibraryAsset[],
  filters: LibraryFilters,
  usesOf: (asset: LibraryAsset) => number,
): LibraryAsset[] {
  return assets.filter(
    (a) =>
      matchesFolder(a, filters.folder) &&
      (filters.kind === "all" || a.kind === filters.kind) &&
      (filters.tag == null || a.tags.includes(filters.tag)) &&
      matchesSearch(a, filters.search) &&
      matchesUsage(a, filters.usage, usesOf(a)),
  );
}

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function nullsLast<T>(a: T | null, b: T | null, compare: (x: T, y: T) => number): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return compare(a, b);
}

const newestFirst = (a: LibraryAsset, b: LibraryAsset) =>
  b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);

const COMPARE: Record<LibrarySort, (a: LibraryAsset, b: LibraryAsset) => number> = {
  newest: newestFirst,
  oldest: (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  name_asc: (a, b) => byName.compare(a.name, b.name) || newestFirst(a, b),
  name_desc: (a, b) => byName.compare(b.name, a.name) || newestFirst(a, b),
  largest: (a, b) => nullsLast(a.byte_size, b.byte_size, (x, y) => y - x) || newestFirst(a, b),
  smallest: (a, b) => nullsLast(a.byte_size, b.byte_size, (x, y) => x - y) || newestFirst(a, b),
  recently_used: (a, b) =>
    nullsLast(a.last_used_at, b.last_used_at, (x, y) => y.localeCompare(x)) || newestFirst(a, b),
};

export function sortAssets(assets: readonly LibraryAsset[], sort: LibrarySort): LibraryAsset[] {
  return [...assets].sort(COMPARE[sort]);
}

export type FolderCounts = { all: number; unfiled: number; byFolder: Record<string, number> };

export function folderCounts(assets: readonly LibraryAsset[]): FolderCounts {
  const byFolder: Record<string, number> = {};
  let unfiled = 0;
  for (const a of assets) {
    if (a.folder_id == null) unfiled++;
    else byFolder[a.folder_id] = (byFolder[a.folder_id] ?? 0) + 1;
  }
  return { all: assets.length, unfiled, byFolder };
}

export function libraryTags(assets: readonly LibraryAsset[]): string[] {
  return [...new Set(assets.flatMap((a) => a.tags))].sort(byName.compare);
}

export function activeFilterCount(filters: LibraryFilters): number {
  return (
    Number(filters.kind !== "all") +
    Number(filters.usage !== "all") +
    Number(filters.tag != null) +
    Number(filters.search.trim() !== "")
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 999_500) return `${Math.round(bytes / 1000)} KB`;
  if (bytes < 999_950_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
}

export function assetDimensions(asset: Pick<LibraryAsset, "width" | "height">): string | null {
  return asset.width && asset.height ? `${asset.width}×${asset.height}` : null;
}

export function assetMetaLine(asset: LibraryAsset): string {
  if (asset.kind === "image") {
    const parts = [assetDimensions(asset), asset.byte_size != null ? formatBytes(asset.byte_size) : null];
    return parts.filter(Boolean).join(" · ") || KIND_LABEL.image;
  }
  const fromDrive = Boolean(asset.drive_url || asset.drive_file_id);
  return fromDrive ? `${KIND_LABEL[asset.kind]} · Drive link` : KIND_LABEL[asset.kind];
}

export function usesLabel(count: number): string {
  if (count === 0) return "Unused";
  return `${count} ${count === 1 ? "use" : "uses"}`;
}
