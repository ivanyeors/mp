import { getAdminContext } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { PageCanEditProvider } from "@/components/settings/page-can-edit";
import { MediaUploadProvider } from "@/components/ui/media-upload";

export default async function InventoryLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAdminContext();
  return (
    <PageCanEditProvider canEdit={!!ctx && hasPermission(ctx, "inventory-edit")}>
      <MediaUploadProvider canUpload={!!ctx && hasPermission(ctx, "media-edit")}>{children}</MediaUploadProvider>
    </PageCanEditProvider>
  );
}
