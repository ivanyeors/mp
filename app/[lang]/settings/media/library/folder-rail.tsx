"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Folder, FolderPlus, Images, Inbox, Loader2, MoreHorizontal, Pencil, Plus, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { ALL_MEDIA, UNFILED, type FolderCounts } from "@/lib/media-assets/library-view";
import { cn } from "@/lib/utils";
import type { MediaFolderRow } from "../use-media-library";

type FolderNavProps = {
  folders: MediaFolderRow[];
  counts: FolderCounts;
  value: string;
  onChange: (folder: string) => void;
  onRename: (folder: MediaFolderRow) => void;
  onDelete: (folder: MediaFolderRow) => void;
  canEdit: boolean;
};

export function folderLabel(value: string, folders: MediaFolderRow[]): string {
  if (value === ALL_MEDIA) return "All media";
  if (value === UNFILED) return "Unfiled";
  return folders.find((f) => f.id === value)?.name ?? "All media";
}

function RailItem({
  icon: Icon,
  label,
  count,
  active,
  onSelect,
  menu,
}: {
  icon: LucideIcon;
  label: string;
  count: number;
  active: boolean;
  onSelect: () => void;
  menu?: ReactNode;
}) {
  return (
    <li className="group/folder relative">
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        onClick={onSelect}
        className={cn(
          "flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          menu && "pr-9",
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate" title={label}>
          {label}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
      </button>
      {menu && (
        <div
          data-slot="folder-actions"
          className="absolute right-0.5 top-1/2 -translate-y-1/2 transition-opacity [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/folder:opacity-100 focus-within:opacity-100 has-[[data-state=open]]:opacity-100"
        >
          {menu}
        </div>
      )}
    </li>
  );
}

function FolderMenu({
  folder,
  onRename,
  onDelete,
}: {
  folder: MediaFolderRow;
  onRename: (folder: MediaFolderRow) => void;
  onDelete: (folder: MediaFolderRow) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label={`Folder actions for ${folder.name}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onSelect={() => onRename(folder)}>
          <Pencil aria-hidden />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => onDelete(folder)}>
          <Trash2 aria-hidden />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NewFolderField({ onCreate }: { onCreate: (name: string) => Promise<MediaFolderRow | null> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const close = () => {
    setOpen(false);
    setName("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const created = await onCreate(name);
    setBusy(false);
    if (created) close();
  };

  if (!open) {
    return (
      <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        New folder
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-md border bg-card p-2">
      <Label htmlFor="new-folder-name" className="text-xs">
        New folder name
      </Label>
      <Input
        id="new-folder-name"
        ref={(el) => el?.focus()}
        value={name}
        maxLength={120}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
        className="h-8"
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || !name.trim()}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Create
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function FolderRail({
  folders,
  counts,
  value,
  onChange,
  onRename,
  onDelete,
  onCreate,
  canEdit,
}: FolderNavProps & { onCreate: (name: string) => Promise<MediaFolderRow | null> }) {
  return (
    <nav aria-label="Folders" className="space-y-2">
      <p className="px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Folders</p>
      <ul className="space-y-0.5">
        <RailItem icon={Images} label="All media" count={counts.all} active={value === ALL_MEDIA} onSelect={() => onChange(ALL_MEDIA)} />
        <RailItem icon={Inbox} label="Unfiled" count={counts.unfiled} active={value === UNFILED} onSelect={() => onChange(UNFILED)} />
        {folders.map((folder) => (
          <RailItem
            key={folder.id}
            icon={Folder}
            label={folder.name}
            count={counts.byFolder[folder.id] ?? 0}
            active={value === folder.id}
            onSelect={() => onChange(folder.id)}
            menu={canEdit ? <FolderMenu folder={folder} onRename={onRename} onDelete={onDelete} /> : undefined}
          />
        ))}
      </ul>
      {canEdit ? <NewFolderField onCreate={onCreate} /> : null}
    </nav>
  );
}

export function FolderSelect({
  folders,
  counts,
  value,
  onChange,
  onRename,
  onDelete,
  onRequestCreate,
  canEdit,
}: FolderNavProps & { onRequestCreate: () => void }) {
  const current = folders.find((f) => f.id === value) ?? null;
  const option = (key: string, label: string, count: number) => (
    <SelectItem key={key} value={key}>
      <span className="flex w-full items-center justify-between gap-3">
        <span className="truncate">{label}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
      </span>
    </SelectItem>
  );

  return (
    <>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label="Folder" className="h-9 w-full min-w-0 gap-1 md:w-auto md:max-w-[15rem]">
          <span className="text-muted-foreground">Folder:</span> {folderLabel(value, folders)}
        </SelectTrigger>
        <SelectContent align="start" sheetTitle="Folder" className="w-auto min-w-56">
          {option(ALL_MEDIA, "All media", counts.all)}
          {option(UNFILED, "Unfiled", counts.unfiled)}
          {folders.map((f) => option(f.id, f.name, counts.byFolder[f.id] ?? 0))}
        </SelectContent>
      </Select>
      {canEdit ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="size-9 shrink-0" aria-label="Folder options">
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          <DropdownMenuItem onSelect={onRequestCreate}>
            <FolderPlus aria-hidden />
            New folder
          </DropdownMenuItem>
          {current && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onRename(current)}>
                <Pencil aria-hidden />
                Rename &ldquo;{current.name}&rdquo;
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete(current)}>
                <Trash2 aria-hidden />
                Delete &ldquo;{current.name}&rdquo;
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      ) : null}
    </>
  );
}
