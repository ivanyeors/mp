"use client";

import { useState } from "react";
import Image from "next/image";
import { Check, Image as ImageIcon, Loader2, RotateCcw, Search } from "lucide-react";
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
import { useOncePerKey } from "@/hooks/use-once-per-key";
import { matchesSearch, type LibraryAsset } from "@/lib/media-assets/library-view";
import { getApiErrorMessage } from "@/lib/utils";
import { AssetThumb } from "../library/asset-thumb";

type LandingSlot = { key: string; label: string; defaultUrl: string };

export const LANDING_SLOTS: LandingSlot[] = [
  { key: "landing_hero", label: "Hero", defaultUrl: "/m-pillow-417953-web.webp" },
  { key: "landing_size_matters", label: "Size matters", defaultUrl: "/images/landing/size-matters.jpg" },
  { key: "landing_marquee", label: "Marquee", defaultUrl: "/3way-side-sleep.jpg" },
  { key: "landing_ambassadors", label: "Ambassadors", defaultUrl: "/images/landing/ambassadors-hero.webp" },
  { key: "landing_cervical_neck", label: "Cervical neck", defaultUrl: "/mpillow-cervical-neck.webp" },
  { key: "landing_basic_pillow", label: "Basic pillow", defaultUrl: "/basic-mpillow.webp" },
  { key: "landing_premium_pillow", label: "Premium pillow", defaultUrl: "/DarkMpillowImage-WEB.jpg" },
  { key: "landing_home_fitting", label: "Home fitting", defaultUrl: "/DSC03705.webp" },
  { key: "landing_mbolster", label: "Mbolster", defaultUrl: "/808907f4-ac2b-499a-ace6-69933883b2f5.webp" },
  { key: "landing_founder", label: "Founder", defaultUrl: "/Darrenyeo-profileshoot_2.webp" },
];

