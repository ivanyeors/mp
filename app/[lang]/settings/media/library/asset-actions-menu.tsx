"use client";

import { ArrowLeftRight, ExternalLink, Link as LinkIcon, MoreHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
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

export type AssetActionHandlers = {
  onReplace: (asset: LibraryAsset) => void;
  onDelete: (asset: LibraryAsset) => void;
};

export function AssetActionsMenu({
  asset,
  uses,
  onReplace,
  onDelete,
  appearance,
}: AssetActionHandlers & {
  asset: LibraryAsset;
  uses: number;
  appearance: "overlay" | "inline";
}) {
  const hostedImage = asset.kind === "image" && asset.hosted_url ? asset.hosted_url : null;
  const hasLinks = Boolean(hostedImage || asset.drive_url);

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
        {hostedImage && (
          <DropdownMenuItem
            onSelect={() => {
              void navigator.clipboard.writeText(hostedImage);
              toast.success("URL copied to clipboard");
            }}
          >
            <LinkIcon aria-hidden />
            Copy URL
          </DropdownMenuItem>
        )}
        {asset.drive_url && (
          <DropdownMenuItem onSelect={() => window.open(asset.drive_url!, "_blank", "noopener,noreferrer")}>
            <ExternalLink aria-hidden />
            Open in Drive
          </DropdownMenuItem>
        )}
        {uses > 0 && hostedImage && (
          <DropdownMenuItem onSelect={() => onReplace(asset)}>
            <ArrowLeftRight aria-hidden />
            Replace everywhere
          </DropdownMenuItem>
        )}
        {hasLinks && <DropdownMenuSeparator />}
        <DropdownMenuItem variant="destructive" onSelect={() => onDelete(asset)}>
          <Trash2 aria-hidden />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
