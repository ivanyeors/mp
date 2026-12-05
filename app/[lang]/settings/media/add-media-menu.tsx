"use client";

import { useRef, useState } from "react";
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
import {
  SelectFromDriveDialog,
  importDriveFile,
  type DriveImportedAsset,
} from "@/components/settings/select-from-drive-dialog";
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
  folderId,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string | null;
  onImported: (asset: DriveImportedAsset, existing: boolean) => void;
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
    const result = await importDriveFile({ fileId: preview.id, name: preview.name }, folderId);
    setImporting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const importedKind = result.asset.kind ?? kindFromMime(preview.mimeType);
    if (result.existing) toast.success("Already in the library. Opened the existing asset.");
    else if (importedKind === "image") toast.success("Imported image from Drive");
    else toast.success(`Imported ${importedKind} as Drive link (not hosted)`);
    if (result.moveError) toast.error(result.moveError);
    onImported(result.asset, result.existing);
    close();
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
  folderId,
  onFiles,
  onImported,
  onOpenAsset,
}: {
  folderId: string | null;
  onFiles: (files: File[]) => void;
  onImported: (asset: DriveImportedAsset) => void;
  onOpenAsset: (id: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [driveBrowseOpen, setDriveBrowseOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);

  return (
    <>
      <input
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        ref={fileInputRef}
        data-slot="upload-files-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
        tabIndex={-1}
        aria-hidden
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>
            <Plus aria-hidden />
            Add media
            <ChevronDown className="opacity-70" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
            <Upload aria-hidden />
            Upload files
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
      <SelectFromDriveDialog
        open={driveBrowseOpen}
        onOpenChange={setDriveBrowseOpen}
        folderId={folderId}
        onImported={(assets) => assets.forEach(onImported)}
      />
      <PasteDriveLinkDialog
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        folderId={folderId}
        onImported={(asset, existing) => {
          onImported(asset);
          if (existing) onOpenAsset(asset.id);
        }}
      />
    </>
  );
}
