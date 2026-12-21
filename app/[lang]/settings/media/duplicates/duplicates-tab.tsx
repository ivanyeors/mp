"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import Image from "next/image";
import { CopyCheck, Eye, Loader2, RefreshCw, ScanSearch } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import type { DuplicateGroup } from "@/lib/media-assets/duplicates";
import { assetMetaLine, type LibraryAsset } from "@/lib/media-assets/library-view";
import { formatAdminTime } from "@/lib/format/admin-date";
import { getApiErrorMessage } from "@/lib/utils";
import type { MediaLibrary } from "../use-media-library";
import { DuplicateGroupCard, type ResolvedGroup } from "./duplicate-group";
import { MergeDialog, type MergeDialogState, type MergeRequest, type MergeResult } from "./merge-dialog";
import { dismissGroup, groupKey, restoreGroups, useNotDuplicates } from "./not-duplicates";
import type { DuplicateGroups } from "./use-duplicate-groups";

const JSON_HEADERS = { "Content-Type": "application/json" };

const images = (n: number) => `${n} ${n === 1 ? "image" : "images"}`;

export function resolveGroups(groups: readonly DuplicateGroup[], byId: ReadonlyMap<string, LibraryAsset>): ResolvedGroup[] {
  const resolved: ResolvedGroup[] = [];
  for (const group of groups) {
    const members = group.assetIds.flatMap((id) => byId.get(id) ?? []);
    if (members.length < 2) continue;
    const suggestedKeeperId = members.some((m) => m.id === group.suggestedKeeperId)
      ? group.suggestedKeeperId
      : members[0].id;
    resolved.push({
      key: groupKey(group.assetIds),
      kind: group.kind,
      members: [...members].sort((a, b) => Number(b.id === suggestedKeeperId) - Number(a.id === suggestedKeeperId)),
      suggestedKeeperId,
    });
  }
  return resolved.sort((a, b) => Number(a.kind === "alike") - Number(b.kind === "alike"));
}

export type DuplicateView = { visible: ResolvedGroup[]; hiddenKeys: string[] };

export function useDuplicateView(groups: readonly DuplicateGroup[], assets: readonly LibraryAsset[]): DuplicateView {
  const dismissed = useNotDuplicates();
  const resolved = useMemo(() => resolveGroups(groups, new Map(assets.map((a) => [a.id, a]))), [groups, assets]);
  return useMemo(
    () => ({
      visible: resolved.filter((g) => !dismissed.has(g.key)),
      hiddenKeys: resolved.filter((g) => dismissed.has(g.key)).map((g) => g.key),
    }),
    [resolved, dismissed],
  );
}

export function duplicatesTabName(count: number): string {
  return count > 0 ? `Duplicates, ${count} ${count === 1 ? "group" : "groups"}` : "Duplicates";
}

export function DuplicatesCount({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      data-slot="duplicates-count"
      aria-hidden
      className="inline-flex min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-xs font-medium tabular-nums text-foreground"
    >
      {count}
    </span>
  );
}

function ScanCard({ duplicates }: { duplicates: DuplicateGroups }) {
  const { scan, unscanned } = duplicates;
  if (!scan && unscanned === 0) return null;
  const percent = scan && scan.total > 0 ? Math.round((scan.checked / scan.total) * 100) : 0;
  return (
    <div
      role="region"
      aria-label="Check images for duplicates"
      className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <ScanSearch className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-medium" aria-live="polite">
            {scan
              ? `Checked ${scan.checked} of ${scan.total}`
              : `${images(unscanned)} ${unscanned === 1 ? "hasn't" : "haven't"} been checked yet`}
          </p>
          <p className="text-sm text-muted-foreground">
            {scan
              ? "Checking carries on while the Admin Panel is open. If it stops, Check now picks up where it left off."
              : "Images added before duplicate checks need a one-time look before they can be compared."}
          </p>
          {scan && <Progress value={percent} aria-label="Images checked" className="max-w-md" />}
        </div>
      </div>
      {scan ? (
        <Button key="stop" variant="outline" disabled={scan.stopping} onClick={duplicates.stopScan}>
          {scan.stopping && <Loader2 className="animate-spin" aria-hidden />}
          {scan.stopping ? "Stopping…" : "Stop"}
        </Button>
      ) : (
        <Button key="check" onClick={duplicates.checkNow}>
          Check now
        </Button>
      )}
    </div>
  );
}

