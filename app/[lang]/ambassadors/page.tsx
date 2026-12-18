import type { Metadata } from "next";
import { LearnPage } from "@/components/learn-pages/learn-page";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { LEARN_PAGE_LABELS, learnPageMetadata } from "@/lib/seo/learn-pages";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return learnPageMetadata("ambassadors", lang);
}

export default async function AmbassadorsPage({ params }: Props) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const labels = LEARN_PAGE_LABELS[locale];
  return (
    <LearnPage
      page="ambassadors"
      locale={locale}
      actions={{ primary: { href: "/mp-config", label: labels.customiseMpillow } }}
    />
  );
}
