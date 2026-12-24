import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import type { FaqPageSet } from "@/lib/page-faq/types";

export type HomeFittingFaq = {
  title: string;
  items: Array<{ id: string; slug: string; question: string; answer: string }>;
};

export function homeFittingFaqIn(locale: Locale, set: FaqPageSet | null): HomeFittingFaq | null {
  if (!set || set.items.length === 0) return null;
  return {
    title: set.titles[locale] ?? set.titles[DEFAULT_LOCALE] ?? set.title,
    items: set.items.map(({ id, slug, content, question, answer }) => {
      const words = content[locale] ?? content[DEFAULT_LOCALE] ?? { question, answer };
      return { id, slug, question: words.question, answer: words.answer };
    }),
  };
}
