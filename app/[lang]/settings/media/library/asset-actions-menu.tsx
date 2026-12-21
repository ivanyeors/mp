"use client";

import { ArrowLeftRight, Download, ExternalLink, Link as LinkIcon, MoreHorizontal, PanelRightOpen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { LibraryAsset } from "@/lib/media-assets/library-view";
import { cn } from "@/lib/utils";
import { assetUrl, copyAssetUrl, downloadAsset, hostedFile, openInDrive } from "./asset-file-actions";

export type AssetActionHandlers = {
  onOpen: (asset: LibraryAsset) => void;
  onReplace: (asset: LibraryAsset) => void;
  onDelete: (asset: LibraryAsset) => void;
};

export function canReplace(asset: Pick<LibraryAsset, "kind" | "hosted_url">): boolean {
  return asset.kind === "image" ? Boolean(asset.hosted_url) : asset.kind !== "link";
}

export function AssetActionsMenu({
  asset,
  uses,
  onOpen,
  onReplace,
  onDelete,
  appearance,
  canEdit,
}: AssetActionHandlers & {
  asset: LibraryAsset;
  uses: number;
  appearance: "overlay" | "inline";
  canEdit: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={appearance === "overlay" ? "secondary" : "ghost"}
          size="icon"
          aria-label={`Actions for ${asset.name}`}
          className={cn("size-8", appearance === "overlay" && "rounded-full bg-background/90 shadow-sm hover:bg-background")}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={() => onOpen(asset)}>
          <PanelRightOpen aria-hidden />
          Open
        </DropdownMenuItem>
        {hostedFile(asset) && (
          <DropdownMenuItem onSelect={() => void downloadAsset(asset)}>
            <Download aria-hidden />
            Download
          </DropdownMenuItem>
        )}
        {assetUrl(asset) && (
          <DropdownMenuItem onSelect={() => copyAssetUrl(asset)}>
            <LinkIcon aria-hidden />
            Copy URL
          </DropdownMenuItem>
        )}
        {asset.drive_url && (
          <DropdownMenuItem onSelect={() => openInDrive(asset)}>
            <ExternalLink aria-hidden />
            Open in Drive
          </DropdownMenuItem>
        )}
        {canEdit && uses > 0 && canReplace(asset) && (
          <DropdownMenuItem onSelect={() => onReplace(asset)}>
            <ArrowLeftRight aria-hidden />
            Replace everywhere
          </DropdownMenuItem>
        )}
        {canEdit ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(asset)}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
