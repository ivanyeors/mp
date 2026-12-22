"use client";

import { useRef, useState, type FormEvent, type ReactElement } from "react";
import {
  ChevronDown,
  CopyCheck,
  Copy,
  Download,
  FileSpreadsheet,
  Folder,
  FolderInput,
  Inbox,
  Loader2,
  MoreHorizontal,
  Plus,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useRootVarsFromHeight } from "@/hooks/use-root-vars-from-height";
import { sgDate } from "@/lib/analytics/sg-calendar";
import {
  MAX_ZIP_FILES,
  assetsToCsv,
  buildZip,
  collectZipEntries,
  hostedFileUrl,
  type ZipSkip,
} from "@/lib/media-assets/export";
import { toLibraryAsset, type LibraryAsset, type RawLibraryAsset } from "@/lib/media-assets/library-view";
import { BULK_MAX_IDS } from "@/lib/media-assets/types";
import { getApiErrorMessage } from "@/lib/utils";
import type { MediaFolderRow, MediaLibrary } from "../use-media-library";
import { BulkDeleteDialog, fileCount } from "./bulk-delete-dialog";

type Busy = "move" | "tag" | "download" | "delete" | null;
type BulkUpdate = { assets: RawLibraryAsset[]; missing: string[] };
type BulkDelete = {
  deleted: string[];
  skipped: Array<{ id: string; name: string }>;
  missing: string[];
  orphanedFiles: string[];
};

export const ZIP_CAP_HINT = `A zip holds at most ${MAX_ZIP_FILES} files. Select ${MAX_ZIP_FILES} or fewer to download.`;
export const USAGE_CHECKING = "Checking where files are used…";
const USES_LEFT_BLANK = "Uses column left blank: couldn't check where files are used";

export function ReasonTooltip({
  reason,
  side = "top",
  children,
}: {
  reason: string | null;
  side?: "top" | "bottom";
  children: ReactElement;
}) {
  if (!reason) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="inline-flex shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side={side}>{reason}</TooltipContent>
    </Tooltip>
  );
}

