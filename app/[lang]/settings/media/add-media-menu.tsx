"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { ChevronDown, HardDrive, Link as LinkIcon, Loader2, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectFromDriveDialog } from "@/components/settings/select-from-drive-dialog";
import { uploadImage } from "@/lib/media-assets/upload-image";
import { getApiErrorMessage } from "@/lib/utils";
import { KIND_ICON } from "./library/asset-thumb";

type DrivePreview = {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink: string | null;
  size: number | null;
  isFolder: boolean;
};

function kindFromMime(mimeType: string): "image" | "video" | "pdf" | "other" {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType === "application/pdf") return "pdf";
  return "other";
}

function PasteDriveLinkDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (assetId: string | null, existing: boolean) => void;
}) {
  const [driveUrl, setDriveUrl] = useState("");
  const [preview, setPreview] = useState<DrivePreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const kind = preview ? kindFromMime(preview.mimeType) : null;
  const KindIcon = KIND_ICON[kind === "other" || kind == null ? "link" : kind];

  const close = () => {
    setDriveUrl("");
    setPreview(null);
    onOpenChange(false);
  };

  const handlePreview = async () => {
    const url = driveUrl.trim();
    if (!url) {
      toast.error("Paste a Google Drive link first");
      return;
    }
    setPreviewing(true);
    setPreview(null);
    try {
      const res = await fetch(`/api/media/drive/resolve?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(getApiErrorMessage(data.error, "Couldn't open that Drive link."));
        return;
      }
      if (data.file.isFolder) {
        toast.error("Folders can't be imported. Paste a link to a file.");
        return;
      }
      setPreview(data.file as DrivePreview);
    } catch (error) {
      console.error("Drive preview error", error);
      toast.error("Couldn't open that Drive link.");
    } finally {
      setPreviewing(false);
    }
  };

  const handleImport = async () => {
    if (!preview) return;
    setImporting(true);
    try {
      const res = await fetch("/api/media/import/drive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: preview.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(getApiErrorMessage(data.error, "Couldn't import."));
        return;
      }
      const importedKind = data.asset?.kind ?? kindFromMime(preview.mimeType);
      if (data.existing) toast.success("Already in the library. Opened the existing asset.");
      else if (importedKind === "image") toast.success("Imported image from Drive");
      else toast.success(`Imported ${importedKind} as Drive link (not hosted)`);
      onImported(data.asset?.id ?? null, Boolean(data.existing));
      close();
    } catch (error) {
      console.error("Drive import error", error);
      toast.error("Couldn't import.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Paste a Drive link</DialogTitle>
          <DialogDescription>
            Images are copied to the site. Videos and PDFs stay in Drive and are linked.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void handlePreview();
          }}
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="drive-link">Google Drive file link</Label>
            <Input
              id="drive-link"
              type="url"
              inputMode="url"
              placeholder="https://drive.google.com/file/d/…"
              value={driveUrl}
              onChange={(e) => {
                setDriveUrl(e.target.value);
                setPreview(null);
              }}
            />
          </div>
          <Button type="submit" variant="outline" disabled={previewing || !driveUrl.trim()}>
            {previewing && <Loader2 className="animate-spin" aria-hidden />}
            Preview
          </Button>
        </form>
        {preview && kind && (
          <div className="flex items-start gap-3 rounded-lg border bg-background p-3">
            <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
              {preview.thumbnailLink ? (
                <Image
                  src={preview.thumbnailLink}
                  alt=""
                  fill
                  unoptimized
                  sizes="5rem"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              ) : (
                <KindIcon className="size-8 text-muted-foreground opacity-60" aria-hidden />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-sm font-medium" title={preview.name}>
                {preview.name}
              </p>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                {kind}
                {preview.size != null ? `, ${(preview.size / 1024).toFixed(1)} KB` : ""}
              </p>
              {kind === "video" || kind === "pdf" ? (
                <p className="text-xs text-muted-foreground">Will import as a Drive link (not copied to site storage).</p>
              ) : kind === "other" ? (
                <p className="text-xs text-destructive">This file type can&apos;t be imported.</p>
              ) : null}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => void handleImport()} disabled={!preview || importing || kind === "other"}>
            {importing && <Loader2 className="animate-spin" aria-hidden />}
            Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AddMediaMenu({
  onAdded,
  onOpenAsset,
}: {
  onAdded: () => void;
  onOpenAsset: (id: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [driveBrowseOpen, setDriveBrowseOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const res = await uploadImage(file);
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    onAdded();
    toast.success("Image uploaded");
  };

  return (
    <>
      <input
        type="file"
        accept="image/*"
        className="hidden"
        ref={fileInputRef}
        onChange={handleUpload}
        disabled={uploading}
        tabIndex={-1}
        aria-hidden
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button disabled={uploading}>
            {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
            {uploading ? "Uploading…" : "Add media"}
            <ChevronDown className="opacity-70" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
            <Upload aria-hidden />
            Upload image
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDriveBrowseOpen(true)}>
            <HardDrive aria-hidden />
            Select from Drive
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPasteOpen(true)}>
            <LinkIcon aria-hidden />
            Paste a Drive link
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SelectFromDriveDialog open={driveBrowseOpen} onOpenChange={setDriveBrowseOpen} onImported={onAdded} />
      <PasteDriveLinkDialog
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        onImported={(assetId, existing) => {
          onAdded();
          if (existing && assetId) onOpenAsset(assetId);
        }}
      />
    </>
  );
}
