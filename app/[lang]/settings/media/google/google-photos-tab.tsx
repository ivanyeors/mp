"use client";

import { useState } from "react";
import Image from "next/image";
import { ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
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
import { SiteLink } from "@/components/ui/site-link";
import { useOncePerKey } from "@/hooks/use-once-per-key";
import { formatAdminDate } from "@/lib/format/admin-date";
import { profilePhotoCategoryLabel } from "@/lib/google/business-photo-categories";
import type { ProfilePhoto, ProfilePhotoList } from "@/lib/media-assets/google-profile";
import type { LibraryAsset } from "@/lib/media-assets/library-view";
import { getApiErrorMessage } from "@/lib/utils";
import { AddPhotosDialog } from "./add-photos-dialog";

type View =
  | { status: "loading" }
  | { status: "failed"; reason: string }
  | { status: "not-connected" }
  | { status: "ready"; photos: ProfilePhoto[] };

async function readPhotos(): Promise<View> {
  try {
    const res = await fetch("/api/media/google-profile");
    const data = (await res.json().catch(() => null)) as (ProfilePhotoList & { ok?: boolean; error?: unknown }) | null;
    if (!res.ok || !data?.ok) {
      return { status: "failed", reason: getApiErrorMessage(data?.error, "Couldn't read the photos on Google.") };
    }
    return data.connected ? { status: "ready", photos: data.photos } : { status: "not-connected" };
  } catch {
    return { status: "failed", reason: "Couldn't reach the server." };
  }
}

function PhotoCard({
  photo,
  canEdit,
  onRemove,
}: {
  photo: ProfilePhoto;
  canEdit: boolean;
  onRemove: () => void;
}) {
  const kind = profilePhotoCategoryLabel(photo.category);
  const src = photo.thumbnailUrl ?? photo.url;
  return (
    <li className="overflow-hidden rounded-lg border bg-card shadow-xs">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        {src ? (
          <Image src={src} alt={`${kind} photo on Google`} fill unoptimized sizes="20rem" className="object-cover" />
        ) : null}
      </div>
      <div className="flex min-h-10 items-center justify-between gap-1 p-2 max-md:min-h-15">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium">
            {kind}
            {photo.isVideo ? " · Video" : ""}
          </p>
          {photo.createdAt ? (
            <p className="truncate text-[11px] text-muted-foreground">Added {formatAdminDate(photo.createdAt)}</p>
          ) : null}
        </div>
        {canEdit ? (
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6 shrink-0 max-md:size-11"
            onClick={onRemove}
            aria-label={`Remove this ${kind.toLowerCase()} photo from Google`}
            title="Remove from Google"
          >
            <Trash2 className="h-3 w-3" aria-hidden />
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function GooglePhotosTab({
  assets,
  loading,
  canEdit,
}: {
  assets: LibraryAsset[];
  loading: boolean;
  canEdit: boolean;
}) {
  const [view, setView] = useState<View>({ status: "loading" });
  const [adding, setAdding] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ProfilePhoto | null>(null);
  const [removing, setRemoving] = useState(false);

  const load = async () => {
    setView({ status: "loading" });
    setView(await readPhotos());
  };
  useOncePerKey("google-profile-photos", () => void load());

  const images = assets.filter((a) => a.kind === "image" && a.hosted_url);

  const added = (photos: ProfilePhoto[]) =>
    setView((prev) => {
      if (prev.status !== "ready") return prev;
      const byName = new Map([...photos, ...prev.photos].reverse().map((p) => [p.name, p]));
      return { status: "ready", photos: [...byName.values()].reverse() };
    });

  const remove = async (photo: ProfilePhoto) => {
    setRemoving(true);
    try {
      const res = await fetch(`/api/media/google-profile?name=${encodeURIComponent(photo.name)}`, { method: "DELETE" });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: unknown } | null;
      if (res.ok && data?.ok) {
        setView((prev) =>
          prev.status === "ready" ? { status: "ready", photos: prev.photos.filter((p) => p.name !== photo.name) } : prev,
        );
        toast.success("Removed from Google.");
      } else {
        toast.error(getApiErrorMessage(data?.error, "Couldn't remove the photo from Google."));
      }
    } catch {
      toast.error("Couldn't remove the photo from Google.");
    } finally {
      setRemoving(false);
      setRemoveTarget(null);
    }
  };

  return (
    <section className="space-y-4" aria-label="Google profile photos">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          The photos we have put on the Mpillow profile on Google Maps and Search. Google checks a new photo before
          showing it, usually within a day or two. Photos customers add are not listed here.
        </p>
        {view.status === "ready" ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw aria-hidden /> Refresh
            </Button>
            {canEdit ? (
              <Button size="sm" onClick={() => setAdding(true)}>
                <ImagePlus aria-hidden /> Add photos
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {view.status === "loading" ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading Google photos" />
        </div>
      ) : view.status === "not-connected" ? (
        <div className="rounded-lg border bg-card p-4 text-sm">
          <p className="font-medium">Google Business Profile isn&apos;t connected yet.</p>
          <p className="mt-1 text-muted-foreground">
            The same connection posts replies to Google reviews.{" "}
            <SiteLink href="/settings/users?tab=telegram" className="font-medium text-foreground underline underline-offset-2">
              Users &amp; permissions → Telegram → Google Maps reviews
            </SiteLink>{" "}
            checks it live and says which setting is missing.
          </p>
        </div>
      ) : view.status === "failed" ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">Couldn&apos;t read the photos on Google.</p>
          <p className="mt-1 text-muted-foreground">{view.reason}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
            <RefreshCw aria-hidden /> Try again
          </Button>
        </div>
      ) : view.photos.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          No photos from us on the profile yet.{canEdit ? " Add photos to send the first ones." : ""}
        </p>
      ) : (
        <ul aria-label="Photos on Google" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {view.photos.map((photo) => (
            <PhotoCard key={photo.name} photo={photo} canEdit={canEdit} onRemove={() => setRemoveTarget(photo)} />
          ))}
        </ul>
      )}

      {adding ? (
        <AddPhotosDialog images={images} loading={loading} onAdded={added} onClose={() => setAdding(false)} />
      ) : null}

      <Dialog open={removeTarget != null} onOpenChange={(open) => !open && !removing && setRemoveTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove this photo from Google?</DialogTitle>
            <DialogDescription>
              It comes off the profile on Google Maps and Search. The image stays in the media library.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveTarget(null)} disabled={removing}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => removeTarget && void remove(removeTarget)} disabled={removing}>
              {removing && <Loader2 className="animate-spin" aria-hidden />}
              Remove from Google
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