function saveFile(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const fileStamp = () => `mpillow-media-${sgDate(new Date())}`;

function nameList(names: string[], max = 5): string {
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}

export function exportList(
  assets: LibraryAsset[],
  folders: MediaFolderRow[],
  usesCount: ((asset: LibraryAsset) => number) | null,
) {
  const uses = usesCount ? new Map(assets.map((a) => [a.id, usesCount(a)])) : null;
  const folderName = new Map(folders.map((f) => [f.id, f.name]));
  const csv = assetsToCsv(assets, {
    usageCount: (id) => uses?.get(id) ?? null,
    folderName: (id) => folderName.get(id),
  });
  saveFile(csv, `${fileStamp()}.csv`, "text/csv;charset=utf-8");
  if (uses) toast.success(`Exported ${fileCount(assets.length)} to a CSV`);
  else toast.warning(`Exported ${fileCount(assets.length)} to a CSV`, { description: USES_LEFT_BLANK });
}

async function postBulk<T>(body: object): Promise<T> {
  const res = await fetch("/api/media-assets/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(getApiErrorMessage(data?.error, "The change didn't go through."));
  return data as T;
}

async function postInChunks<T>(
  body: object,
  ids: string[],
  empty: T,
  merge: (done: T, next: T) => T,
): Promise<{ done: T; sent: number; error: Error | null }> {
  let done = empty;
  let sent = 0;
  for (let start = 0; start < ids.length; start += BULK_MAX_IDS) {
    const chunk = ids.slice(start, start + BULK_MAX_IDS);
    try {
      done = merge(done, await postBulk<T>({ ...body, ids: chunk }));
    } catch (error) {
      return { done, sent, error: error instanceof Error ? error : new Error(String(error)) };
    }
    sent += chunk.length;
  }
  return { done, sent, error: null };
}

const NO_UPDATE: BulkUpdate = { assets: [], missing: [] };
const mergeUpdate = (done: BulkUpdate, next: BulkUpdate): BulkUpdate => ({
  assets: [...done.assets, ...next.assets],
  missing: [...done.missing, ...next.missing],
});

const NO_DELETE: BulkDelete = { deleted: [], skipped: [], missing: [], orphanedFiles: [] };
const mergeDelete = (done: BulkDelete, next: BulkDelete): BulkDelete => ({
  deleted: [...done.deleted, ...next.deleted],
  skipped: [...done.skipped, ...next.skipped],
  missing: [...done.missing, ...next.missing],
  orphanedFiles: [...done.orphanedFiles, ...next.orphanedFiles],
});

function deleteNotes(kept: string[], { missing, orphanedFiles }: BulkDelete): string | undefined {
  const notes: string[] = [];
  if (kept.length > 0) notes.push(`Kept ${kept.length} in use: ${nameList(kept)}`);
  if (missing.length > 0) notes.push(`${missing.length} ${missing.length === 1 ? "was" : "were"} already deleted`);
  if (orphanedFiles.length === 1) notes.push("Couldn't remove the stored file for 1; its row is gone");
  if (orphanedFiles.length > 1) notes.push(`Couldn't remove the stored files for ${orphanedFiles.length}; their rows are gone`);
  return notes.length > 0 ? notes.join(". ") : undefined;
}

function TagPanel({
  selected,
  knownTags,
  busy,
  onAdd,
  onRemove,
}: {
  selected: LibraryAsset[];
  knownTags: string[];
  busy: boolean;
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const carried = new Map<string, number>();
  for (const asset of selected) for (const tag of asset.tags) carried.set(tag, (carried.get(tag) ?? 0) + 1);
  const query = draft.trim().toLowerCase();
  const suggestions = knownTags
    .filter((t) => (carried.get(t) ?? 0) < selected.length && t.includes(query) && t !== query)
    .slice(0, 8);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (query) onAdd(query);
  };

  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="space-y-1.5">
        <Label htmlFor="bulk-tag-input">Add a tag</Label>
        <div className="flex gap-2">
          <Input
            id="bulk-tag-input"
            value={draft}
            maxLength={60}
            autoComplete="off"
            placeholder="Type or pick a tag"
            onChange={(e) => setDraft(e.target.value)}
            className="h-9"
          />
          <Button type="submit" size="sm" className="h-9" disabled={!query || busy}>
            Add
          </Button>
        </div>
      </form>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((tag) => (
            <button
              key={tag}
              type="button"
              disabled={busy}
              aria-label={`Add tag ${tag}`}
              onClick={() => onAdd(tag)}
              className="inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-press disabled:opacity-50"
            >
              <Plus className="size-3" aria-hidden />
              {tag}
            </button>
          ))}
        </div>
      )}
      {carried.size > 0 && (
        <div className="space-y-1.5 border-t pt-3">
          <p className="text-sm font-medium">Remove a tag</p>
          <div className="flex flex-wrap gap-1.5">
            {[...carried].sort(([a], [b]) => a.localeCompare(b)).map(([tag, n]) => (
              <button
                key={tag}
                type="button"
                disabled={busy}
                aria-label={`Remove tag ${tag} from ${fileCount(n)}`}
                onClick={() => onRemove(tag)}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-muted pl-2.5 pr-1.5 text-xs transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-press disabled:opacity-50"
              >
                {tag}
                <span className="tabular-nums text-muted-foreground">{n}</span>
                <X className="size-3.5" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const lift = (height: number) => ({
  "--media-bottom-bar-height": `calc(var(--mobile-bottom-clearance) + 1rem + ${Math.ceil(height)}px)`,
  "--media-queue-dock-padding": "0px",
});

export function SelectionBar({
  selected,
  matchingCount,
  onSelectAll,
  onClear,
  folders,
  knownTags,
  usesCount,
  usageLoading,
  usageError,
  library,
  canEdit,
}: {
  selected: LibraryAsset[];
  matchingCount: number;
  onSelectAll: () => void;
  onClear: () => void;
  folders: MediaFolderRow[];
  knownTags: string[];
  usesCount: (asset: LibraryAsset) => number;
  usageLoading: boolean;
  usageError: boolean;
  library: Pick<MediaLibrary, "updateAssets" | "removeAssets" | "reloadAssets" | "reloadUsage">;
  canEdit: boolean;
}) {
  const [busy, setBusy] = useState<Busy>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [tagIn, setTagIn] = useState<"popover" | "dialog" | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const openingFromMenu = useRef(false);
  const liftUploadQueue = useRootVarsFromHeight<HTMLElement>(lift);
  const count = selected.length;
  const ids = selected.map((a) => a.id);
  const overZipCap = count > MAX_ZIP_FILES;
  const canSelectMore = count < matchingCount;
  const exportReason = usageLoading ? USAGE_CHECKING : null;
  const exportSelected = () => exportList(selected, folders, usageError ? null : usesCount);

  const stopped = (did: string | null, error: Error) => {
    console.error(did ?? "The bulk change failed.", error);
    if (did) toast.error(`${did}, then stopped`, { description: error.message });
    else toast.error(error.message);
    void library.reloadAssets();
    void library.reloadUsage();
  };

  const applyUpdate = (data: BulkUpdate) => {
    library.updateAssets(data.assets.map(toLibraryAsset));
    if (data.missing.length > 0) library.removeAssets(data.missing);
  };

  const move = async (folder: MediaFolderRow | null) => {
    setBusy("move");
    try {
      const to = folder?.name ?? "Unfiled";
      const { done, sent, error } = await postInChunks({ action: "move", folderId: folder?.id ?? null }, ids, NO_UPDATE, mergeUpdate);
      applyUpdate(done);
      if (error) {
        stopped(sent > 0 ? `Moved ${fileCount(done.assets.length)} to ${to}` : null, error);
        return;
      }
      toast.success(`Moved ${fileCount(done.assets.length)} to ${to}`);
      onClear();
    } finally {
      setBusy(null);
    }
  };

  const retag = async (action: "add_tags" | "remove_tags", tag: string) => {
    setBusy("tag");
    try {
      const affected = selected.filter((a) => a.tags.includes(tag) === (action === "remove_tags")).length;
      const { done, sent, error } = await postInChunks({ action, tags: [tag] }, ids, NO_UPDATE, mergeUpdate);
      applyUpdate(done);
      if (error) {
        stopped(sent > 0 ? `Changed tags on ${fileCount(done.assets.length)}` : null, error);
        return;
      }
      setTagIn(null);
      if (affected === 0) toast.success(action === "add_tags" ? `Every selected file is already tagged “${tag}”` : `No selected file is tagged “${tag}”`);
      else if (action === "add_tags") toast.success(`Tagged ${fileCount(affected)} “${tag}”`);
      else toast.success(`Removed “${tag}” from ${fileCount(affected)}`);
    } finally {
      setBusy(null);
    }
  };

  const copyUrls = async () => {
    const urls = selected.flatMap((a) => hostedFileUrl(a) ?? a.drive_url ?? []);
    const without = count - urls.length;
    if (urls.length === 0) {
      toast.error(count === 1 ? "This file has no URL to copy." : "None of these files has a URL to copy.");
      return;
    }
    try {
      await navigator.clipboard.writeText(urls.join("\n"));
      toast.success(
        `Copied ${urls.length} ${urls.length === 1 ? "URL" : "URLs"}`,
        without > 0 ? { description: `${fileCount(without)} without a URL left out` } : undefined,
      );
    } catch (error) {
      console.error("Couldn't copy the URLs.", error);
      toast.error("Couldn't copy the URLs.");
    }
  };

  const download = async () => {
    setBusy("download");
    setProgress({ done: 0, total: selected.filter((a) => a.kind === "image").length });
    try {
      const { entries, skipped } = await collectZipEntries(
        selected,
        (url) => fetch(url),
        (done, total) => setProgress({ done, total }),
      );
      const notInZip = skipped.length
        ? `Not in the zip: ${nameList(skipped.map((s: ZipSkip) => `${s.asset.name} (${s.reason})`))}`
        : undefined;
      if (entries.length === 0) {
        toast.error("Nothing to download", { description: notInZip });
        return;
      }
      saveFile(buildZip(entries) as Uint8Array<ArrayBuffer>, `${fileStamp()}.zip`, "application/zip");
      toast.success(`Downloaded ${fileCount(entries.length)} as a zip`, notInZip ? { description: notInZip } : undefined);
    } catch (error) {
      console.error("Couldn't build the zip.", error);
      toast.error(error instanceof Error ? error.message : "Couldn't build the zip.");
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const deleteUnused = async (unused: LibraryAsset[], inUse: LibraryAsset[]) => {
    setBusy("delete");
    try {
      const { done, sent, error } = await postInChunks({ action: "delete" }, unused.map((a) => a.id), NO_DELETE, mergeDelete);
      library.removeAssets([...done.deleted, ...done.missing]);
      setDeleteOpen(false);
      if (error) {
        stopped(sent > 0 ? `Deleted ${fileCount(done.deleted.length)}` : null, error);
        return;
      }
      const kept = [...inUse.map((a) => a.name), ...done.skipped.map((s) => s.name)];
      const notes = deleteNotes(kept, done);
      if (done.deleted.length > 0) {
        toast.success(`Deleted ${fileCount(done.deleted.length)}`, notes ? { description: notes } : undefined);
      } else if (done.missing.length > 0 && kept.length === 0) {
        toast.success("Already deleted");
      } else {
        toast.error("No files deleted", { description: notes });
      }
      onClear();
      void library.reloadUsage();
    } finally {
      setBusy(null);
    }
  };

  const fromMenu = (open: () => void) => () => {
    openingFromMenu.current = true;
    open();
  };

  const moveItems = (
    <>
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
        Move {fileCount(count)} to
      </DropdownMenuLabel>
      <DropdownMenuItem onSelect={() => void move(null)}>
        <Inbox aria-hidden />
        Unfiled
      </DropdownMenuItem>
      {folders.map((folder) => (
        <DropdownMenuItem key={folder.id} onSelect={() => void move(folder)}>
          <Folder aria-hidden />
          <span className="truncate">{folder.name}</span>
        </DropdownMenuItem>
      ))}
    </>
  );

  const tagPanel = (
    <TagPanel
      selected={selected}
      knownTags={knownTags}
      busy={busy != null}
      onAdd={(tag) => void retag("add_tags", tag)}
      onRemove={(tag) => void retag("remove_tags", tag)}
    />
  );

  const progressLabel = progress ? `Downloading ${progress.done} of ${progress.total}` : null;
  const downloadButton = (
    <Button variant="ghost" size="sm" disabled={busy != null || overZipCap} onClick={() => void download()}>
      {busy === "download" ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
      {progressLabel ?? "Download"}
    </Button>
  );

  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--mobile-bottom-clearance)+0.5rem)] z-30 flex justify-center md:left-[calc(var(--sidebar-width,0px)+1rem)] md:right-4 md:group-has-[[data-slot=sidebar][data-state=collapsed]]/sidebar-wrapper:left-[calc(var(--sidebar-width-icon,0px)+1rem)]">
      <section
            ref={liftUploadQueue}
            aria-label="Selected files"
            className="pointer-events-auto flex min-w-0 max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg max-md:w-full max-md:flex-nowrap max-md:justify-start"
          >
            <p className="whitespace-nowrap px-2 text-sm font-medium tabular-nums">
              {progressLabel ? (
                <>
                  <span className="md:hidden">{progressLabel}</span>
                  <span className="max-md:hidden">{count} selected</span>
                </>
              ) : (
                `${count} selected`
              )}
            </p>
            <Button variant="ghost" size="sm" onClick={onClear} aria-label="Clear selection">
              <X aria-hidden />
              Clear
            </Button>
            {canSelectMore && (
              <Button variant="link" size="sm" className="px-2 max-md:hidden" onClick={onSelectAll}>
                Select all {matchingCount} matching
              </Button>
            )}

            <span className="mx-1 h-6 w-px bg-border max-md:hidden" aria-hidden />

            <div className="flex flex-wrap items-center justify-center gap-1 max-md:hidden">
              {canEdit ? (
              <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" disabled={busy != null}>
                    {busy === "move" ? <Loader2 className="animate-spin" aria-hidden /> : <FolderInput aria-hidden />}
                    Move to
                    <ChevronDown className="opacity-60" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="w-56">
                  {moveItems}
                </DropdownMenuContent>
              </DropdownMenu>
              <Popover open={tagIn === "popover"} onOpenChange={(open) => setTagIn(open ? "popover" : null)}>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="sm" disabled={busy != null}>
                    {busy === "tag" ? <Loader2 className="animate-spin" aria-hidden /> : <Tag aria-hidden />}
                    Tag
                    <ChevronDown className="opacity-60" aria-hidden />
                  </Button>
                </PopoverTrigger>
                <PopoverContent side="top" align="center" className="w-80">
                  {tagPanel}
                </PopoverContent>
              </Popover>
              </>
              ) : null}
              <Button variant="ghost" size="sm" disabled={busy != null} onClick={() => void copyUrls()}>
                <Copy aria-hidden />
                Copy URLs
              </Button>
              <ReasonTooltip reason={overZipCap ? ZIP_CAP_HINT : null}>{downloadButton}</ReasonTooltip>
              <ReasonTooltip reason={exportReason}>
                <Button variant="ghost" size="sm" disabled={busy != null || exportReason != null} onClick={exportSelected}>
                  <FileSpreadsheet aria-hidden />
                  Export list
                </Button>
              </ReasonTooltip>
              {canEdit ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy != null}
                onClick={() => setDeleteOpen(true)}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 aria-hidden />
                Delete
              </Button>
              ) : null}
            </div>

            <div className="ml-auto md:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" disabled={busy != null} className="min-h-9">
                    {busy ? <Loader2 className="animate-spin" aria-hidden /> : <MoreHorizontal aria-hidden />}
                    More
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side="top"
                  align="end"
                  className="w-60"
                  onCloseAutoFocus={(event) => {
                    if (!openingFromMenu.current) return;
                    openingFromMenu.current = false;
                    event.preventDefault();
                  }}
                >
                  {canSelectMore && (
                    <>
                      <DropdownMenuItem onSelect={onSelectAll}>
                        <CopyCheck aria-hidden />
                        Select all {matchingCount} matching
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  {canEdit ? (
                  <>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger className="gap-2">
                      <FolderInput className="size-4 text-muted-foreground" aria-hidden />
                      Move to
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-56">{moveItems}</DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuItem onSelect={fromMenu(() => setTagIn("dialog"))}>
                    <Tag aria-hidden />
                    Tag…
                  </DropdownMenuItem>
                  </>
                  ) : null}
                  <DropdownMenuItem onSelect={() => void copyUrls()}>
                    <Copy aria-hidden />
                    Copy URLs
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={overZipCap} onSelect={() => void download()}>
                    <Download aria-hidden />
                    {overZipCap ? `Download (${MAX_ZIP_FILES} files at most)` : "Download"}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={exportReason != null} onSelect={exportSelected}>
                    <FileSpreadsheet aria-hidden />
                    {exportReason ? (
                      <span className="flex flex-col">
                        Export list
                        <span className="text-xs text-muted-foreground">{exportReason}</span>
                      </span>
                    ) : (
                      "Export list"
                    )}
                  </DropdownMenuItem>
                  {canEdit ? (
                  <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={fromMenu(() => setDeleteOpen(true))}>
                    <Trash2 aria-hidden />
                    Delete
                  </DropdownMenuItem>
                  </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
      </section>

      <Dialog open={tagIn === "dialog"} onOpenChange={(open) => !open && setTagIn(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Tag {fileCount(count)}</DialogTitle>
            <DialogDescription>Changes apply to every selected file.</DialogDescription>
          </DialogHeader>
          {tagPanel}
        </DialogContent>
      </Dialog>

      <BulkDeleteDialog
        open={deleteOpen}
        assets={selected}
        usesCount={usesCount}
        usageLoading={usageLoading}
        usageFailed={usageError}
        onRetryUsage={library.reloadUsage}
        deleting={busy === "delete"}
        onClose={() => setDeleteOpen(false)}
        onConfirm={(unused, inUse) => void deleteUnused(unused, inUse)}
      />
    </div>
  );
}
