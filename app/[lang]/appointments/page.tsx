import type { Metadata } from "next";

import { loadHomeVisitOffer } from "@/lib/appointments/home-visit-offer";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { PAGE_META } from "@/lib/seo/page-meta";
import { ChooseVisit } from "./choose-visit";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  const locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  return buildPageMetadata({ ...PAGE_META.appointments[locale], path: "/appointments", lang: locale });
}

export default async function AppointmentsPage({ params }: Props) {
  const { lang } = await params;
  const t = getMessages(isSupportedLocale(lang) ? lang : DEFAULT_LOCALE).slides.bookAppointment;
  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight md:text-3xl">{t.title}</h1>
      <ChooseVisit lang={lang} t={t} homeVisits={(await loadHomeVisitOffer()).enabled} />
    </main>
  );
}