function SlotPicker({
  slot,
  images,
  loading,
  selectedUrl,
  saving,
  query,
  onQueryChange,
  onPick,
  onClose,
}: {
  slot: LandingSlot | null;
  query: string;
  onQueryChange: (query: string) => void;
  images: LibraryAsset[];
  loading: boolean;
  selectedUrl: string | undefined;
  saving: boolean;
  onPick: (asset: LibraryAsset) => void;
  onClose: () => void;
}) {
  const shown = images.filter((a) => matchesSearch(a, query));

  return (
    <Dialog open={slot != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[80dvh] max-w-3xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>Choose image for &ldquo;{slot?.label}&rdquo;</DialogTitle>
          <DialogDescription>Pick an image from the media library.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search images"
            placeholder="Search by name, alt text or tag"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="-mx-6 flex-1 overflow-y-auto px-6 pb-4">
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
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {shown.map((asset) => {
                const selected = asset.hosted_url === selectedUrl;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    aria-label={asset.name}
                    aria-pressed={selected}
                    title={asset.name}
                    className={[
                      "relative aspect-square cursor-pointer overflow-hidden rounded-lg border-2 bg-muted transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      selected ? "border-primary ring-2 ring-primary/30" : "border-transparent hover:border-muted-foreground/30",
                    ].join(" ")}
                    onClick={() => onPick(asset)}
                    disabled={saving}
                  >
                    <AssetThumb asset={asset} sizes="10rem" />
                    {selected && (
                      <span className="absolute inset-0 flex items-center justify-center bg-primary/20">
                        <Check className="h-6 w-6 text-primary-foreground drop-shadow-md" aria-hidden />
                      </span>
                    )}
                    {saving && (
                      <span className="absolute inset-0 flex items-center justify-center bg-background/50">
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function LandingImagesTab({
  assets,
  loading,
  onReferencesMoved,
  canEdit,
}: {
  assets: LibraryAsset[];
  loading: boolean;
  onReferencesMoved: () => void;
  canEdit: boolean;
}) {
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [overridesLoading, setOverridesLoading] = useState(true);
  const [savingSlot, setSavingSlot] = useState<string | null>(null);
  const [pickerSlot, setPickerSlot] = useState<LandingSlot | null>(null);
  const [resetTarget, setResetTarget] = useState<LandingSlot | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");

  useOncePerKey("landing-overrides", () => {
    void (async () => {
      try {
        const keys = LANDING_SLOTS.map((s) => s.key).join(",");
        const res = await fetch(`/api/site-settings?keys=${keys}`);
        const data = await res.json();
        if (data.ok) {
          const map: Record<string, string> = {};
          for (const row of data.settings) map[row.key] = row.value;
          setOverrides(map);
        }
      } catch (error) {
        console.error("Couldn't load overrides.", error);
      } finally {
        setOverridesLoading(false);
      }
    })();
  });

  const images = assets.filter((a) => a.kind === "image" && a.hosted_url);

  const setSlotImage = async (slot: LandingSlot, asset: LibraryAsset) => {
    if (!asset.hosted_url) return;
    setSavingSlot(slot.key);
    try {
      const res = await fetch("/api/site-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: slot.key, value: asset.hosted_url, media_asset_id: asset.id }),
      });
      const data = await res.json();
      if (data.ok) {
        setOverrides((prev) => ({ ...prev, [slot.key]: asset.hosted_url! }));
        toast.success(`Updated "${slot.label}" image`);
        onReferencesMoved();
      } else {
        toast.error(getApiErrorMessage(data.error, "Couldn't update."));
      }
    } catch (error) {
      console.error("Set slot error", error);
      toast.error("Couldn't update.");
    } finally {
      setSavingSlot(null);
      setPickerSlot(null);
    }
  };

  const resetSlot = async (slot: LandingSlot) => {
    setSavingSlot(slot.key);
    try {
      const res = await fetch(`/api/site-settings?key=${slot.key}`, { method: "DELETE" });
      const data = await res.json();
      if (data.ok) {
        setOverrides((prev) => {
          const copy = { ...prev };
          delete copy[slot.key];
          return copy;
        });
        toast.success(`Reset "${slot.label}" to default`);
        onReferencesMoved();
      } else {
        toast.error(getApiErrorMessage(data.error, "Couldn't reset."));
      }
    } catch (error) {
      console.error("Reset slot error", error);
      toast.error("Couldn't reset.");
    } finally {
      setSavingSlot(null);
      setResetTarget(null);
    }
  };

  return (
    <section className="space-y-4" aria-label="Landing images">
      <p className="text-sm text-muted-foreground">
        {canEdit
          ? "The images on the front page. Choose a slot to pick its image from the library."
          : "The images on the front page."}
      </p>

      {overridesLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading landing images" />
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {LANDING_SLOTS.map((slot) => {
            const currentUrl = overrides[slot.key] ?? slot.defaultUrl;
            const isOverridden = slot.key in overrides;
            const isSaving = savingSlot === slot.key;

            return (
              <li key={slot.key} className="overflow-hidden rounded-lg border bg-card shadow-xs">
                {canEdit ? (
                <button
                  type="button"
                  aria-label={`Choose image for ${slot.label}`}
                  className="relative block aspect-[4/3] w-full cursor-pointer overflow-hidden bg-muted transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary active:opacity-70"
                  onClick={() => {
                    setPickerQuery("");
                    setPickerSlot(slot);
                  }}
                  disabled={isSaving}
                >
                  <Image src={currentUrl} alt="" fill unoptimized sizes="20rem" className="object-cover" />
                </button>
                ) : (
                  <div className="relative block aspect-[4/3] w-full overflow-hidden bg-muted">
                    <Image src={currentUrl} alt={slot.label} fill unoptimized sizes="20rem" className="object-cover" />
                  </div>
                )}
                <div className="flex min-h-10 items-center justify-between gap-1 p-2 max-md:min-h-15">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-xs font-medium">{slot.label}</span>
                    {isOverridden && (
                      <span className="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        Custom
                      </span>
                    )}
                  </div>
                  {canEdit && isOverridden && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6 shrink-0 max-md:size-11"
                      onClick={() => setResetTarget(slot)}
                      disabled={isSaving}
                      aria-label={`Reset ${slot.label} to the default image`}
                      title="Reset to default"
                    >
                      {isSaving ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <RotateCcw className="h-3 w-3" aria-hidden />}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <SlotPicker
        slot={pickerSlot}
        images={images}
        loading={loading}
        selectedUrl={pickerSlot ? overrides[pickerSlot.key] : undefined}
        saving={pickerSlot != null && savingSlot === pickerSlot.key}
        query={pickerQuery}
        onQueryChange={setPickerQuery}
        onPick={(asset) => pickerSlot && void setSlotImage(pickerSlot, asset)}
        onClose={() => setPickerSlot(null)}
      />

      <Dialog open={resetTarget != null} onOpenChange={(open) => !open && setResetTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset &ldquo;{resetTarget?.label}&rdquo;?</DialogTitle>
            <DialogDescription>The front page goes back to its default image for this slot.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button onClick={() => resetTarget && void resetSlot(resetTarget)} disabled={savingSlot != null}>
              {savingSlot != null && <Loader2 className="animate-spin" aria-hidden />}
              Reset to default
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
