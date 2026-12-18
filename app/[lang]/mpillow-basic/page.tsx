import type { Metadata } from "next";
import { LearnPage } from "@/components/learn-pages/learn-page";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { BASIC_MPILLOW_CONFIGURATOR_PATH } from "@/lib/routing/basic-configurator";
import { learnPageMetadata } from "@/lib/seo/learn-pages";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return learnPageMetadata("basic-mpillow", lang);
}

export default async function MpillowBasicPage({ params }: Props) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const m = getMessages(locale);
  return (
    <LearnPage
      page="basic-mpillow"
      locale={locale}
      actions={{
        primary: { href: BASIC_MPILLOW_CONFIGURATOR_PATH, label: m.slides.basicMpillow.bottomCustomise },
        bookLabel: m.slides.basicMpillow.bookAdjustment,
      }}
    />
  );
}
