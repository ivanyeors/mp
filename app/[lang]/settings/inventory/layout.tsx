import { getAdminContext } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { PageCanEditProvider } from "@/components/settings/page-can-edit";

export default async function InventoryLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAdminContext();
  return <PageCanEditProvider canEdit={!!ctx && hasPermission(ctx, "inventory-edit")}>{children}</PageCanEditProvider>;
}
