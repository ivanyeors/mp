"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { formatAdminDate } from "@/lib/format/admin-date";
import {
  KIND_LABEL,
  assetDimensions,
  formatBytes,
  usesLabel,
  type LibraryAsset,
  type LibrarySort,
} from "@/lib/media-assets/library-view";
import type { MediaFolderRow } from "../use-media-library";
import { AssetThumb } from "./asset-thumb";
import { SelectCheckbox, openOrToggle, type SelectProps } from "./selectable";

const CELL = "px-2 py-2 align-middle first:pl-3 last:pr-3";
const MAX_TAGS = 3;

function SortableHeader({
  label,
  sort,
  ascending,
  descending,
  firstClick,
  onSortChange,
}: {
  label: string;
  sort: LibrarySort;
  ascending: LibrarySort;
  descending: LibrarySort;
  firstClick: "ascending" | "descending";
  onSortChange: (sort: LibrarySort) => void;
}) {
  const direction = sort === ascending ? "ascending" : sort === descending ? "descending" : undefined;
  const next =
    direction === "ascending"
      ? descending
      : direction === "descending"
        ? ascending
        : firstClick === "ascending"
          ? ascending
          : descending;
  const Icon = direction === "ascending" ? ArrowUp : direction === "descending" ? ArrowDown : ArrowUpDown;
  return (
    <th scope="col" aria-sort={direction} className={`${CELL} font-medium`}>
      <button
        type="button"
        onClick={() => onSortChange(next)}
        className="-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {label}
        <Icon className="size-3.5" aria-hidden />
      </button>
    </th>
  );
}

export function AssetTable({
  assets,
  folders,
  usesCount,
  usageLoading,
  sort,
  onSortChange,
  onOpen,
  actions,
  selected,
  onToggle,
  onToggleAll,
}: {
  assets: LibraryAsset[];
  folders: MediaFolderRow[];
  usesCount: (asset: LibraryAsset) => number;
  usageLoading: boolean;
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  onOpen: (id: string) => void;
  actions: (asset: LibraryAsset) => ReactNode;
  onToggleAll: () => void;
} & SelectProps) {
  const folderName = new Map(folders.map((f) => [f.id, f.name]));
  const header = { sort, onSortChange };
  const selecting = selected.size > 0;
  const allSelected = selecting && assets.every((a) => selected.has(a.id));

  return (
    <div className="relative overflow-x-auto rounded-lg border">
      <table
        aria-busy={usageLoading || undefined}
        data-selecting={selecting || undefined}
        className="group/table w-full min-w-[52rem] text-sm data-[selecting]:select-none"
      >
        <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className={`${CELL} w-[5.5rem]`}>
              <span className="flex items-center">
                <SelectCheckbox
                  label={`Select all ${assets.length} files`}
                  checked={allSelected ? true : selecting ? "indeterminate" : false}
                  onToggle={onToggleAll}
                />
              </span>
            </th>
            <SortableHeader label="Name" ascending="name_asc" descending="name_desc" firstClick="ascending" {...header} />
            <th scope="col" className={`${CELL} font-medium`}>Kind</th>
            <th scope="col" className={`${CELL} font-medium`}>Dimensions</th>
            <SortableHeader label="Size" ascending="smallest" descending="largest" firstClick="descending" {...header} />
            <th scope="col" className={`${CELL} font-medium`}>Folder</th>
            <th scope="col" className={`${CELL} font-medium`}>Tags</th>
            <th scope="col" className={`${CELL} font-medium`}>Uses</th>
            <SortableHeader label="Added" ascending="oldest" descending="newest" firstClick="descending" {...header} />
            <th scope="col" className={`${CELL} w-12`}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {assets.map((asset) => {
            const extraTags = asset.tags.length - MAX_TAGS;
            return (
              <tr
                key={asset.id}
                data-selected={selected.has(asset.id) || undefined}
                className="group/row hover:bg-muted/30 data-[selected]:bg-primary/5 dark:data-[selected]:bg-primary/10"
              >
                <td className={CELL}>
                  <span className="flex items-center gap-3">
                    <span
                      data-slot="asset-select"
                      className="flex transition-opacity [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 group-data-[selecting]/table:opacity-100"
                    >
                      <SelectCheckbox
                        label={`Select ${asset.name}`}
                        checked={selected.has(asset.id)}
                        onToggle={(range) => onToggle(asset.id, range)}
                      />
                    </span>
                    <span className="relative block size-10 shrink-0 overflow-hidden rounded-md bg-muted">
                      <AssetThumb asset={asset} sizes="40px" iconClassName="size-4" />
                    </span>
                  </span>
                </td>
                <td className={`${CELL} w-full max-w-0`}>
                  <button
                    type="button"
                    {...openOrToggle(asset.id, selecting, onOpen, onToggle)}
                    title={asset.name}
                    className="block max-w-full truncate rounded-sm text-left font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {asset.name}
                  </button>
                </td>
                <td className={`${CELL} whitespace-nowrap text-muted-foreground`}>
                  <span className="block">{KIND_LABEL[asset.kind]}</span>
                  {asset.kind !== "image" && (asset.drive_url || asset.drive_file_id) && (
                    <span className="block text-xs">Drive link</span>
                  )}
                </td>
                <td className={`${CELL} whitespace-nowrap tabular-nums`}>{assetDimensions(asset) ?? "—"}</td>
                <td className={`${CELL} whitespace-nowrap tabular-nums`}>
                  {asset.byte_size != null ? formatBytes(asset.byte_size) : "—"}
                </td>
                <td className={`${CELL} whitespace-nowrap`}>
                  {asset.folder_id ? (
                    <span className="block max-w-32 truncate" title={folderName.get(asset.folder_id)}>
                      {folderName.get(asset.folder_id) ?? "—"}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Unfiled</span>
                  )}
                </td>
                <td className={CELL}>
                  <span className="flex flex-wrap gap-1">
                    {asset.tags.slice(0, MAX_TAGS).map((tag) => (
                      <span key={tag} className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[11px]">
                        {tag}
                      </span>
                    ))}
                    {extraTags > 0 && <span className="px-1 text-[11px] text-muted-foreground">+{extraTags}</span>}
                  </span>
                </td>
                <td className={`${CELL} whitespace-nowrap`}>
                  {usageLoading ? <span className="text-muted-foreground">…</span> : usesLabel(usesCount(asset))}
                </td>
                <td className={`${CELL} whitespace-nowrap text-muted-foreground`}>{formatAdminDate(asset.created_at)}</td>
                <td className={`${CELL} text-right`}>{actions(asset)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
