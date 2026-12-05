"use client";

import type { ReactNode } from "react";
import {
  KIND_LABEL,
  assetMetaLine,
  usesLabel,
  type LibraryAsset,
} from "@/lib/media-assets/library-view";
import { cn } from "@/lib/utils";
import { AssetThumb, KIND_ICON } from "./asset-thumb";
import { SelectCheckbox, openOrToggle, type SelectProps } from "./selectable";

const CARD_SIZES = "(min-width: 1536px) 14vw, (min-width: 1280px) 16vw, (min-width: 640px) 25vw, 50vw";

export function UsesBadge({ count, className }: { count: number; className?: string }) {
  return (
    <span
      data-slot="uses-badge"
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium shadow-sm",
        count > 0 ? "bg-blue-600 text-white" : "bg-background/90 text-muted-foreground",
        className,
      )}
    >
      {usesLabel(count)}
    </span>
  );
}

export function AssetGrid({
  assets,
  usesCount,
  usageLoading,
  onOpen,
  actions,
  selected,
  onToggle,
}: {
  assets: LibraryAsset[];
  usesCount: (asset: LibraryAsset) => number;
  usageLoading: boolean;
  onOpen: (id: string) => void;
  actions: (asset: LibraryAsset) => ReactNode;
} & SelectProps) {
  const selecting = selected.size > 0;
  return (
    <ul
      role="grid"
      aria-label="Media files"
      aria-multiselectable="true"
      aria-busy={usageLoading || undefined}
      data-selecting={selecting || undefined}
      className="group/grid grid grid-cols-2 gap-3 data-[selecting]:select-none sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
    >
      {assets.map((asset) => {
        const KindIcon = KIND_ICON[asset.kind];
        const isSelected = selected.has(asset.id);
        return (
          <li key={asset.id} role="row" aria-selected={isSelected} className="group">
            <div role="gridcell" className="relative h-full">
              <button
                type="button"
                data-slot="asset-card"
                data-selected={isSelected || undefined}
                {...openOrToggle(asset.id, selecting, onOpen, onToggle)}
                className="flex h-full w-full flex-col overflow-hidden rounded-lg border bg-card text-left shadow-xs transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:opacity-80 data-[selected]:border-primary data-[selected]:ring-2 data-[selected]:ring-primary"
              >
                <span className="relative block aspect-square w-full overflow-hidden bg-muted">
                  <AssetThumb asset={asset} sizes={CARD_SIZES} iconClassName="size-10" />
                  {!usageLoading && <UsesBadge count={usesCount(asset)} className="absolute bottom-2 right-2" />}
                  {asset.kind !== "image" && asset.hosted_url && (
                    <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-medium shadow-sm">
                      <KindIcon className="size-3" aria-hidden />
                      {KIND_LABEL[asset.kind]}
                    </span>
                  )}
                </span>
                <span className="block min-w-0 space-y-0.5 p-2">
                  <span data-slot="asset-name" className="block truncate text-xs font-medium" title={asset.name}>
                    {asset.name}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">{assetMetaLine(asset)}</span>
                </span>
              </button>
              <div
                data-slot="asset-select"
                className="absolute left-2 top-2 flex transition-opacity [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 group-data-[selecting]/grid:opacity-100"
              >
                <SelectCheckbox
                  label={`Select ${asset.name}`}
                  checked={isSelected}
                  onToggle={(range) => onToggle(asset.id, range)}
                />
              </div>
              <div
                data-slot="asset-actions"
                className="absolute right-1.5 top-1.5 transition-opacity [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100"
              >
                {actions(asset)}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
