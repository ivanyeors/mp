"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LibraryAsset } from "@/lib/media-assets/library-view";
import { getApiErrorMessage } from "@/lib/utils";
import type { UsageEntry } from "../use-media-library";
import { AssetThumb } from "./asset-thumb";
import { UsageIcon } from "./usage-labels";

type ReplaceSummary = {
  blogFeatured: number;
  blogInline: number;
  landingSlots: string[];
  landingSections: number;
  slideInSections?: number;
  productImages: number;
  productVariants: number;
  categories: number;
  partners: number;
  partnersPages: number;
};

function describeReplacement(s: ReplaceSummary): string {
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (s.blogFeatured > 0) parts.push(`${s.blogFeatured} blog featured`);
  if (s.blogInline > 0) parts.push(`${s.blogInline} blog inline`);
  if (s.landingSlots?.length > 0) parts.push(plural(s.landingSlots.length, "landing slot", "landing slots"));
  if (s.landingSections > 0) parts.push(`${s.landingSections} page builder`);
  if ((s.slideInSections ?? 0) > 0) parts.push(plural(s.slideInSections!, "sub page section", "sub page sections"));
  if (s.productImages > 0) parts.push(plural(s.productImages, "product image", "product images"));
  if (s.productVariants > 0) parts.push(plural(s.productVariants, "variant", "variants"));
  if (s.categories > 0) parts.push(plural(s.categories, "category", "categories"));
  if (s.partners > 0) parts.push(plural(s.partners, "partner", "partners"));
  if (s.partnersPages > 0) parts.push(`${s.partnersPages} partners page`);
  return parts.length > 0 ? `Replaced in ${parts.join(", ")}` : "No references found to replace";
}

export function ReplaceDialog({
  asset,
  usages,
  candidates,
  onClose,
  onReplaced,
}: {
  asset: LibraryAsset | null;
  usages: UsageEntry[];
  candidates: LibraryAsset[];
  onClose: () => void;
  onReplaced: () => void;
}) {
  const [replacing, setReplacing] = useState(false);

  const replaceWith = async (oldAsset: LibraryAsset, newAsset: LibraryAsset) => {
    if (!oldAsset.hosted_url || !newAsset.hosted_url) return;
    setReplacing(true);
    try {
      const res = await fetch("/api/media/replace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          oldUrl: oldAsset.hosted_url,
          newUrl: newAsset.hosted_url,
          oldAssetId: oldAsset.id,
          newAssetId: newAsset.id,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success(describeReplacement(data.summary as ReplaceSummary));
        onReplaced();
      } else {
        toast.error(getApiErrorMessage(data.error, "Couldn't replace."));
      }
    } catch (error) {
      console.error("Replace error", error);
      toast.error("Couldn't replace.");
    } finally {
      setReplacing(false);
    }
  };

  const choices = candidates.filter(
    (a) => a.kind === "image" && a.hosted_url && a.hosted_url !== asset?.hosted_url,
  );

  return (
    <Dialog open={!!asset} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[80dvh] max-w-3xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>Replace image everywhere</DialogTitle>
          <DialogDescription>
            Choose a new image to replace <strong>{asset?.name}</strong> in all {usages.length}{" "}
            {usages.length === 1 ? "place" : "places"} it&apos;s used.
          </DialogDescription>
        </DialogHeader>

        {usages.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {usages.map((usage, i) => (
              <span
                key={`${usage.ref_id}-${i}`}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
              >
                <UsageIcon type={usage.type} />
                {usage.label}
              </span>
            ))}
          </div>
        )}

        <div className="-mx-6 flex-1 overflow-y-auto px-6 pb-4">
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                aria-label={choice.name}
                title={choice.name}
                className="relative aspect-square cursor-pointer overflow-hidden rounded-lg border-2 border-transparent bg-muted transition-all hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                onClick={() => asset && void replaceWith(asset, choice)}
                disabled={replacing}
              >
                <AssetThumb asset={choice} sizes="10rem" />
                {replacing && (
                  <span className="absolute inset-0 flex items-center justify-center bg-background/50">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
