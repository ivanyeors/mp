"use client";

import { useState } from "react";
import { Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usesLabel, type LibraryAsset } from "@/lib/media-assets/library-view";

export const fileCount = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

type UsageState = "loading" | "failed" | "known";

function deleteCopy(total: number, unused: number, inUse: number, usage: UsageState) {
  if (usage === "loading") {
    return { title: `Delete ${fileCount(total)} permanently?`, lead: "Checking where these files are used…" };
  }
  if (usage === "failed") {
    return { title: `Delete ${fileCount(total)} permanently?`, lead: "Couldn't check which of these files are in use." };
  }
  if (inUse === 0) return { title: `Delete ${fileCount(total)} permanently?`, lead: null };
  if (unused === 0) {
    return {
      title: total === 1 ? "This file is in use" : `All ${total} files are in use`,
      lead: "Files in use are never deleted in bulk. Open one to replace it everywhere, or to delete it on its own.",
    };
  }
  return {
    title: `Delete ${fileCount(unused)} permanently?`,
    lead: `${unused} unused will be deleted. ${inUse} ${inUse === 1 ? "is" : "are"} in use and will be kept:`,
  };
}

export function BulkDeleteDialog({
  open,
  assets,
  usesCount,
  usageLoading,
  usageFailed,
  onRetryUsage,
  deleting,
  onClose,
  onConfirm,
}: {
  open: boolean;
  assets: LibraryAsset[];
  usesCount: (asset: LibraryAsset) => number;
  usageLoading: boolean;
  usageFailed: boolean;
  onRetryUsage: () => Promise<void>;
  deleting: boolean;
  onClose: () => void;
  onConfirm: (unused: LibraryAsset[], inUse: LibraryAsset[]) => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const usage: UsageState = usageLoading ? "loading" : usageFailed ? "failed" : "known";
  const known = usage === "known";
  const inUse = known ? assets.filter((a) => usesCount(a) > 0) : [];
  const unused = known ? assets.filter((a) => usesCount(a) === 0) : [];
  const copy = deleteCopy(assets.length, unused.length, inUse.length, usage);
  const nothingToDelete = known && unused.length === 0;

  const retry = async () => {
    setRetrying(true);
    try {
      await onRetryUsage();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !deleting && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.lead ?? "This can't be undone."}</DialogDescription>
        </DialogHeader>
        {usage === "failed" && (
          <Button variant="outline" size="sm" className="self-center sm:self-start md:justify-self-start" disabled={retrying} onClick={() => void retry()}>
            {retrying ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCw aria-hidden />}
            Try again
          </Button>
        )}
        {inUse.length > 0 && (
          <ul aria-label="Files in use" className="max-h-44 divide-y overflow-y-auto rounded-md border text-sm">
            {inUse.map((asset) => (
              <li key={asset.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate font-medium" title={asset.name}>
                  {asset.name}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{usesLabel(usesCount(asset))}</span>
              </li>
            ))}
          </ul>
        )}
        {inUse.length > 0 && !nothingToDelete && <p className="text-center text-sm text-muted-foreground sm:text-left">This can&apos;t be undone.</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={deleting}>
            {nothingToDelete ? "Close" : "Cancel"}
          </Button>
          {!nothingToDelete && (
            <Button variant="destructive" disabled={deleting || !known} onClick={() => onConfirm(unused, inUse)}>
              {deleting && <Loader2 className="animate-spin" aria-hidden />}
              Delete {known ? unused.length : assets.length}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