export function DuplicatesTab({
  duplicates,
  view,
  library,
  onOpenAsset,
  canEdit,
}: {
  duplicates: DuplicateGroups;
  view: DuplicateView;
  library: MediaLibrary;
  onOpenAsset: (id: string) => void;
  canEdit: boolean;
}) {
  const [preview, setPreview] = useState<LibraryAsset | null>(null);
  const [merge, setMerge] = useState<MergeDialogState | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, MergeResult>>({});
  const { usagesOf } = library;
  const { visible, hiddenKeys } = view;

  const usesOf = useCallback((asset: LibraryAsset) => usagesOf(asset).length, [usagesOf]);

  const runMerge = async () => {
    if (!merge || merge.merging) return;
    const { request } = merge;
    setMerge({ request, merging: true, results: null });
    try {
      const res = await fetch("/api/media-assets/merge", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ keeperId: request.keeper.id, duplicateIds: request.duplicates.map((d) => d.id) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !Array.isArray(data.results)) {
        setMerge(null);
        toast.error(getApiErrorMessage(data?.error, `Couldn't merge these files (error ${res.status}).`));
        return;
      }
      const results = data.results as MergeResult[];
      setOutcomes((prev) => ({ ...prev, ...Object.fromEntries(results.map((r) => [r.id, r])) }));
      request.onMerged(results);
      setMerge({ request, merging: false, results });
    } catch (error) {
      console.error("Merge error", error);
      setMerge(null);
      toast.error("Couldn't merge these files.");
    } finally {
      void Promise.all([library.reloadAssets(), library.referencesMoved(), duplicates.reload()]);
    }
  };

  const showHidden =
    hiddenKeys.length > 0 ? (
      <Button variant="ghost" onClick={() => restoreGroups(hiddenKeys)}>
        <Eye aria-hidden />
        Show hidden ({hiddenKeys.length})
      </Button>
    ) : null;

  let content: ReactNode;
  if (duplicates.loading || library.loading) {
    content = (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Looking for duplicates" />
      </div>
    );
  } else if (duplicates.failed) {
    content = (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
        <h2 className="text-lg font-medium">Couldn&apos;t look for duplicates</h2>
        <Button variant="outline" onClick={() => void duplicates.reload()}>
          <RefreshCw aria-hidden />
          Try again
        </Button>
      </div>
    );
  } else if (visible.length === 0) {
    content = (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-muted/20 px-6 py-16 text-center">
        <CopyCheck className="h-10 w-10 text-muted-foreground opacity-60" aria-hidden />
        <h2 className="text-lg font-medium">No duplicates found</h2>
        {duplicates.checkedAt && (
          <p className="text-sm text-muted-foreground">Last checked at {formatAdminTime(duplicates.checkedAt)}.</p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={() => void duplicates.reload()}>
            <RefreshCw aria-hidden />
            Check again
          </Button>
          {showHidden}
        </div>
      </div>
    );
  } else {
    content = (
      <>
        <div className="space-y-4">
          {visible.map((group) => (
            <DuplicateGroupCard
              key={group.key}
              group={group}
              folders={library.folders}
              usesOf={usesOf}
              usageLoading={library.usageLoading}
              outcomes={outcomes}
              onOpenAsset={onOpenAsset}
              onPreview={setPreview}
              onMerge={canEdit ? (request: MergeRequest) => setMerge({ request, merging: false, results: null }) : null}
              onNotDuplicates={() => dismissGroup(group.key)}
            />
          ))}
        </div>
        {showHidden && <div className="flex justify-center">{showHidden}</div>}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">
        {canEdit
          ? "Files uploaded more than once, or that look like each other. Keep one and merge the rest into it: their uses move to the kept file."
          : "Files uploaded more than once, or that look like each other."}
      </p>
      {canEdit ? <ScanCard duplicates={duplicates} /> : null}
      {content}

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-8 font-semibold">{preview?.name}</DialogTitle>
            <DialogDescription>{preview ? assetMetaLine(preview) : null}</DialogDescription>
          </DialogHeader>
          {preview?.hosted_url && (
            <div className="relative h-[60vh] w-full overflow-hidden rounded-md bg-muted">
              <Image
                src={preview.hosted_url}
                alt={preview.alt_text ?? ""}
                fill
                unoptimized
                sizes="(min-width: 768px) 48rem, 100vw"
                className="object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <MergeDialog state={merge} onClose={() => setMerge(null)} onMerge={() => void runMerge()} />
    </div>
  );
}
