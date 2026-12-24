import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LearnPage } from "@/components/learn-pages/learn-page";
import { HomeFittingFaqBlock } from "@/components/slide-in-pages/home-fitting-faq";
import { HomeFittingTermsProvider } from "@/hooks/use-home-fitting-copy";
import { loadHomeVisitOffer } from "@/lib/appointments/home-visit-offer";
import { homeFittingFaqIn } from "@/lib/home-fitting/faq";
import { loadHomeFittingFaq, loadHomeFittingOffer } from "@/lib/home-fitting/load";
import { HOME_VISIT_BOOKING_HREF } from "@/lib/home-fitting/terms";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { learnPageMetadata } from "@/lib/seo/learn-pages";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ lang }, { enabled }] = await Promise.all([params, loadHomeVisitOffer()]);
  if (!enabled) notFound();
  return learnPageMetadata("home-fitting", lang);
}

export default async function HomeFittingPage({ params }: Props) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const { enabled, terms } = await loadHomeFittingOffer();
  if (!enabled) notFound();

  const faq = homeFittingFaqIn(locale, await loadHomeFittingFaq());
  const t = getMessages(locale).slides.homeFitting;
  return (
    <HomeFittingTermsProvider terms={terms}>
      <LearnPage
        page="home-fitting"
        locale={locale}
        actions={{ primary: { href: HOME_VISIT_BOOKING_HREF, label: t.bookHomeVisit }, bookLabel: t.bookStudioVisit }}
      >
        {faq ? <HomeFittingFaqBlock faq={faq} /> : null}
      </LearnPage>
    </HomeFittingTermsProvider>
  );
}
