import { getAdminContext } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { MediaUploadProvider } from "@/components/ui/media-upload";

export default async function InventoryLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAdminContext();
  return <MediaUploadProvider canUpload={!!ctx && hasPermission(ctx, "media-edit")}>{children}</MediaUploadProvider>;
}
