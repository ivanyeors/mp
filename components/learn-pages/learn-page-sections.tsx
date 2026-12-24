"use client";

import * as React from "react";

import { SlideInPageSections, useSlideInHeader } from "@/components/slide-in-pages/slide-in-sections";
import { Sheet } from "@/components/ui/sheet";
import { withLocale } from "@/lib/i18n/routing";
import { useI18n } from "@/lib/i18n/use-i18n";
import { SLIDE_IN_PAGES, type SlideInPageKey } from "@/lib/slide-in-pages/pages";
import { cn } from "@/lib/utils";

export function LearnPageLede({ page, className }: { page: SlideInPageKey; className?: string }) {
  const { description } = useSlideInHeader(page);
  return description ? <p className={className}>{description}</p> : null;
}

export function LearnPageSections({ page, className }: { page: SlideInPageKey; className?: string }) {
  const { locale } = useI18n();
  const to = React.useCallback((href: string) => withLocale(href, locale), [locale]);
  return (
    <div className={cn(SLIDE_IN_PAGES[page].bodyClassName, className)}>
      {/* ponytail: a closed Sheet root gives the sections' SheetClose CTAs the dialog context a popup gives them; the upgrade is a CTA that only closes when it sits in a sheet. */}
      <Sheet>
        <SlideInPageSections page={page} resolveHref={to} />
      </Sheet>
    </div>
  );
}
