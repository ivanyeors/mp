import type { Metadata } from "next";
import { LearnPage } from "@/components/learn-pages/learn-page";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { learnPageMetadata } from "@/lib/seo/learn-pages";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return learnPageMetadata("premium-mpillow", lang);
}

export default async function MpillowPremiumPage({ params }: Props) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const m = getMessages(locale);
  return (
    <LearnPage
      page="premium-mpillow"
      locale={locale}
      actions={{
        primary: { href: "/mp-config", label: m.common.customise },
        bookLabel: m.slides.premiumMpillow.bottomBookBespoke,
      }}
    />
  );
}
