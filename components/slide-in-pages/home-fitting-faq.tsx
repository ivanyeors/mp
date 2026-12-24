"use client";

import * as React from "react";
import Link from "next/link";

import { answeredFaqItems } from "@/components/page-faq/answered-faq-items";
import { PageFaqAccordion } from "@/components/page-faq/page-faq-accordion";
import { useHomeFittingCopyFill } from "@/hooks/use-home-fitting-copy";
import { useServiceCopy } from "@/hooks/use-service-copy";
import type { HomeFittingFaq } from "@/lib/home-fitting/faq";
import { withLocale } from "@/lib/i18n/routing";
import { useI18n } from "@/lib/i18n/use-i18n";
import { interpolateServiceCopyDeep } from "@/lib/pricing/service-copy";
import { LEARN_PAGE_LABELS } from "@/lib/seo/learn-pages";

export function HomeFittingFaqBlock({ faq }: { faq: HomeFittingFaq }) {
  const { locale } = useI18n();
  const fill = useHomeFittingCopyFill();
  const serviceCopy = useServiceCopy();
  const items = answeredFaqItems(interpolateServiceCopyDeep(fill(faq.items), serviceCopy), locale);

  return (
    <section className="border-t px-4 py-10 md:px-6 md:py-12">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">{faq.title}</h2>
        <Link
          href={withLocale("/faq", locale)}
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          {LEARN_PAGE_LABELS[locale].viewAllFaqs}
        </Link>
      </div>
      <PageFaqAccordion items={items} />
    </section>
  );
}
