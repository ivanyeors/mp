import type { Metadata } from "next";
import { LearnPage } from "@/components/learn-pages/learn-page";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { LEARN_PAGE_LABELS, learnPageMetadata } from "@/lib/seo/learn-pages";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return learnPageMetadata("mbolster", lang);
}

export default async function MbolsterPage({ params }: Props) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const m = getMessages(locale);
  const labels = LEARN_PAGE_LABELS[locale];
  return (
    <LearnPage
      page="mbolster"
      locale={locale}
      actions={{
        primary: { href: "/mbolster-config", label: m.slides.mbolster.discoverButton },
        bookLabel: m.common.bookAppointment,
        secondary: { href: "/faq", label: labels.viewAllFaqs },
      }}
    />
  );
}
