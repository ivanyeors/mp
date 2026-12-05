"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowLeftRight, ExternalLink, Link as LinkIcon, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import { formatAdminDate, formatAdminRelative } from "@/lib/format/admin-date";
import { toLibraryAsset, type LibraryAsset } from "@/lib/media-assets/library-view";
import { getApiErrorMessage } from "@/lib/utils";
import type { MediaFolderRow, UsageEntry } from "../use-media-library";
import { KIND_ICON } from "./asset-thumb";
import { UsageIcon, usageTypeLabel } from "./usage-labels";

type DetailProps = {
  folders: MediaFolderRow[];
  knownTags: string[];
  usages: UsageEntry[];
  usageLoading: boolean;
  nowMs: number;
  onSaved: (asset: LibraryAsset) => void;
  onUsagesLoaded: (id: string, usages: UsageEntry[]) => void;
  onReplace: (asset: LibraryAsset) => void;
  onDelete: (asset: LibraryAsset) => void;
};

export function AssetDetailSheet({
  asset,
  onClose,
  ...props
}: DetailProps & { asset: LibraryAsset | null; onClose: () => void }) {
  return (
    <Sheet
      open={asset != null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent side="right" className="w-full sm:max-w-md">
        {asset && <AssetDetailBody key={asset.id} asset={asset} {...props} />}
      </SheetContent>
    </Sheet>
  );
}

function AssetDetailBody({
  asset,
  folders,
  knownTags,
  usages,
  usageLoading,
  nowMs,
  onSaved,
  onUsagesLoaded,
  onReplace,
  onDelete,
}: DetailProps & { asset: LibraryAsset }) {
  const [editName, setEditName] = useState(asset.name);
  const [editAlt, setEditAlt] = useState(asset.alt_text ?? "");
  const [editFolderId, setEditFolderId] = useState<string | null>(asset.folder_id);
  const [editTags, setEditTags] = useState<string[]>([...asset.tags]);
  const [tagInput, setTagInput] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [reimporting, setReimporting] = useState(false);
  const [usagesFetched, setUsagesFetched] = useState(false);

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
  });

  const lastUsed = formatAdminRelative(asset.last_used_at, nowMs);
  const KindIcon = KIND_ICON[asset.kind];

  const handleSaveMeta = async () => {
    const name = editName.trim();
    if (!name) {
      toast.error("Enter a name.");
      return;
    }
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/media-assets/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          alt_text: asset.kind === "image" ? editAlt : undefined,
          folder_id: editFolderId,
          tags: editTags,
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
      setEditFolderId(updated.folder_id);
      setEditTags([...updated.tags]);
      onSaved(updated);
      toast.success("Saved");
    } catch (error) {
      console.error("Save meta error", error);
      toast.error("Couldn't save.");
    } finally {
      setSavingMeta(false);
    }
  };

  const handleReimport = async () => {
    setReimporting(true);
    try {
      const res = await fetch(`/api/media-assets/${asset.id}/reimport`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(getApiErrorMessage(data.error, "Re-import failed"));
        return;
      }
      onSaved(toLibraryAsset({ ...asset, ...data.asset }));
      toast.success("Re-imported from Drive");
    } catch (error) {
      console.error("Re-import error", error);
      toast.error("Re-import failed");
    } finally {
      setReimporting(false);
    }
  };

  const unchanged =
    editName.trim() === asset.name &&
    editAlt === (asset.alt_text ?? "") &&
    (editFolderId ?? null) === (asset.folder_id ?? null) &&
    JSON.stringify(editTags) === JSON.stringify(asset.tags);

  return (
    <>
      <SheetHeader>
        <SheetTitle className="truncate pr-8">{asset.name}</SheetTitle>
        <SheetDescription>
          {asset.kind.toUpperCase()}, {formatAdminDate(asset.created_at)}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-4">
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
              <KindIcon className="h-10 w-10 text-muted-foreground opacity-60" aria-hidden />
              <span className="text-xs text-muted-foreground">Drive link only</span>
            </div>
          )}
        </div>

        {asset.hosted_url && (asset.kind === "video" || asset.kind === "pdf") && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Preview thumbnail</p>
            <div className="relative h-28 w-28 overflow-hidden rounded-md border bg-muted">
              <Image src={asset.hosted_url} alt="" fill unoptimized sizes="7rem" className="object-cover" />
            </div>
          </div>
        )}

        {asset.hosted_url && asset.kind === "image" && (
          <div className="space-y-1.5">
            <Label htmlFor="asset-url" className="text-xs text-muted-foreground">
              URL
            </Label>
            <div className="flex gap-2">
              <input
                id="asset-url"
                readOnly
                value={asset.hosted_url}
                className="flex-1 truncate rounded-md border bg-muted/50 px-2 py-1.5 text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                aria-label="Copy URL"
                onClick={() => {
                  void navigator.clipboard.writeText(asset.hosted_url!);
                  toast.success("URL copied to clipboard");
                }}
              >
                <LinkIcon className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
          </div>
        )}

        {asset.drive_url && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Google Drive</p>
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-start"
              onClick={() => window.open(asset.drive_url!, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink className="mr-2 h-3.5 w-3.5" aria-hidden />
              Open in Drive
            </Button>
          </div>
        )}

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="asset-name" className="text-xs text-muted-foreground">
              Name
            </Label>
            <Input id="asset-name" value={editName} onChange={(e) => setEditName(e.target.value)} />
          </div>
          {asset.kind === "image" && (
            <div className="space-y-1.5">
              <Label htmlFor="asset-alt" className="text-xs text-muted-foreground">
                Alt text
              </Label>
              <Textarea
                id="asset-alt"
                value={editAlt}
                onChange={(e) => setEditAlt(e.target.value)}
                rows={2}
                placeholder="Describe the image for accessibility"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="asset-folder" className="text-xs text-muted-foreground">
              Folder
            </Label>
            <select
              id="asset-folder"
              value={editFolderId ?? ""}
              onChange={(e) => setEditFolderId(e.target.value ? e.target.value : null)}
              className="w-full rounded-md border bg-background px-3 py-2 text-base active:bg-press max-md:min-h-11 md:text-sm"
            >
              <option value="">Unfiled</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asset-tag-input" className="text-xs text-muted-foreground">
              Tags
            </Label>
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {editTags.map((tag) => (
                <Badge key={tag} variant="secondary" className="gap-1 text-xs">
                  {tag}
                  <button
                    type="button"
                    onClick={() => setEditTags((prev) => prev.filter((t) => t !== tag))}
                    className="ml-0.5 transition-colors hover:text-destructive"
                    aria-label={`Remove tag ${tag}`}
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
            <Input
              id="asset-tag-input"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                const val = tagInput.trim().toLowerCase();
                if (val && !editTags.includes(val)) setEditTags((prev) => [...prev, val]);
                setTagInput("");
              }}
              list="media-known-tags"
              placeholder="Type a tag and press Enter"
              className="text-sm"
            />
            <datalist id="media-known-tags">
              {knownTags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <Button size="sm" onClick={handleSaveMeta} disabled={savingMeta || unchanged}>
            {savingMeta ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
            Save
          </Button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">
            Used in ({usages.length} {usages.length === 1 ? "place" : "places"})
          </p>
          {usageLoading && !usagesFetched ? (
            <div className="flex justify-center py-4">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading uses" />
            </div>
          ) : usages.length === 0 ? (
            <p className="py-2 text-xs text-muted-foreground">This asset is not used anywhere.</p>
          ) : (
            <div className="space-y-1.5">
              {usages.map((usage, i) => (
                <div
                  key={`${usage.ref_id}-${usage.type}-${i}`}
                  className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
                >
                  <UsageIcon type={usage.type} />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {usageTypeLabel(usage.type)}
                    </span>
                    <p className="truncate text-xs font-medium">{usage.label}</p>
                  </div>
                  {(usage.type === "blog_featured" || usage.type === "blog_inline") && (
                    <a
                      href={`/en-US/settings/blogs/${usage.ref_id}`}
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                      aria-label="Edit blog post"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  )}
                  {usage.type === "email_campaign" && (
                    <a
                      href={`/en-US/settings/campaigns/${usage.ref_id}`}
                      className="shrink-0 text-muted-foreground hover:text-foreground"
                      aria-label="Open the campaign"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
          {lastUsed && (
            <p className="text-[10px] text-muted-foreground" suppressHydrationWarning>
              Last used {lastUsed}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t pt-2">
          {asset.kind === "image" && asset.drive_file_id && (
            <Button variant="outline" className="w-full justify-start" onClick={handleReimport} disabled={reimporting}>
              {reimporting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <RotateCcw className="mr-2 h-4 w-4" aria-hidden />
              )}
              Re-import from Drive
            </Button>
          )}
          {usages.length > 0 && asset.hosted_url && (
            <Button variant="outline" className="w-full justify-start" onClick={() => onReplace(asset)}>
              <ArrowLeftRight className="mr-2 h-4 w-4" aria-hidden />
              Replace everywhere
            </Button>
          )}
          <Button variant="destructive" className="w-full justify-start" onClick={() => onDelete(asset)}>
            <Trash2 className="mr-2 h-4 w-4" aria-hidden />
            Delete
          </Button>
        </div>
      </div>
    </>
  );
}
