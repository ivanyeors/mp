import { requireAdminPage } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { PageCanEditProvider } from "@/components/settings/page-can-edit";

export default async function ConfigureLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const ctx = await requireAdminPage("configure", isSupportedLocale(lang) ? lang : DEFAULT_LOCALE);
  return <PageCanEditProvider canEdit={hasPermission(ctx, "configure-edit")}>{children}</PageCanEditProvider>;
}
