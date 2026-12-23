import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/admin";
import { PageGuideView } from "@/components/settings/docs/page-guide-view";
import { SettingsBreadcrumbDetail } from "@/components/settings/settings-breadcrumb-context";
import { articlesOf, canReadGuide, pageGuide, relatedOf } from "@/lib/admin-docs/registry";
import { permissionForHref } from "@/lib/auth/permissions";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";

export const runtime = "nodejs";

export default async function PageGuidePage({ params }: { params: Promise<{ lang: string; guide: string }> }) {
    const { lang, guide: slug } = await params;
    const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
    const ctx = await requireAdminPage("docs", locale);

    const guide = pageGuide(slug);
    if (!guide) notFound();
    if (!canReadGuide(guide, ctx.permissions)) await requireAdminPage(permissionForHref(guide.href) ?? "docs", locale);

    return (
        <>
            <SettingsBreadcrumbDetail label={guide.title} />
            <PageGuideView
                guide={guide}
                articles={articlesOf(guide)}
                related={relatedOf(guide, ctx.permissions)}
                to={(href) => withLocale(href, locale)}
            />
        </>
    );
}
