"use client";

import { useCallback, useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import Image from "next/image";
import { CheckCircle2, ChevronDown, ChevronUp, Image as ImageIcon, RotateCcw, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import * as queue from "@/lib/media-assets/upload-queue";
import { postImage, sendWithProgress, sha256OfFile, type UploadedImage } from "@/lib/media-assets/upload-image";
import type { UploadItem } from "@/lib/media-assets/upload-queue";

const revokePreviews = (items: readonly UploadItem[]) => {
  for (const item of items) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
};

export function useUploadQueue({
  onUploaded,
  onBatchDone,
}: {
  onUploaded: (asset: UploadedImage) => void;
  onBatchDone?: () => void;
}) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const current = useRef<UploadItem[]>([]);
  const hashing = useRef(false);
  const seq = useRef(0);
  const revokeUnlessReattached = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const commit = (change: (items: UploadItem[]) => UploadItem[]) => {
    const next = change(current.current);
    if (next === current.current) return;
    current.current = next;
    setItems(next);
  };

  const send = async (item: UploadItem) => {
    const outcome = await postImage(item.file, {
      contentSha256: item.sha256,
      folderId: item.folderId,
      allowDuplicate: item.allowDuplicate,
      send: sendWithProgress((fraction) => commit((all) => queue.setProgress(all, item.id, fraction))),
    });
    commit((all) => queue.settle(all, item.id, outcome));
    if (outcome.kind === "uploaded") onUploaded(outcome.asset);
    if (outcome.kind === "duplicate") setCollapsed(false);
    startReady();
    if (current.current.every(queue.isFinished)) onBatchDone?.();
  };

  const startReady = () => {
    const { items: next, started } = queue.startUploads(current.current);
    if (started.length === 0) return;
    commit(() => next);
    for (const item of started) void send(item);
  };

  const hashWaiting = async () => {
    if (hashing.current) return;
    hashing.current = true;
    try {
      for (let item = queue.nextToHash(current.current); item; item = queue.nextToHash(current.current)) {
        const { id, file } = item;
        const sha256 = await sha256OfFile(file).catch(() => null);
        commit((all) => queue.markHashed(all, id, sha256));
        startReady();
      }
    } finally {
      hashing.current = false;
    }
  };

  const run = () => {
    void hashWaiting();
    startReady();
  };

  const attachPanel = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    clearTimeout(revokeUnlessReattached.current);
    return () => {
      revokeUnlessReattached.current = setTimeout(() => revokePreviews(current.current), 0);
    };
  }, []);

  return {
    items,
    attachPanel,
    collapsed,
    setCollapsed,
    add(files: readonly File[], folderId: string | null) {
      const { images, skipped } = queue.splitImages(files);
      if (skipped > 0) toast.warning(queue.notImagesMessage(skipped));
      if (images.length === 0) return;
      const uploads = images.map((file) => ({
        id: `upload-${(seq.current += 1)}`,
        file,
        folderId,
        previewUrl: URL.createObjectURL(file),
      }));
      if (current.current.every(queue.isFinished)) setCollapsed(false);
      commit((all) => queue.enqueue(all, uploads));
      run();
    },
    retry(id: string) {
      commit((all) => queue.retry(all, id));
      run();
    },
    uploadAnyway(id: string) {
      commit((all) => queue.uploadAnyway(all, id));
      run();
    },
    keepExisting(id: string) {
      commit((all) => queue.keepExisting(all, id));
    },
    dismiss(id: string) {
      revokePreviews(current.current.filter((item) => item.id === id && queue.isFinished(item)));
      commit((all) => queue.dismiss(all, id));
    },
    clearFinished() {
      revokePreviews(current.current.filter(queue.isFinished));
      commit(queue.clearFinished);
    },
  };
}

export type UploadQueue = ReturnType<typeof useUploadQueue>;

