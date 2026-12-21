"use client";

import { useId, useState } from "react";
import { AlertTriangle, Copy, EyeOff, Folder, Maximize2, Merge } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { DuplicateGroupKind } from "@/lib/media-assets/duplicates";
import { assetMetaLine, usesLabel, type LibraryAsset } from "@/lib/media-assets/library-view";
import { formatAdminDate } from "@/lib/format/admin-date";
import { cn } from "@/lib/utils";
import { AssetThumb } from "../library/asset-thumb";
import type { MediaFolderRow } from "../use-media-library";
import { LOOKS_ALIKE_WARNING, OutcomeDetail, type MergeRequest, type MergeResult } from "./merge-dialog";

export type ResolvedGroup = {
  key: string;
  kind: DuplicateGroupKind;
  members: LibraryAsset[];
  suggestedKeeperId: string;
};

const THUMB_SIZES = "(min-width: 640px) 13rem, 45vw";

const KIND_TITLE: Record<DuplicateGroupKind, string> = { same: "Same file", alike: "Looks alike" };

export function DuplicateGroupCard({
  group,
  folders,
  usesOf,
  usageLoading,
  outcomes,
  onOpenAsset,
  onPreview,
  onMerge,
  onNotDuplicates,
}: {
  group: ResolvedGroup;
  folders: MediaFolderRow[];
  usesOf: (asset: LibraryAsset) => number;
  usageLoading: boolean;
  outcomes: Record<string, MergeResult>;
  onOpenAsset: (id: string) => void;
  onPreview: (asset: LibraryAsset) => void;
  onMerge: ((request: MergeRequest) => void) | null;
  onNotDuplicates: () => void;
}) {
  const { kind, members, suggestedKeeperId } = group;
  const id = useId();
  const [keeperId, setKeeperId] = useState(suggestedKeeperId);
  const [checked, setChecked] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        kind === "same"
          ? members.filter((m) => m.id !== suggestedKeeperId && outcomes[m.id]?.outcome !== "kept").map((m) => m.id)
          : [],
      ),
  );
  const keeper = members.find((m) => m.id === keeperId) ?? members[0];
  const toMerge = members.filter((m) => m.id !== keeper.id && checked.has(m.id));
  const folderName = new Map(folders.map((f) => [f.id, f.name]));
  const headingId = `${id}-heading`;

  const pickKeeper = (next: string) => {
    setChecked((prev) => {
      const updated = new Set(prev);
      updated.delete(next);
      if (kind === "same") updated.add(keeper.id);
      return updated;
    });
    setKeeperId(next);
  };

  const toggle = (assetId: string, on: boolean) =>
    setChecked((prev) => {
      const updated = new Set(prev);
      if (on) updated.add(assetId);
      else updated.delete(assetId);
      return updated;
    });

  const unmarkKept = (results: MergeResult[]) =>
    setChecked((prev) => {
      const updated = new Set(prev);
      for (const r of results) if (r.outcome === "kept") updated.delete(r.id);
      return updated;
    });

  return (
    <section
      aria-labelledby={headingId}
      data-group-kind={kind}
      data-group-key={group.key}
      className="space-y-3 rounded-lg border bg-card p-3 sm:p-4"
    >
      <header className="space-y-1">
        <h3 id={headingId} className="flex items-center gap-2 text-sm font-semibold">
          {kind === "same" ? (
            <Copy className="size-4 text-muted-foreground" aria-hidden />
          ) : (
            <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400" aria-hidden />
          )}
          {KIND_TITLE[kind]}
          <span className="font-normal text-muted-foreground">· {members.length} files</span>
        </h3>
        {kind === "same" ? (
          <p className="text-sm text-muted-foreground">The same file, uploaded {members.length} times.</p>
        ) : (
          <p className="text-sm text-amber-800 dark:text-amber-300">{LOOKS_ALIKE_WARNING}</p>
        )}
      </header>

      <fieldset>
        <legend className="sr-only">File to keep</legend>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,13rem))] sm:gap-3">
          {members.map((asset) => {
            const isKeeper = asset.id === keeper.id;
            const uses = usesOf(asset);
            const outcome = outcomes[asset.id];
            const checkboxId = `${id}-merge-${asset.id}`;
            return (
              <li
                key={asset.id}
                data-asset-id={asset.id}
                data-keeper={isKeeper || undefined}
                className={cn(
                  "flex min-w-0 flex-col overflow-hidden rounded-lg border bg-background",
                  isKeeper && "border-primary ring-1 ring-primary",
                )}
              >
                <div className="relative">
                  {asset.hosted_url ? (
                    <button
                      type="button"
                      onClick={() => onPreview(asset)}
                      aria-label={`Larger view of ${asset.name}`}
                      className="relative block aspect-square w-full overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:opacity-80"
                    >
                      <AssetThumb asset={asset} sizes={THUMB_SIZES} iconClassName="size-10" />
                      <span className="absolute bottom-1.5 right-1.5 inline-flex rounded-full bg-background/90 p-1 shadow-sm">
                        <Maximize2 className="size-3.5" aria-hidden />
                      </span>
                    </button>
                  ) : (
                    <span className="relative block aspect-square w-full overflow-hidden bg-muted">
                      <AssetThumb asset={asset} sizes={THUMB_SIZES} iconClassName="size-10" />
                    </span>
                  )}
                  {asset.id === suggestedKeeperId && (
                    <Badge variant="secondary" className="pointer-events-none absolute left-1.5 top-1.5 shadow-sm">
                      Suggested
                    </Badge>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5 p-2 text-xs">
                  <p data-slot="asset-name" className="truncate font-medium" title={asset.name}>
                    {asset.name}
                  </p>
                  <p className="truncate text-muted-foreground">{assetMetaLine(asset)}</p>
                  <p>
                    {usageLoading ? (
                      <span className="text-muted-foreground">Checking uses…</span>
                    ) : uses > 0 ? (
                      <button
                        type="button"
                        onClick={() => onOpenAsset(asset.id)}
                        className="relative font-medium text-primary underline-offset-2 after:absolute after:-inset-2 after:content-[''] hover:underline focus-visible:underline focus-visible:outline-none active:opacity-70"
                      >
                        {usesLabel(uses)}
                        <span className="sr-only">: see where {asset.name} is used</span>
                      </button>
                    ) : (
                      <span className="text-muted-foreground">Unused</span>
                    )}
                  </p>
                  <p className="flex min-w-0 items-center gap-1 text-muted-foreground">
                    <Folder className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">
                      {asset.folder_id ? (folderName.get(asset.folder_id) ?? "Folder") : "Unfiled"}
                    </span>
                  </p>
                  <p className="text-muted-foreground">Added {formatAdminDate(asset.created_at)}</p>
                </div>

                {onMerge ? (
                <div className="space-y-0.5 border-t px-2 py-1">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium md:min-h-9">
                    <input
                      type="radio"
                      name={`${id}-keep`}
                      checked={isKeeper}
                      onChange={() => pickKeeper(asset.id)}
                      aria-label={`Keep ${asset.name}`}
                      className="size-4 shrink-0 accent-primary"
                    />
                    Keep this one
                  </label>
                  {isKeeper ? (
                    <p className="flex min-h-11 items-center text-xs text-muted-foreground md:min-h-9">
                      Others merge into this one
                    </p>
                  ) : (
                    <div className="flex min-h-11 items-center gap-2 text-xs md:min-h-9">
                      <Checkbox
                        id={checkboxId}
                        checked={checked.has(asset.id)}
                        onCheckedChange={(value) => toggle(asset.id, value === true)}
                        aria-label={`Merge ${asset.name} into the kept one`}
                      />
                      <label htmlFor={checkboxId} className="cursor-pointer">
                        Merge into the kept one
                      </label>
                    </div>
                  )}
                </div>
                ) : null}

                {outcome && outcome.outcome !== "merged" && (
                  <div data-slot="merge-outcome" className="border-t bg-muted/40 px-2 py-1.5">
                    <OutcomeDetail result={outcome} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Button variant="ghost" onClick={onNotDuplicates}>
          <EyeOff aria-hidden />
          Not duplicates
        </Button>
        {onMerge ? (
          <Button
            className="max-w-full"
            disabled={toMerge.length === 0}
            onClick={() => onMerge({ kind, keeper, duplicates: toMerge, onMerged: unmarkKept })}
          >
            <Merge aria-hidden />
            <span className="truncate">
              {toMerge.length > 0 ? `Merge ${toMerge.length} into “${keeper.name}”` : `Merge into “${keeper.name}”`}
            </span>
          </Button>
        ) : null}
      </div>
    </section>
  );
}
