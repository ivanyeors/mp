"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Link as LinkIcon,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import { formatAdminDate, formatAdminRelative } from "@/lib/format/admin-date";
import { getLocaleOrDefault, withLocale } from "@/lib/i18n/routing";
import {
  KIND_LABEL,
  assetDimensions,
  formatBytes,
  toLibraryAsset,
  type LibraryAsset,
} from "@/lib/media-assets/library-view";
import { getApiErrorMessage } from "@/lib/utils";
import type { MediaFolderRow, UsageEntry } from "../use-media-library";
import { canReplace } from "./asset-actions-menu";
import { assetUrl, copyAssetUrl, downloadAsset, hostedFile } from "./asset-file-actions";
import { KIND_ICON } from "./asset-thumb";
import { places } from "./delete-in-use-dialog";
import { UsageIcon, usageTypeLabel } from "./usage-labels";

type Draft = {
  assetId: string;
  name: string;
  alt: string;
  folderId: string | null;
  tags: string[];
  tagInput: string;
};

const cleanTag = (tag: string) => tag.trim().toLowerCase();

export function draftFor(asset: LibraryAsset): Draft {
  return {
    assetId: asset.id,
    name: asset.name,
    alt: asset.alt_text ?? "",
    folderId: asset.folder_id,
    tags: [...asset.tags],
    tagInput: "",
  };
}

export function draftTags(draft: Pick<Draft, "tags" | "tagInput">): string[] {
  const pending = cleanTag(draft.tagInput);
  const tags = draft.tags.map(cleanTag).filter(Boolean);
  return [...new Set(pending ? [...tags, pending] : tags)];
}

