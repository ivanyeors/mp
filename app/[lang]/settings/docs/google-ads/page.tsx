import { requireAdminPage } from "@/lib/auth/admin";
import { DocArticle } from "@/components/settings/doc-article";
import { GOOGLE_ADS_GUIDE, googleAdsGuideSections } from "@/lib/admin-docs/google-ads";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";

export const runtime = "nodejs";

export default async function GoogleAdsGuidePage({ params }: { params: Promise<{ lang: string }> }) {
    const { lang } = await params;
    const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
    await requireAdminPage("docs", locale);

    return (
        <article className="w-full max-w-3xl space-y-6">
            <header className="space-y-2">
                <h1 className="text-2xl font-semibold tracking-tight">{GOOGLE_ADS_GUIDE.title}</h1>
                <p className="text-sm text-muted-foreground">{GOOGLE_ADS_GUIDE.summary}</p>
                <p className="text-xs text-muted-foreground">Updated {GOOGLE_ADS_GUIDE.updated}.</p>
            </header>
            <DocArticle sections={googleAdsGuideSections()} to={(href) => withLocale(href, locale)} />
        </article>
    );
}
