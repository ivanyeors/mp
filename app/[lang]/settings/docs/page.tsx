import { requireAdminPage } from "@/lib/auth/admin";
import { DocsOverview, type CommonTask } from "@/components/settings/docs/docs-overview";
import { ADMIN_GUIDES } from "@/lib/admin-docs/guides";
import { COMMON_TASKS, guideIndex } from "@/lib/admin-docs/registry";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";

export const runtime = "nodejs";

export default async function DocumentationPage({ params }: { params: Promise<{ lang: string }> }) {
    const { lang } = await params;
    const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
    const ctx = await requireAdminPage("docs", locale);

    const index = guideIndex(ctx.permissions);
    const common: CommonTask[] = COMMON_TASKS.flatMap(({ guide, task }) => {
        const g = index.find((entry) => entry.slug === guide);
        const t = g?.tasks.find((entry) => entry.id === task);
        return g && t ? [{ guide, task, title: t.title, guideTitle: g.title }] : [];
    });

    return <DocsOverview index={index} common={common} articles={[...ADMIN_GUIDES]} locale={locale} />;
}