export function UploadDropZone({
  folderName,
  onFiles,
  children,
}: {
  folderName: string | null;
  onFiles: (files: File[]) => void;
  children: ReactNode;
}) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const dragStartedInPage = useRef(false);
  const carriesFiles = (event: DragEvent) =>
    !dragStartedInPage.current && Array.from(event.dataTransfer?.types ?? []).includes("Files");

  return (
    <div
      data-slot="upload-drop-zone"
      className="relative"
      onDragStart={() => {
        dragStartedInPage.current = true;
      }}
      onDragEnd={() => {
        dragStartedInPage.current = false;
      }}
      onDragEnter={(e) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        if (!carriesFiles(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        const fromOutside = carriesFiles(e);
        dragStartedInPage.current = false;
        if (!fromOutside) return;
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        onFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {children}
      {dragging && (
        <div
          data-slot="upload-drop-target"
          className="pointer-events-none absolute inset-0 z-30 rounded-xl border-2 border-dashed border-primary bg-background/95 backdrop-blur-sm"
        >
          <div className="sticky top-1/4 flex flex-col items-center gap-2 px-6 py-16 text-center">
            <Upload className="size-9 text-primary" aria-hidden />
            <p className="text-lg font-semibold">
              {folderName ? `Drop to upload to ${folderName}` : "Drop to upload to the library"}
            </p>
            <p className="text-sm text-muted-foreground">Images only. Each one joins the upload queue.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function RowStatus({
  item,
  queue: q,
  onUseExisting,
}: {
  item: UploadItem;
  queue: UploadQueue;
  onUseExisting: (asset: UploadedImage) => void;
}) {
  if (item.status === "hashing") {
    return <p className="text-xs text-muted-foreground">Waiting to upload</p>;
  }
  if (item.status === "uploading") {
    const percent = Math.round(item.progress * 100);
    return (
      <div className="flex items-center gap-2">
        <div
          role="progressbar"
          aria-label={`Uploading ${item.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
        </div>
        <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{percent}%</span>
      </div>
    );
  }
  if (item.status === "done") {
    return (
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
        {item.usedExisting ? "Using the file already in the library" : "Uploaded"}
      </p>
    );
  }
  if (item.status === "duplicate") {
    const existing = item.asset;
    return (
      <div className="space-y-2">
        <p className="text-xs text-amber-700 dark:text-amber-400">{queue.duplicateMessage(item)}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!existing) return;
              q.keepExisting(item.id);
              onUseExisting(existing);
            }}
          >
            Use existing
          </Button>
          <Button size="sm" variant="ghost" onClick={() => q.uploadAnyway(item.id)}>
            Upload anyway
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-destructive">{item.error}</p>
      <Button size="sm" variant="outline" onClick={() => q.retry(item.id)}>
        <RotateCcw aria-hidden />
        Retry
      </Button>
    </div>
  );
}

export function UploadQueuePanel({
  queue: q,
  onUseExisting,
}: {
  queue: UploadQueue;
  onUseExisting: (asset: UploadedImage) => void;
}) {
  const { items, attachPanel, collapsed, setCollapsed } = q;
  const listId = useId();
  if (items.length === 0) return null;
  const anyFinished = items.some(queue.isFinished);
  const problems = items
    .filter((item) => item.status === "failed" || item.status === "duplicate")
    .map((item) => `${item.name}: ${item.status === "failed" ? item.error : queue.duplicateMessage(item)}`)
    .map((line) => (/[.!?]$/.test(line) ? line : `${line}.`))
    .join(" ");

  return (
    <section
      ref={attachPanel}
      aria-label="Uploads"
      data-slot="upload-queue"
      className="fixed inset-x-0 bottom-[var(--media-bottom-bar-height,0px)] z-40 flex max-h-[65dvh] flex-col rounded-t-xl border-t bg-popover pb-[var(--media-queue-dock-padding,var(--app-dock-clearance))] text-popover-foreground shadow-[0_-8px_24px_rgb(0_0_0/0.12)] md:inset-x-auto md:bottom-[calc(var(--media-bottom-bar-height,0px)+1rem)] md:right-4 md:max-h-[min(32rem,70vh)] md:w-96 md:rounded-xl md:border md:pb-0 md:shadow-xl"
    >
      <div className={`flex items-center gap-1 py-2 pl-4 pr-2 ${collapsed ? "" : "border-b"}`}>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{queue.queueHeading(items)}</h2>
        {anyFinished && (
          <Button size="sm" variant="ghost" onClick={q.clearFinished}>
            Clear finished
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          aria-expanded={!collapsed}
          aria-controls={listId}
          aria-label={collapsed ? "Show uploads" : "Hide uploads"}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {problems}
      </p>
      <ul id={listId} hidden={collapsed} className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain">
        {items.map((item) => (
          <li key={item.id} data-status={item.status} className="flex gap-3 px-4 py-3">
            <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
              {item.previewUrl ? (
                <Image
                  src={item.previewUrl}
                  alt=""
                  fill
                  unoptimized
                  draggable={false}
                  sizes="2.5rem"
                  className="object-cover"
                />
              ) : (
                <ImageIcon className="size-4 text-muted-foreground" aria-hidden />
              )}
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-start gap-1">
                <p className="min-w-0 flex-1 truncate text-sm font-medium" title={item.name}>
                  {item.name}
                </p>
                {queue.isFinished(item) && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="-my-1.5 -mr-2 size-7"
                    aria-label={`Dismiss ${item.name}`}
                    onClick={() => q.dismiss(item.id)}
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </div>
              <RowStatus item={item} queue={q} onUseExisting={onUseExisting} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
