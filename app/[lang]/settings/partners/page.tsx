import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { getPartnersPageRow, listAdminLocationRows } from "@/lib/partners";
import PartnersSettingsPage from "./partners-client";

export const runtime = "nodejs";

export default async function PartnersSettingsRoute({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const ctx = await requireAdminPage("partners", locale);

  const [row, partners] = await Promise.all([
    getPartnersPageRow(),
    listAdminLocationRows().catch(() => null),
  ]);

  return (
    <PartnersSettingsPage
      initialData={
        partners
          ? {
              page: { ok: true, row },
              partners: { ok: true, partners },
            }
          : undefined
      }
      canEdit={hasPermission(ctx, "partners-edit")}
      canUpload={hasPermission(ctx, "media-edit")}
    />
  );
}
