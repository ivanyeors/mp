"use client";

import { useState } from "react";
import { Check, Image as ImageIcon, Loader2, Search } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import {
  DEFAULT_PROFILE_PHOTO_CATEGORY,
  PROFILE_PHOTOS_PER_ADD_MAX,
  PROFILE_PHOTO_CATEGORIES,
  REPLACING_PHOTO_CATEGORIES,
  isProfilePhotoCategory,
  type ProfilePhotoCategory,
} from "@/lib/google/business-photo-categories";
import type { ProfilePhoto } from "@/lib/media-assets/google-profile";
import { matchesSearch, type LibraryAsset } from "@/lib/media-assets/library-view";
import { getApiErrorMessage } from "@/lib/utils";
import { AssetThumb } from "../library/asset-thumb";

type Refused = { id: string; name: string; reason: string };

async function sendToGoogle(asset: LibraryAsset, category: ProfilePhotoCategory): Promise<ProfilePhoto | string> {
  try {
    const res = await fetch("/api/media/google-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ asset_id: asset.id, category }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; photo?: ProfilePhoto; error?: unknown } | null;
    if (res.ok && data?.photo) return data.photo;
    return getApiErrorMessage(data?.error, "Google didn't take it.");
  } catch {
    return "Couldn't reach the server.";
  }
}

export function AddPhotosDialog({
  images,
  loading,
  onAdded,
  onClose,
}: {
  images: LibraryAsset[];
  loading: boolean;
  onAdded: (photos: ProfilePhoto[]) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ProfilePhotoCategory>(DEFAULT_PROFILE_PHOTO_CATEGORY);
  const [picked, setPicked] = useState<string[]>([]);
  const [sent, setSent] = useState<number | null>(null);
  const [refused, setRefused] = useState<Refused[]>([]);

  const sending = sent !== null;
  const one = REPLACING_PHOTO_CATEGORIES.includes(category);
  const shown = images.filter((a) => matchesSearch(a, query));
  const chosen = PROFILE_PHOTO_CATEGORIES.find((c) => c.value === category);

  const changeCategory = (value: string) => {
    if (!isProfilePhotoCategory(value)) return;
    setCategory(value);
    if (REPLACING_PHOTO_CATEGORIES.includes(value)) setPicked((ids) => ids.slice(0, 1));
  };

  const toggle = (id: string) => {
    setRefused([]);
    setPicked((ids) => {
      if (ids.includes(id)) return ids.filter((x) => x !== id);
      if (one) return [id];
      if (ids.length >= PROFILE_PHOTOS_PER_ADD_MAX) {
        toast.info(`Up to ${PROFILE_PHOTOS_PER_ADD_MAX} photos at a time.`);
        return ids;
      }
      return [...ids, id];
    });
  };

  const send = async () => {
    const queue = picked.map((id) => images.find((a) => a.id === id)).filter((a): a is LibraryAsset => a != null);
    if (!queue.length) return;
    setSent(0);
    setRefused([]);
    const added: ProfilePhoto[] = [];
    const failed: Refused[] = [];
    for (const asset of queue) {
      const result = await sendToGoogle(asset, category);
      if (typeof result === "string") failed.push({ id: asset.id, name: asset.name, reason: result });
      else added.push(result);
      setSent(added.length + failed.length);
    }
    setSent(null);
    if (added.length) {
      onAdded(added);
      toast.success(
        `Sent ${added.length} ${added.length === 1 ? "photo" : "photos"} to Google. Google checks each one before it shows on Maps, usually within a day or two.`,
      );
    }
    if (!failed.length) {
      onClose();
      return;
    }
    setPicked(failed.map((f) => f.id));
    setRefused(failed);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent className="flex max-h-[85dvh] max-w-3xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>Add photos to Google</DialogTitle>
          <DialogDescription>
            Pick images from the media library and say what they show. They go to the Mpillow profile on Google Maps
            and Search.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              aria-label="Search images"
              placeholder="Search by name, alt text or tag"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={category} onValueChange={changeCategory}>
            <SelectTrigger aria-label="What the photos show" className="h-9 w-auto min-w-0 shrink-0 gap-1 px-3">
              <span className="text-muted-foreground">Shows:</span> {chosen?.label}
            </SelectTrigger>
            <SelectContent align="end" sheetTitle="What the photos show" className="w-auto min-w-44 max-w-72">
              {PROFILE_PHOTO_CATEGORIES.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {chosen ? <p className="text-xs text-muted-foreground">{chosen.hint}</p> : null}

        <div className="-mx-6 flex-1 overflow-y-auto px-6 pb-2">
          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading images" />
            </div>
          ) : images.length === 0 ? (
            <div className="py-16 text-center">
              <ImageIcon className="mx-auto mb-3 h-10 w-10 text-muted-foreground opacity-50" aria-hidden />
              <p className="text-sm text-muted-foreground">No images in the library. Upload one first.</p>
            </div>
          ) : shown.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted-foreground">No images match &ldquo;{query.trim()}&rdquo;.</p>
          ) : (
            <ul aria-label="Library images" className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {shown.map((asset) => {
                const selected = picked.includes(asset.id);
                return (
                  <li key={asset.id}>
                    <button
                      type="button"
                      aria-label={asset.name}
                      aria-pressed={selected}
                      title={asset.name}
                      className={[
                        "relative block aspect-square w-full cursor-pointer overflow-hidden rounded-lg border-2 bg-muted transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        selected ? "border-primary ring-2 ring-primary/30" : "border-transparent hover:border-muted-foreground/30",
                      ].join(" ")}
                      onClick={() => toggle(asset.id)}
                      disabled={sending}
                    >
                      <AssetThumb asset={asset} sizes="10rem" />
                      {selected && (
                        <span className="absolute inset-0 flex items-center justify-center bg-primary/20">
                          <Check className="h-6 w-6 text-primary-foreground drop-shadow-md" aria-hidden />
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {refused.length ? (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <p className="font-medium text-destructive">
              {refused.length === 1 ? "One photo didn't go through." : `${refused.length} photos didn't go through.`}
            </p>
            <ul className="mt-1 space-y-0.5 text-muted-foreground">
              {refused.map((f) => (
                <li key={f.id}>
                  <span className="font-medium text-foreground">{f.name}</span>: {f.reason}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={sending}>
            {refused.length ? "Close" : "Cancel"}
          </Button>
          <Button onClick={() => void send()} disabled={sending || picked.length === 0}>
            {sending && <Loader2 className="animate-spin" aria-hidden />}
            {sending
              ? `Sending ${Math.min(sent + 1, picked.length)} of ${picked.length}…`
              : refused.length
                ? "Try again"
                : picked.length > 1
                  ? `Send ${picked.length} photos to Google`
                  : "Send to Google"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
