import { requireAdminPage } from "@/lib/auth/admin";
import { DocArticle } from "@/components/settings/doc-article";
import { STAR_CATCH_GUIDE, starCatchGuideSections } from "@/lib/admin-docs/star-catch";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";

export const runtime = "nodejs";

export default async function StarCatchGuidePage({ params }: { params: Promise<{ lang: string }> }) {
    const { lang } = await params;
    const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
    await requireAdminPage("docs", locale);

    return (
        <article className="w-full max-w-3xl space-y-6">
            <header className="space-y-2">
                <h1 className="text-2xl font-semibold tracking-tight">{STAR_CATCH_GUIDE.title}</h1>
                <p className="text-sm text-muted-foreground">{STAR_CATCH_GUIDE.summary}</p>
                <p className="text-xs text-muted-foreground">Updated {STAR_CATCH_GUIDE.updated}. The numbers are the game&apos;s own rules, read from its code.</p>
            </header>
            <DocArticle sections={starCatchGuideSections()} to={(href) => withLocale(href, locale)} />
        </article>
    );
}