export function draftChanged(draft: Draft, asset: LibraryAsset): boolean {
  const tags = draftTags(draft);
  const saved = new Set(asset.tags.map(cleanTag));
  return (
    draft.name.trim() !== asset.name ||
    (asset.kind === "image" && draft.alt !== (asset.alt_text ?? "")) ||
    (draft.folderId ?? null) !== (asset.folder_id ?? null) ||
    tags.length !== saved.size ||
    tags.some((t) => !saved.has(t))
  );
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

type DetailProps = {
  folders: MediaFolderRow[];
  knownTags: string[];
  usages: UsageEntry[];
  usageLoading: boolean;
  nowMs: number;
  onSaved: (asset: LibraryAsset) => void;
  onUsagesLoaded: (id: string, usages: UsageEntry[]) => void;
  onReferencesMoved: () => void;
  onReplace: (asset: LibraryAsset) => void;
  onDelete: (asset: LibraryAsset) => void;
  canEdit: boolean;
};

export function AssetDetailSheet({
  asset,
  prevId,
  nextId,
  onNavigate,
  onClose,
  ...props
}: DetailProps & {
  asset: LibraryAsset | null;
  prevId: string | null;
  nextId: string | null;
  onNavigate: (id: string) => void;
  onClose: () => void;
}) {
  const [stored, setStored] = useState<Draft | null>(null);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const draft = asset ? (stored?.assetId === asset.id ? stored : draftFor(asset)) : null;
  const dirty = Boolean(asset && draft && draftChanged(draft, asset));

  const leave = (action: () => void) => {
    const go = () => {
      setStored(null);
      action();
    };
    if (dirty) setPendingLeave(() => go);
    else go();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isTypingTarget(e.target)) return;
    const target = e.key === "ArrowLeft" ? prevId : nextId;
    if (!target) return;
    e.preventDefault();
    leave(() => onNavigate(target));
  };

  return (
    <>
      <Sheet
        open={asset != null}
        onOpenChange={(open) => {
          if (!open) leave(onClose);
        }}
      >
        <SheetContent side="right" className="w-full sm:max-w-md" onKeyDown={onKeyDown}>
          {asset && draft && (
            <AssetDetailBody
              key={asset.id}
              asset={asset}
              draft={draft}
              onDraftChange={(patch) => setStored({ ...draft, ...patch })}
              onDraftSaved={(saved) => setStored(draftFor(saved))}
              dirty={dirty}
              prevId={prevId}
              nextId={nextId}
              onNavigate={(id) => leave(() => onNavigate(id))}
              {...props}
              onReplace={(a) => leave(() => props.onReplace(a))}
            />
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={pendingLeave != null} onOpenChange={(open) => !open && setPendingLeave(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Discard changes?</DialogTitle>
            <DialogDescription>Your edits to this file haven&apos;t been saved.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingLeave(null)}>
              Keep editing
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const go = pendingLeave;
                setPendingLeave(null);
                go?.();
              }}
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</h3>;
}

function AssetDetailBody({
  asset,
  draft,
  onDraftChange,
  onDraftSaved,
  dirty,
  prevId,
  nextId,
  onNavigate,
  folders,
  knownTags,
  usages,
  usageLoading,
  nowMs,
  onSaved,
  onUsagesLoaded,
  onReferencesMoved,
  onReplace,
  onDelete,
  canEdit,
}: DetailProps & {
  asset: LibraryAsset;
  draft: Draft;
  onDraftChange: (patch: Partial<Draft>) => void;
  onDraftSaved: (saved: LibraryAsset) => void;
  dirty: boolean;
  prevId: string | null;
  nextId: string | null;
  onNavigate: (id: string) => void;
}) {
  const locale = getLocaleOrDefault(usePathname() ?? "/");
  const [saving, setSaving] = useState(false);
  const [reimporting, setReimporting] = useState(false);
  const [usagesFetched, setUsagesFetched] = useState(false);
  const [addedBy, setAddedBy] = useState<string | null>(null);

  useOncePerKey(asset.id, (id) => {
    void (async () => {
      try {
        const res = await fetch(`/api/media-assets/${id}/usage`);
        const data = await res.json();
        if (data.ok && Array.isArray(data.usages)) onUsagesLoaded(id, data.usages);
      } catch {
        toast.error("Couldn't check where this file is used.");
      } finally {
        setUsagesFetched(true);
      }
    })();
    if (asset.created_by) {
      void (async () => {
        try {
          const res = await fetch(`/api/media-assets/${id}`);
          const data = await res.json();
          if (data.ok && typeof data.added_by === "string") setAddedBy(data.added_by);
        } catch (error) {
          console.error("Couldn't load who added the file.", error);
        }
      })();
    }
  });

  const KindIcon = KIND_ICON[asset.kind];
  const lastUsed = formatAdminRelative(asset.last_used_at, nowMs);
  const dimensions = assetDimensions(asset);
  const folderName = folders.find((f) => f.id === asset.folder_id)?.name ?? "Unfiled";
  const hosted = hostedFile(asset);
  const url = assetUrl(asset);

  const commitTagInput = () => {
    const tags = draftTags(draft);
    if (cleanTag(draft.tagInput)) onDraftChange({ tags, tagInput: "" });
  };

  const save = async () => {
    const name = draft.name.trim();
    if (!name) {
      toast.error("Enter a name.");
      return;
    }
    const tags = draftTags(draft);
    onDraftChange({ tags, tagInput: "" });
    setSaving(true);
    try {
      const res = await fetch(`/api/media-assets/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          alt_text: asset.kind === "image" ? draft.alt : undefined,
          folder_id: draft.folderId,
          tags,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(getApiErrorMessage(data.error, "Couldn't save."));
        return;
      }
      const updated: LibraryAsset = {
        ...asset,
        name: data.asset.name,
        alt_text: data.asset.alt_text ?? null,
        folder_id: data.asset.folder_id ?? null,
        tags: Array.isArray(data.asset.tags) ? data.asset.tags : [],
      };
      onSaved(updated);
      onDraftSaved(updated);
      toast.success("Saved");
    } catch (error) {
      console.error("Save error", error);
      toast.error("Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const reimport = async () => {
    setReimporting(true);
    try {
      const res = await fetch(`/api/media-assets/${asset.id}/reimport`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(getApiErrorMessage(data.error, "Re-import failed"));
        return;
      }
      onSaved(toLibraryAsset({ ...asset, ...data.asset }));
      onReferencesMoved();
      toast.success(
        "Re-imported from Drive",
        data.oldFileKept && data.oldFileKeptReason
          ? { description: `The old file was kept: ${data.oldFileKeptReason}` }
          : undefined,
      );
    } catch (error) {
      console.error("Re-import error", error);
      toast.error("Re-import failed");
    } finally {
      setReimporting(false);
    }
  };

  return (
    <>
      <SheetHeader className="gap-2 md:pr-14">
        <SheetTitle className="truncate">{asset.name}</SheetTitle>
        <div className="flex items-center justify-between gap-2">
          <SheetDescription>
            {KIND_LABEL[asset.kind]}
            {dimensions ? ` · ${dimensions}` : ""}
            {asset.byte_size != null ? ` · ${formatBytes(asset.byte_size)}` : ""}
          </SheetDescription>
          <div className="flex shrink-0 gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Previous file"
              disabled={!prevId}
              onClick={() => prevId && onNavigate(prevId)}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Next file"
              disabled={!nextId}
              onClick={() => nextId && onNavigate(nextId)}
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </div>
      </SheetHeader>

      <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-6 max-md:pb-24">
        <div className="flex min-h-32 items-center justify-center overflow-hidden rounded-lg border bg-muted">
          {asset.drive_file_id && (asset.kind === "video" || asset.kind === "pdf") ? (
            <iframe
              src={`https://drive.google.com/file/d/${asset.drive_file_id}/preview`}
              title={asset.name}
              className="aspect-video w-full bg-background"
              allow="autoplay"
            />
          ) : asset.hosted_url ? (
            <Image
              src={asset.hosted_url}
              alt={asset.alt_text || asset.name}
              width={0}
              height={0}
              unoptimized
              sizes="28rem"
              className="h-auto max-h-64 w-full object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 py-10">
              <KindIcon className="size-10 text-muted-foreground opacity-60" aria-hidden />
              <span className="text-xs text-muted-foreground">Drive link only</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {hosted && (
            <Button size="sm" variant="outline" onClick={() => void downloadAsset(asset)}>
              <Download aria-hidden />
              Download
            </Button>
          )}
          {url && (
            <Button size="sm" variant="outline" onClick={() => copyAssetUrl(asset)}>
              <LinkIcon aria-hidden />
              Copy URL
            </Button>
          )}
        </div>

        <section className="space-y-2" aria-labelledby="asset-facts-title">
          <SectionTitle>
            <span id="asset-facts-title">File</span>
          </SectionTitle>
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
            <Fact label="Kind">{KIND_LABEL[asset.kind]}</Fact>
            {dimensions && <Fact label="Dimensions">{dimensions} px</Fact>}
            {asset.byte_size != null && <Fact label="File size">{formatBytes(asset.byte_size)}</Fact>}
            {asset.mime_type && <Fact label="Type">{asset.mime_type}</Fact>}
            <Fact label="Added">
              {formatAdminDate(asset.created_at)}
              {addedBy ? ` by ${addedBy}` : ""}
            </Fact>
            <Fact label="Folder">{folderName}</Fact>
            <Fact label="Source">
              {asset.drive_url ? (
                <a
                  href={asset.drive_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
                >
                  Google Drive · Open in Drive
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              ) : asset.drive_file_id ? (
                "Google Drive"
              ) : (
                "Uploaded"
              )}
            </Fact>
          </dl>
        </section>

        <section className="space-y-3" aria-labelledby="asset-edit-title">
          <SectionTitle>
            <span id="asset-edit-title">Details</span>
          </SectionTitle>
          <fieldset disabled={!canEdit} className="min-w-0 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="asset-name">Name</Label>
            <Input id="asset-name" value={draft.name} onChange={(e) => onDraftChange({ name: e.target.value })} />
          </div>
          {asset.kind === "image" && (
            <div className="space-y-1.5">
              <Label htmlFor="asset-alt">Alt text</Label>
              <Textarea
                id="asset-alt"
                value={draft.alt}
                onChange={(e) => onDraftChange({ alt: e.target.value })}
                rows={2}
                aria-describedby="asset-alt-hint"
              />
              <p id="asset-alt-hint" className="text-xs text-muted-foreground">
                Describe what&apos;s in the photo for people who can&apos;t see it.
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="asset-folder">Folder</Label>
            <Select value={draft.folderId ?? ""} onValueChange={(folderId) => onDraftChange({ folderId: folderId || null })}>
              <SelectTrigger id="asset-folder" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent sheetTitle="Folder">
                <SelectItem value="">Unfiled</SelectItem>
                {folders.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asset-tag-input">Tags</Label>
            {draft.tags.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
                {draft.tags.map((tag) => (
                  <li key={tag}>
                    <Badge variant="secondary" className="gap-1 text-xs">
                      {tag}
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => onDraftChange({ tags: draft.tags.filter((t) => t !== tag) })}
                          className="-mr-1 inline-flex size-5 items-center justify-center rounded-sm transition-colors hover:text-destructive active:bg-press max-md:size-8"
                          aria-label={`Remove tag ${tag}`}
                        >
                          <span aria-hidden>×</span>
                        </button>
                      ) : null}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            {canEdit ? (
            <Input
              id="asset-tag-input"
              value={draft.tagInput}
              onChange={(e) => onDraftChange({ tagInput: e.target.value })}
              onBlur={commitTagInput}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                commitTagInput();
              }}
              list="media-known-tags"
              placeholder="Type a tag and press Enter"
            />
            ) : draft.tags.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tags</p>
            ) : null}
            <datalist id="media-known-tags">
              {knownTags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          </fieldset>
          {canEdit ? (
            <Button size="sm" onClick={() => void save()} disabled={saving || !dirty}>
              {saving && <Loader2 className="animate-spin" aria-hidden />}
              Save
            </Button>
          ) : null}
        </section>

        <section className="space-y-2" aria-labelledby="asset-uses-title">
          <SectionTitle>
            <span id="asset-uses-title">Used in {usages.length > 0 ? `(${places(usages.length)})` : ""}</span>
          </SectionTitle>
          {usageLoading && !usagesFetched ? (
            <div className="flex justify-center py-4">
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading uses" />
            </div>
          ) : usages.length === 0 ? (
            <p className="py-1 text-sm text-muted-foreground">Not used anywhere yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {usages.map((usage, i) => {
                const row = (
                  <>
                    <UsageIcon type={usage.type} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] tracking-wide text-muted-foreground uppercase">
                        {usageTypeLabel(usage.type)}
                      </span>
                      <span className="block truncate text-sm font-medium">{usage.label}</span>
                    </span>
                  </>
                );
                const rowClass = "flex items-center gap-2 rounded-md border px-3 py-2";
                return (
                  <li key={`${usage.type}-${usage.ref_id}-${i}`}>
                    {usage.href ? (
                      <a
                        href={withLocale(usage.href, locale)}
                        className={`${rowClass} bg-muted/30 transition-colors hover:bg-muted active:bg-press`}
                      >
                        {row}
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </a>
                    ) : (
                      <div className={`${rowClass} bg-muted/30`}>{row}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {lastUsed && (
            <p className="text-xs text-muted-foreground" suppressHydrationWarning>
              Last used {lastUsed}
            </p>
          )}
        </section>

        {canEdit ? (
        <div className="flex flex-col gap-2 border-t pt-4">
          {usages.length > 0 && canReplace(asset) && (
            <Button variant="outline" className="w-full justify-start" onClick={() => onReplace(asset)}>
              <ArrowLeftRight aria-hidden />
              Replace everywhere
            </Button>
          )}
          {asset.kind === "image" && asset.drive_file_id && (
            <Button variant="outline" className="w-full justify-start" onClick={() => void reimport()} disabled={reimporting}>
              {reimporting ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}
              Re-import from Drive
            </Button>
          )}
          <Button variant="destructive" className="w-full justify-start" onClick={() => onDelete(asset)}>
            <Trash2 aria-hidden />
            Delete
          </Button>
        </div>
        ) : null}
      </div>
    </>
  );
}
