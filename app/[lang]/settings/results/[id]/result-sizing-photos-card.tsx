"use client";

import { useState } from "react";
import Image from "next/image";
import { AlertTriangle, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { formatAdminDateTime } from "@/lib/format/admin-date";
import { cn } from "@/lib/utils";
import type { ResultSizingPhoto, SizingPhotoSlot } from "@/lib/results/admin/sizing-photos";
import { daysTakenBeforeUpload } from "@/lib/results/sizing-photo-times";

const VIEWS: readonly SizingPhotoSlot[] = ["front", "side"];
const VIEW_LABEL: Record<SizingPhotoSlot, string> = { front: "Front view", side: "Side view" };

function photoUrl(resultId: string, photo: ResultSizingPhoto): string {
  return `/api/results/${encodeURIComponent(resultId)}/sizing-photos/${photo.view}?v=${encodeURIComponent(photo.version)}`;
}

function takenBeforeUploadText(days: number): string {
  return days === 1 ? "Taken 1 day before it was uploaded" : `Taken ${days} days before it was uploaded`;
}

function PhotoTile({ resultId, view, photo }: { resultId: string; view: SizingPhotoSlot; photo: ResultSizingPhoto | undefined }) {
  const [revealed, setRevealed] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = VIEW_LABEL[view];

  if (!photo) {
    return (
      <div className="space-y-2">
        <div className="text-sm font-medium">{label}</div>
        <div className="flex aspect-[3/4] items-center justify-center rounded-md border border-dashed bg-muted/30 p-3 text-center text-xs text-muted-foreground">
          No photo
        </div>
      </div>
    );
  }

  const hidden = !photo.checked && !revealed;
  const url = photoUrl(resultId, photo);
  const staleDays = daysTakenBeforeUpload(photo.takenAt, photo.uploadedAt);

  return (
    <div className="min-w-0 space-y-2">
      <div className="text-sm font-medium">
        {label}
        {photo.seenFromBehind ? <span className="font-normal text-muted-foreground"> · from behind</span> : null}
      </div>

      <div className="relative aspect-[3/4] overflow-hidden rounded-md border bg-muted/30">
        {failed ? (
          <div className="flex h-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
            The photo couldn&apos;t be loaded. Reload the page to try again.
          </div>
        ) : hidden ? (
          <>
            <Image src={url} alt="" aria-hidden fill unoptimized sizes="50vw" className="scale-110 object-contain blur-2xl" onError={() => setFailed(true)} />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/60 p-3 text-center">
              <EyeOff className="size-5 text-muted-foreground" aria-hidden />
              <p className="text-xs text-muted-foreground">Not checked by the photo check, so it&apos;s hidden.</p>
              <Button type="button" size="sm" variant="secondary" onClick={() => setRevealed(true)}>
                Show photo
              </Button>
            </div>
          </>
        ) : (
          <a href={url} target="_blank" rel="noopener noreferrer" className="relative block h-full" aria-label={`Open the ${label.toLowerCase()} photo full size`}>
            <Image
              src={url}
              alt={`${label} photo the customer took`}
              fill
              unoptimized
              sizes="(min-width: 768px) 25vw, 50vw"
              className="object-contain"
              onError={() => setFailed(true)}
            />
          </a>
        )}
      </div>

      <dl className="space-y-1 text-xs">
        <div>
          <dt className="text-muted-foreground">Taken</dt>
          <dd className={cn("tabular-nums", !photo.takenAt && "text-muted-foreground")}>
            {photo.takenAt ? formatAdminDateTime(photo.takenAt) : "not recorded in the photo"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Uploaded</dt>
          <dd className={cn("tabular-nums", !photo.uploadedAt && "text-muted-foreground")}>
            {photo.uploadedAt ? formatAdminDateTime(photo.uploadedAt) : "not recorded"}
          </dd>
        </div>
      </dl>

      {staleDays !== null ? (
        <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
          {takenBeforeUploadText(staleDays)}
        </p>
      ) : null}
    </div>
  );
}

export function ResultSizingPhotosCard({
  resultId,
  photos,
  thumbnails = false,
  title = "Customer photos",
}: {
  resultId: string;
  photos: ResultSizingPhoto[] | null;
  thumbnails?: boolean;
  title?: string;
}) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center gap-1.5">
        <h2>{title}</h2>
        <InfoTip label="About the customer photos">
          <p>The front and side photos the customer added while measuring. Photos are optional.</p>
          <p>
            <strong>Taken</strong> is when the camera took the photo, read from the photo itself on the customer&apos;s
            device. It isn&apos;t there for screenshots, edited copies, some cameras, or older photos.
            <strong> Uploaded</strong> is when it reached us. A photo taken well before its upload came from the
            gallery, not this fitting.
          </p>
          <p>Times are Singapore time. Tap a photo to open it full size.</p>
        </InfoTip>
      </div>

      {photos === null ? (
        <p role="alert" className="text-sm text-destructive">
          The photos couldn&apos;t be loaded. Reload the page to try again.
        </p>
      ) : photos.length === 0 ? (
        <p className="text-sm text-muted-foreground">The customer didn&apos;t add photos.</p>
      ) : (
        <div className={cn("grid grid-cols-2 gap-3", thumbnails ? "max-w-xs" : "md:max-w-xl")}>
          {VIEWS.map((view) => (
            <PhotoTile key={view} resultId={resultId} view={view} photo={photos.find((p) => p.view === view)} />
          ))}
        </div>
      )}
    </Card>
  );
}
