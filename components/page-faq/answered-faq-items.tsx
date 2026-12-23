import { FaqAnswer } from "@/components/marketing/faq-answer";
import type { PageFaqAccordionItem } from "@/components/page-faq/page-faq-accordion";
import type { PageFaqSectionItem } from "@/components/page-faq/page-faq-section";
import type { Locale } from "@/lib/i18n/locales";

export function answeredFaqItems(items: readonly PageFaqSectionItem[], locale: Locale): PageFaqAccordionItem[] {
  return items.map((item) => ({
    id: item.id,
    slug: item.slug,
    question: item.question,
    answer: <FaqAnswer answer={item.answer} locale={locale} />,
  }));
}
