"use client";

import { AlertTriangle, ArrowRightLeft, CheckCircle2, CircleSlash, Loader2, Merge, Tags, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DuplicateGroupKind } from "@/lib/media-assets/duplicates";
import type { LibraryAsset } from "@/lib/media-assets/library-view";
import type { UsageEntry } from "../use-media-library";
import { UsageIcon, usageTypeLabel } from "../library/usage-labels";

export type MergeResult = {
  id: string;
  outcome: "merged" | "kept" | "failed";
  usages?: UsageEntry[];
  error?: string;
};

export type MergeRequest = {
  kind: DuplicateGroupKind;
  keeper: LibraryAsset;
  duplicates: LibraryAsset[];
  onMerged: (results: MergeResult[]) => void;
};

export type MergeDialogState = { request: MergeRequest; merging: boolean; results: MergeResult[] | null };

export const LOOKS_ALIKE_WARNING =
  "These look alike. Check they're the same picture before you merge: colours aren't compared.";

const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

export function keptReason(usages: readonly UsageEntry[] = []): string {
  return usages.some((u) => u.type === "email_campaign") ? "used by an email campaign" : "still in use";
}

export function OutcomeDetail({ result }: { result: MergeResult }) {
  if (result.outcome === "merged") return <p className="text-xs text-muted-foreground">Merged</p>;
  if (result.outcome === "failed") {
    return <p className="text-xs text-destructive">Failed: {result.error ?? "Merge failed"}</p>;
  }
  return (
    <div className="space-y-1 text-xs">
      <p className="font-medium text-amber-800 dark:text-amber-300">Kept: {keptReason(result.usages)}</p>
      {result.usages && result.usages.length > 0 && (
        <ul className="space-y-0.5 text-muted-foreground">
          {result.usages.map((usage, i) => (
            <li key={`${usage.type}-${usage.ref_id}-${i}`} className="flex items-center gap-1.5">
              <UsageIcon type={usage.type} />
              <span className="min-w-0 break-words">
                {usageTypeLabel(usage.type)}: {usage.label}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const OUTCOME_ICON = {
  merged: <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />,
  kept: <CircleSlash className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />,
  failed: <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />,
} as const;

function ConfirmBody({ request }: { request: MergeRequest }) {
  const { keeper, duplicates, kind } = request;
  const many = duplicates.length > 1;
  return (
    <>
      {kind === "alike" && (
        <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {LOOKS_ALIKE_WARNING}
        </p>
      )}
      <ul aria-label="What merging does" className="space-y-2 text-sm">
        <li className="flex items-start gap-2">
          <ArrowRightLeft className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>
            Every use of {many ? "these files" : "this file"} moves to “{keeper.name}”.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <Tags className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>
            {many ? "Their" : "Its"} tags are added to the kept file, and {many ? "they fill" : "it fills"} its alt
            text and folder where those are empty.
          </span>
        </li>
        <li className="flex items-start gap-2">
          <Trash2 className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <span>
            Then {many ? "they're" : "it's"} deleted permanently. A file an email campaign uses is kept instead,
            because a sent email shows it for good.
          </span>
        </li>
      </ul>
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Merging into “{keeper.name}”</p>
        <ul aria-label="Files to merge" className="max-h-40 space-y-1 overflow-y-auto">
          {duplicates.map((d) => (
            <li key={d.id} className="truncate rounded-md border bg-muted/30 px-3 py-1.5 text-sm" title={d.name}>
              {d.name}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function ResultBody({ request, results }: { request: MergeRequest; results: MergeResult[] }) {
  const names = new Map(request.duplicates.map((d) => [d.id, d.name]));
  return (
    <ul aria-label="Merge results" className="max-h-[50vh] space-y-2 overflow-y-auto">
      {results.map((result) => (
        <li
          key={result.id}
          data-outcome={result.outcome}
          className="flex items-start gap-2 rounded-md border px-3 py-2"
        >
          {OUTCOME_ICON[result.outcome]}
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="truncate text-sm font-medium" title={names.get(result.id)}>
              {names.get(result.id) ?? result.id}
            </p>
            <OutcomeDetail result={result} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const countOf = (results: MergeResult[], outcome: MergeResult["outcome"]) =>
  results.filter((r) => r.outcome === outcome).length;

function resultTitle(results: MergeResult[]): string {
  const merged = countOf(results, "merged");
  if (merged === results.length) return `Merged ${files(merged)}`;
  const parts = [
    merged > 0 ? `${merged} merged` : null,
    countOf(results, "kept") > 0 ? `${countOf(results, "kept")} kept` : null,
    countOf(results, "failed") > 0 ? `${countOf(results, "failed")} failed` : null,
  ];
  return parts.filter(Boolean).join(", ");
}

function resultDescription(results: MergeResult[], keeper: LibraryAsset): string {
  const into = `Into “${keeper.name}”.`;
  return countOf(results, "kept") > 0
    ? `${into} A kept file still has a use that can't move, so it wasn't deleted.`
    : into;
}

export function MergeDialog({
  state,
  onClose,
  onMerge,
}: {
  state: MergeDialogState | null;
  onClose: () => void;
  onMerge: () => void;
}) {
  const request = state?.request;
  const results = state?.results ?? null;
  const merging = state?.merging ?? false;
  const count = request?.duplicates.length ?? 0;

  return (
    <Dialog open={!!state} onOpenChange={(open) => !open && !merging && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {request && !results && (
          <>
            <DialogHeader>
              <DialogTitle className="font-semibold">
                Merge {files(count)} into “{request.keeper.name}”?
              </DialogTitle>
              <DialogDescription>This can&apos;t be undone.</DialogDescription>
            </DialogHeader>
            <ConfirmBody request={request} />
            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={merging}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={onMerge} disabled={merging}>
                {merging ? <Loader2 className="animate-spin" aria-hidden /> : <Merge aria-hidden />}
                {merging ? "Merging…" : `Merge and delete ${files(count)}`}
              </Button>
            </DialogFooter>
          </>
        )}
        {request && results && (
          <>
            <DialogHeader>
              <DialogTitle className="font-semibold">{resultTitle(results)}</DialogTitle>
              <DialogDescription>{resultDescription(results, request.keeper)}</DialogDescription>
            </DialogHeader>
            <ResultBody request={request} results={results} />
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
