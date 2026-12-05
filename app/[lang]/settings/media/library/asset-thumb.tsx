import Image from "next/image";
import { FileText, Film, Image as ImageIcon, Link2, type LucideIcon } from "lucide-react";
import type { MediaAssetKind } from "@/lib/media-assets/types";
import type { LibraryAsset } from "@/lib/media-assets/library-view";
import { cn } from "@/lib/utils";

export const KIND_ICON: Record<MediaAssetKind, LucideIcon> = {
  image: ImageIcon,
  video: Film,
  pdf: FileText,
  link: Link2,
};

export function AssetThumb({
  asset,
  sizes,
  iconClassName,
}: {
  asset: Pick<LibraryAsset, "kind" | "hosted_url">;
  sizes: string;
  iconClassName?: string;
}) {
  if (asset.hosted_url) {
    return <Image src={asset.hosted_url} alt="" fill unoptimized sizes={sizes} className="object-cover" />;
  }
  const Icon = KIND_ICON[asset.kind];
  return (
    <span className="flex size-full items-center justify-center">
      <Icon className={cn("text-muted-foreground/70", iconClassName)} aria-hidden />
    </span>
  );
}
