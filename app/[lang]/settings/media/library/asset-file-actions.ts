import { toast } from "sonner";
import { zipEntryNames } from "@/lib/media-assets/export";
import type { LibraryAsset } from "@/lib/media-assets/library-view";

type FileAsset = Pick<LibraryAsset, "kind" | "name" | "hosted_url" | "drive_url" | "mime_type">;

export function hostedFile(asset: FileAsset): string | null {
  return asset.kind === "image" ? asset.hosted_url : null;
}

export function assetUrl(asset: FileAsset): string | null {
  return hostedFile(asset) ?? asset.drive_url;
}

export function downloadName(asset: FileAsset): string {
  return zipEntryNames([{ name: asset.name, mime_type: asset.mime_type ?? "image/webp" }])[0];
}

export function openInDrive(asset: FileAsset) {
  if (asset.drive_url) window.open(asset.drive_url, "_blank", "noopener,noreferrer");
}

export async function downloadAsset(asset: FileAsset): Promise<void> {
  const url = hostedFile(asset);
  if (!url) return;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`The file answered ${res.status}`);
    const objectUrl = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = downloadName(asset);
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  } catch (error) {
    console.error("Download error", error);
    toast.error("Couldn't download the file.");
  }
}

export function copyAssetUrl(asset: FileAsset) {
  const url = assetUrl(asset);
  if (!url) return;
  void navigator.clipboard.writeText(url).then(
    () => toast.success("URL copied"),
    () => toast.error("Couldn't copy the URL."),
  );
}
