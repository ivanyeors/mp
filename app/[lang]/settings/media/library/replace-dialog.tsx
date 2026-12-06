"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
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
import { matchesSearch, type LibraryAsset } from "@/lib/media-assets/library-view";
import type { ReplaceSummary } from "@/lib/media/replace";
import { cn, getApiErrorMessage } from "@/lib/utils";
import type { UsageEntry } from "../use-media-library";
import { canReplace } from "./asset-actions-menu";
import { AssetThumb } from "./asset-thumb";
import { KIND_NOUN, places } from "./delete-in-use-dialog";
import { UsageIcon } from "./usage-labels";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function describeReplacement(s: Partial<ReplaceSummary>): string {
  const parts: string[] = [];
  const add = (n: number | undefined, one: string, many: string) => {
    if (n && n > 0) parts.push(plural(n, one, many));
  };
  add(s.blogFeatured, "blog featured image", "blog featured images");
  add(s.blogInline, "blog post body", "blog post bodies");
  add(s.landingSlots?.length, "landing slot", "landing slots");
  add(s.landingSections, "page builder section", "page builder sections");
  add(s.slideInSections, "sub page section", "sub page sections");
  add(s.productImages, "product image", "product images");
  add(s.productVariants, "variant", "variants");
  add(s.categories, "category", "categories");
  add(s.partners, "partner", "partners");
  add(s.partnersPages, "partners page", "partners pages");
  add(s.items, "item image", "item images");
  add(s.itemOverlays, "item overlay", "item overlays");
  return parts.length > 0 ? `Replaced in ${parts.join(", ")}` : "No references found to replace";
}

export const replaceLeavesAlone = (usage: Pick<UsageEntry, "type">) =>
  usage.type === "email_campaign" || usage.type === "slide_media";

export function replaceCandidates(asset: LibraryAsset, assets: LibraryAsset[]): LibraryAsset[] {
  return assets.filter((a) => a.id !== asset.id && a.kind === asset.kind && canReplace(a));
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
  return (
    <Dialog open={!!asset} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] max-w-3xl flex-col overflow-hidden">
        {asset && (
          <ReplaceBody
            key={asset.id}
            asset={asset}
            usages={usages}
            candidates={replaceCandidates(asset, candidates)}
            onClose={onClose}
            onReplaced={onReplaced}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReplaceBody({
  asset,
  usages,
  candidates,
  onClose,
  onReplaced,
}: {
  asset: LibraryAsset;
  usages: UsageEntry[];
  candidates: LibraryAsset[];
  onClose: () => void;
  onReplaced: () => void;
}) {
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<LibraryAsset | null>(null);
  const [replacing, setReplacing] = useState(false);
  const noun = KIND_NOUN[asset.kind];
  const shown = candidates.filter((c) => matchesSearch(c, search));
  const kept = usages.filter(replaceLeavesAlone);
  const moving = usages.length - kept.length;

  const replace = async (next: LibraryAsset) => {
    const byUrl = Boolean(asset.hosted_url && next.hosted_url);
    setReplacing(true);
    try {
      const res = await fetch("/api/media/replace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          oldUrl: byUrl ? asset.hosted_url : "",
          newUrl: byUrl ? next.hosted_url : "",
          oldAssetId: asset.id,
          newAssetId: next.id,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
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

  return (
    <>
      <DialogHeader>
        <DialogTitle>Replace {noun} everywhere</DialogTitle>
        <DialogDescription>
          Choose the {noun} to show in place of <strong>{asset.name}</strong> in the {places(usages.length)} it&apos;s
          used.
        </DialogDescription>
      </DialogHeader>

      {usages.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Used in">
          {usages.map((usage, i) => (
            <li
              key={`${usage.ref_id}-${i}`}
              className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
            >
              <UsageIcon type={usage.type} />
              {usage.label}
            </li>
          ))}
        </ul>
      )}
      {kept.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Replace doesn&apos;t change email campaigns or product slides, so {kept.map((u) => u.label).join(", ")}{" "}
          {kept.length === 1 ? "keeps" : "keep"} this {noun}.
        </p>
      )}

      <div className="relative">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="Search files"
          placeholder="Search name, alt text or tag"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-8"
        />
      </div>

      <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 pb-2">
        {shown.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {candidates.length === 0 ? `No other ${noun} to use instead.` : "No files match."}
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {shown.map((choice) => (
              <button
                key={choice.id}
                type="button"
                aria-label={choice.name}
                aria-pressed={chosen?.id === choice.id}
                title={choice.name}
                className="group flex flex-col gap-1 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                onClick={() => setChosen(choice)}
                disabled={replacing}
              >
                <span
                  className={cn(
                    "relative block aspect-square w-full overflow-hidden rounded-lg border-2 bg-muted transition-colors",
                    chosen?.id === choice.id ? "border-primary" : "border-transparent group-hover:border-primary/50",
                  )}
                >
                  <AssetThumb asset={choice} sizes="10rem" iconClassName="size-8" />
                </span>
                <span className="truncate text-xs">{choice.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <DialogFooter className="items-center gap-2 border-t pt-4 sm:justify-between">
        <p className="text-sm" role="status">
          {moving === 0 ? (
            <span className="text-muted-foreground">Nothing here can be replaced.</span>
          ) : chosen ? (
            <>
              Replace in {places(moving)} with &ldquo;{chosen.name}&rdquo;?
            </>
          ) : (
            <span className="text-muted-foreground">Choose a file to use instead.</span>
          )}
        </p>
        <div className="flex gap-2 max-sm:w-full max-sm:flex-col-reverse">
          <Button variant="outline" onClick={onClose} disabled={replacing}>
            Cancel
          </Button>
          <Button onClick={() => chosen && void replace(chosen)} disabled={!chosen || replacing || moving === 0}>
            {replacing && <Loader2 className="animate-spin" aria-hidden />}
            Replace
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
