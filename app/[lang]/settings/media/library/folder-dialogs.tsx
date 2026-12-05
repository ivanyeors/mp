"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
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
import type { MediaFolderRow } from "../use-media-library";

export type FolderNameRequest =
  | { mode: "create" }
  | { mode: "rename"; folder: MediaFolderRow };

export function FolderNameDialog({
  request,
  onClose,
  onSubmit,
}: {
  request: FolderNameRequest | null;
  onClose: () => void;
  onSubmit: (request: FolderNameRequest, name: string) => Promise<boolean>;
}) {
  return (
    <Dialog open={request != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        {request && (
          <FolderNameForm
            key={request.mode === "rename" ? request.folder.id : "create"}
            request={request}
            onClose={onClose}
            onSubmit={onSubmit}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function FolderNameForm({
  request,
  onClose,
  onSubmit,
}: {
  request: FolderNameRequest;
  onClose: () => void;
  onSubmit: (request: FolderNameRequest, name: string) => Promise<boolean>;
}) {
  const current = request.mode === "rename" ? request.folder.name : "";
  const [name, setName] = useState(current);
  const [saving, setSaving] = useState(false);
  const unchanged = !name.trim() || name.trim() === current;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (unchanged) return;
    setSaving(true);
    const ok = await onSubmit(request, name);
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{request.mode === "rename" ? "Rename folder" : "New folder"}</DialogTitle>
        <DialogDescription>
          {request.mode === "rename"
            ? "The files in it stay where they are."
            : "Folders only organise the library. Nothing on the site changes."}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="folder-name-field">Folder name</Label>
        <Input
          id="folder-name-field"
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || unchanged}>
          {saving && <Loader2 className="animate-spin" aria-hidden />}
          {request.mode === "rename" ? "Rename folder" : "Create folder"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DeleteFolderDialog({
  folder,
  fileCount,
  onClose,
  onConfirm,
}: {
  folder: MediaFolderRow | null;
  fileCount: number;
  onClose: () => void;
  onConfirm: (folder: MediaFolderRow) => Promise<boolean>;
}) {
  const [deleting, setDeleting] = useState(false);
  const files = `${fileCount} ${fileCount === 1 ? "file" : "files"}`;

  return (
    <Dialog open={folder != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete &ldquo;{folder?.name}&rdquo;?</DialogTitle>
          <DialogDescription>
            {fileCount > 0
              ? `Its ${files} move to Unfiled. The files themselves are not deleted.`
              : "The folder is empty. No files are affected."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={deleting}
            onClick={async () => {
              if (!folder) return;
              setDeleting(true);
              const ok = await onConfirm(folder);
              setDeleting(false);
              if (ok) onClose();
            }}
          >
            {deleting && <Loader2 className="animate-spin" aria-hidden />}
            Delete folder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
