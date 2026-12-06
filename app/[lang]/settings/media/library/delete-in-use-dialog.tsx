"use client";

import { useState } from "react";
import { AlertTriangle, ArrowLeftRight, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MediaAssetKind } from "@/lib/media-assets/types";
import type { LibraryAsset } from "@/lib/media-assets/library-view";
import type { UsageEntry } from "../use-media-library";
import { UsageIcon, usageTypeLabel } from "./usage-labels";

export const KIND_NOUN: Record<MediaAssetKind, string> = { image: "image", video: "video", pdf: "PDF", link: "link" };
const KIND_TITLE: Record<MediaAssetKind, string> = { image: "Image", video: "Video", pdf: "PDF", link: "Link" };

export const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;

export type DeleteRequest = { asset: LibraryAsset; usages: UsageEntry[]; deletable: boolean };

export function DeleteAssetDialog({
  request,
  canReplaceFirst,
  onClose,
  onReplaceFirst,
  onDelete,
}: {
  request: DeleteRequest | null;
  canReplaceFirst: boolean;
  onClose: () => void;
  onReplaceFirst: (asset: LibraryAsset) => void;
  onDelete: (asset: LibraryAsset, force: boolean) => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);
  const asset = request?.asset;
  const count = request?.usages.length ?? 0;
  const inUse = count > 0;
  const noun = asset ? KIND_NOUN[asset.kind] : "file";

  const runDelete = async () => {
    if (!request) return;
    setDeleting(true);
    await onDelete(request.asset, inUse);
    setDeleting(false);
  };

  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && !deleting && onClose()}>
      <DialogContent>
        {request && asset && !inUse && (
          <>
            <DialogHeader>
              <DialogTitle>Delete file?</DialogTitle>
              <DialogDescription>
                Delete &ldquo;{asset.name}&rdquo; permanently? This can&apos;t be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={deleting}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={() => void runDelete()} disabled={deleting}>
                {deleting ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
                Delete file
              </Button>
            </DialogFooter>
          </>
        )}

        {request && asset && inUse && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="size-5 text-destructive" aria-hidden />
                {KIND_TITLE[asset.kind]} in use
              </DialogTitle>
              <DialogDescription>
                &ldquo;{asset.name}&rdquo; is used in {places(count)}.{" "}
                {request.deletable
                  ? `Deleting it can't be undone, and ${places(count)} will show a missing ${noun}.`
                  : `An email campaign uses it, so it can't be deleted: a sent email shows it for good.`}
              </DialogDescription>
            </DialogHeader>

            <ul className="max-h-48 space-y-1.5 overflow-y-auto" aria-label="Used in">
              {request.usages.map((usage, i) => (
                <li
                  key={`${usage.type}-${usage.ref_id}-${i}`}
                  className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
                >
                  <UsageIcon type={usage.type} />
                  <span className="min-w-0 truncate text-xs">
                    {usageTypeLabel(usage.type)}: <strong>{usage.label}</strong>
                  </span>
                </li>
              ))}
            </ul>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={onClose} disabled={deleting}>
                {request.deletable ? "Cancel" : "Close"}
              </Button>
              {request.deletable && canReplaceFirst && (
                <Button variant="outline" onClick={() => onReplaceFirst(asset)} disabled={deleting}>
                  <ArrowLeftRight aria-hidden />
                  Replace first
                </Button>
              )}
              {request.deletable && (
                <Button variant="destructive" onClick={() => void runDelete()} disabled={deleting}>
                  {deleting ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
                  Delete anyway
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
