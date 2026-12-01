"use client";

import { useState, useTransition, type FormEvent } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  Copy,
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Link2,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Presentation,
  Sparkles,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CompanyAsset } from "@/lib/company-assets/store";
import { assetKindLabel, describeAssetLink, type AssetKind, type AssetLink } from "@/lib/company-assets/viewer";
import { formatAdminDate } from "@/lib/format/admin-date";
import { cn } from "@/lib/utils";
import { addAsset, removeAsset, renameAsset, type AssetActionResult } from "./actions";

const KIND_LOOK: Record<AssetKind, { Icon: LucideIcon; tone: string }> = {
  image: { Icon: ImageIcon, tone: "bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  video: { Icon: Film, tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  pdf: { Icon: FileText, tone: "bg-red-500/10 text-red-700 dark:text-red-300" },
  doc: { Icon: FileText, tone: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  sheet: { Icon: FileSpreadsheet, tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  slides: { Icon: Presentation, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  folder: { Icon: Folder, tone: "bg-foreground/[0.06] text-foreground" },
  file: { Icon: File, tone: "bg-foreground/[0.06] text-foreground" },
  artifact: { Icon: Sparkles, tone: "bg-orange-500/10 text-orange-700 dark:text-orange-300" },
  link: { Icon: Link2, tone: "bg-foreground/[0.06] text-foreground" },
};

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

type Run = (work: () => Promise<AssetActionResult>, done: () => void) => void;

function useRun(): [boolean, Run] {
  const [pending, start] = useTransition();
  const run: Run = (work, done) =>
    start(async () => {
      try {
        const result = await work();
        if (result.ok) done();
        else toast.error(result.error);
      } catch {
        toast.error("That did not save. Reload the page and try again.");
      }
    });
  return [pending, run];
}

function AddForm() {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [pending, run] = useRun();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    run(
      () => addAsset({ url, title }),
      () => {
        setUrl("");
        setTitle("");
        toast.success("Link added");
      },
    );
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="asset-url">Link</Label>
          <Input
            id="asset-url"
            type="url"
            inputMode="url"
            required
            maxLength={2000}
            placeholder="https://drive.google.com/…"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="asset-title">
            Name <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="asset-title"
            maxLength={200}
            placeholder="Taken from Drive if left empty"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={pending || !url.trim()} className="md:min-w-28">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
          {pending ? "Adding…" : "Add link"}
        </Button>
      </div>
    </form>
  );
}

function AssetCard({ asset, link, onView, onRename, onRemove }: { asset: CompanyAsset; link: AssetLink; onView: () => void; onRename: () => void; onRemove: () => void }) {
  const { Icon, tone } = KIND_LOOK[link.kind];
  const face = (
    <>
      <span className={cn("relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-xl", tone)}>
        {link.viewer?.type === "image" ? (
          <Image src={link.viewer.src} alt="" fill unoptimized sizes="(min-width: 1280px) 25vw, 50vw" className="object-cover" />
        ) : (
          <Icon className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
        )}
        {link.viewer ? null : (
          <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-background/80 text-foreground shadow-sm" title="Opens in a new tab">
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="mt-2.5 block px-1">
        <span className="line-clamp-2 break-words text-sm font-medium leading-snug text-foreground">{asset.title}</span>
        <span className="mt-1 block truncate text-xs text-muted-foreground">
          {assetKindLabel(link.kind)}
          {link.source ? ` · ${link.source}` : ""}
        </span>
        {link.viewer ? null : <span className="sr-only">Opens in a new tab</span>}
      </span>
    </>
  );
  const faceClass =
    "block w-full rounded-xl text-left outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";

  return (
    <li className="group relative flex min-w-0 flex-col rounded-2xl border bg-card p-2 shadow-sm sm:p-2.5 transition hover:border-foreground/25 hover:shadow-md">
      {link.viewer ? (
        <button type="button" onClick={onView} className={faceClass}>
          {face}
        </button>
      ) : (
        <a href={asset.url} {...NEW_TAB} className={faceClass}>
          {face}
        </a>
      )}
      <div className="mt-auto flex items-center justify-between gap-1 pl-1 pt-1.5">
        <span className="truncate text-[11px] text-muted-foreground" title={`Added ${formatAdminDate(asset.created_at)}`}>
          {formatAdminDate(asset.created_at)}
        </span>
        <span className="flex shrink-0 items-center">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9">
            <a href={asset.url} {...NEW_TAB} aria-label={`Open ${asset.title} in a new tab`} title="Open in a new tab">
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`More for ${asset.title}`}>
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onRename}>
                <Pencil aria-hidden="true" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  navigator.clipboard.writeText(asset.url).then(
                    () => toast.success("Link copied"),
                    () => toast.error("Could not copy the link."),
                  )
                }
              >
                <Copy aria-hidden="true" />
                Copy link
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onRemove}>
                <Trash2 aria-hidden="true" />
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </div>
    </li>
  );
}

function Viewer({ asset, link, onClose }: { asset: CompanyAsset; link: AssetLink; onClose: () => void }) {
  const viewer = link.viewer;
  if (!viewer) return null;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent
        className="max-w-5xl gap-3 p-4 outline-none sm:max-w-5xl md:p-5"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
      >
        <DialogHeader className="min-w-0 text-left md:pr-10">
          <DialogTitle className="truncate text-base">{asset.title}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span>
              {assetKindLabel(link.kind)}
              {link.source ? ` · ${link.source}` : ""}
            </span>
            <a href={asset.url} {...NEW_TAB} className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
              Open in a new tab
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-lg border bg-muted">
          {viewer.type === "image" ? (
            <Image src={viewer.src} alt={asset.title} width={0} height={0} unoptimized sizes="100vw" className="h-auto max-h-[72dvh] w-auto max-w-full object-contain" />
          ) : viewer.type === "video" ? (
            <video src={viewer.src} controls playsInline preload="metadata" className="max-h-[72dvh] w-full bg-black" />
          ) : (
            <iframe
              src={viewer.src}
              title={asset.title}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              className={cn("w-full bg-background", link.kind === "video" ? "aspect-video" : "h-[72dvh]")}
            />
          )}
        </div>
        {link.driveFileId ? (
          <p className="text-xs text-muted-foreground">Google shows this only to an account that can open the file. If it stays blank, open it in a new tab.</p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RenameDialog({ asset, onClose }: { asset: CompanyAsset; onClose: () => void }) {
  const [title, setTitle] = useState(asset.title);
  const [pending, run] = useRun();
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-md">
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => renameAsset({ id: asset.id, title }), onClose);
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename</DialogTitle>
            <DialogDescription>Only the name on this page changes. The file keeps its own name.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="asset-rename">Name</Label>
            <Input id="asset-rename" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !title.trim()}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveDialog({ asset, onClose }: { asset: CompanyAsset; onClose: () => void }) {
  const [pending, run] = useRun();
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Remove this link?</DialogTitle>
          <DialogDescription>
            “{asset.title}” leaves this page. The file itself is not touched.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button type="button" variant="destructive" disabled={pending} onClick={() => run(() => removeAsset(asset.id), onClose)}>
            {pending ? "Removing…" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Open = { asset: CompanyAsset; as: "view" | "rename" | "remove" };

export function AssetsBoard({ assets }: { assets: CompanyAsset[] }) {
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const current = open ? assets.find((a) => a.id === open.asset.id) ?? open.asset : null;

  return (
    <div className="space-y-6">
      <AddForm />
      {assets.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-6 py-14 text-center">
          <Link2 className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium">Nothing here yet</p>
          <p className="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
            Paste the link to a file, folder or page above and it stays here for everyone who can open this page.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {assets.map((asset) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              link={describeAssetLink(asset.url, asset.mime_type)}
              onView={() => setOpen({ asset, as: "view" })}
              onRename={() => setOpen({ asset, as: "rename" })}
              onRemove={() => setOpen({ asset, as: "remove" })}
            />
          ))}
        </ul>
      )}
      {current && open?.as === "view" ? <Viewer asset={current} link={describeAssetLink(current.url, current.mime_type)} onClose={close} /> : null}
      {current && open?.as === "rename" ? <RenameDialog asset={current} onClose={close} /> : null}
      {current && open?.as === "remove" ? <RemoveDialog asset={current} onClose={close} /> : null}
    </div>
  );
}
