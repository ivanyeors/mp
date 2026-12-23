"use client";

import { PageFaqList } from "@/components/page-faq/page-faq-list";
import { FaqAnswer } from "@/components/marketing/faq-answer";
import type { Locale } from "@/lib/i18n/locales";

export type PageFaqAccordionItem = {
  id: string;
  slug: string;
  question: string;
  answer: string;
};

export function PageFaqAccordion({
  items,
  locale,
}: {
  items: PageFaqAccordionItem[];
  locale: Locale;
}) {
  return (
    <PageFaqList
      items={items.map((item) => ({ ...item, answer: <FaqAnswer answer={item.answer} locale={locale} /> }))}
    />
  );
}
