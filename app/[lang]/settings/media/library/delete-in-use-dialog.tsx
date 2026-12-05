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
import type { LibraryAsset } from "@/lib/media-assets/library-view";
import type { UsageEntry } from "../use-media-library";
import { UsageIcon, usageTypeLabel } from "./usage-labels";

export type DeleteInUse = { asset: LibraryAsset; usages: UsageEntry[]; deletable: boolean };

export function DeleteInUseDialog({
  state,
  onClose,
  onReplaceFirst,
  onDeleteAnyway,
}: {
  state: DeleteInUse | null;
  onClose: () => void;
  onReplaceFirst: (asset: LibraryAsset) => void;
  onDeleteAnyway: (asset: LibraryAsset) => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);
  const count = state?.usages.length ?? 0;

  return (
    <Dialog open={!!state} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden />
            Image in use
          </DialogTitle>
          <DialogDescription>
            This image is currently used in {count} {count === 1 ? "place" : "places"}.{" "}
            {state?.deletable === false
              ? "An email campaign uses it, so it can't be deleted: a sent email shows it for good."
              : "Deleting it will break these references."}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-40 space-y-1.5 overflow-y-auto">
          {state?.usages.map((usage, i) => (
            <div
              key={`${usage.ref_id}-${i}`}
              className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
            >
              <UsageIcon type={usage.type} />
              <span className="text-xs">
                {usageTypeLabel(usage.type)}: <strong>{usage.label}</strong>
              </span>
            </div>
          ))}
        </div>

        {state?.deletable === false ? (
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </DialogFooter>
        ) : (
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => state && onReplaceFirst(state.asset)}>
              <ArrowLeftRight className="mr-2 h-4 w-4" aria-hidden />
              Replace first
            </Button>
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={async () => {
                if (!state) return;
                setDeleting(true);
                await onDeleteAnyway(state.asset);
                setDeleting(false);
              }}
            >
              {deleting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Trash2 className="mr-2 h-4 w-4" aria-hidden />
              )}
              Delete anyway
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
