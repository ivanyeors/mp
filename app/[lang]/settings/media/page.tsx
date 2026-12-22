import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { loadMediaGallerySeed } from "@/lib/media-assets/admin/gallery";
import MediaPage from "./media-page";
import { parseMediaTab } from "./tabs";

export const runtime = "nodejs";

export default async function MediaRoute({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ lang }, { tab }] = await Promise.all([params, searchParams]);
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;

  const ctx = await requireAdminPage("media", locale);

  const seed = await loadMediaGallerySeed().catch(() => null);

  return (
    <MediaPage
      initialData={seed}
      initialTab={parseMediaTab(tab)}
      canEdit={hasPermission(ctx, "media-edit")}
    />
  );
}
