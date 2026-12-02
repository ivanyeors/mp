import { requireAdminPage } from "@/lib/auth/admin";
import { listCompanyAssets } from "@/lib/company-assets/store";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { AssetsBoard } from "./assets-board";

export const runtime = "nodejs";

export default async function AssetsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  await requireAdminPage("company-assets", locale);

  return (
    <div className="w-full space-y-8 pb-14 text-foreground">
      <header className="space-y-3">
        <p className="text-[11px] uppercase tracking-[0.32em] text-muted-foreground">{"// Company · Assets"}</p>
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">Assets</h1>
        <p className="max-w-2xl text-[13px] text-muted-foreground">
          The files and pages we open most. Paste a link from Google Drive or anywhere else. PDFs, images and videos open here; everything else opens in a new tab.
        </p>
      </header>
      <AssetsBoard assets={await listCompanyAssets()} />
    </div>
  );
}
