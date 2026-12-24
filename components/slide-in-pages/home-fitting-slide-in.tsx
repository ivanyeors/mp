"use client";

import * as React from "react";
import Link from "next/link";

import { HomeFittingFaqBlock } from "@/components/slide-in-pages/home-fitting-faq";
import { SheetScrollProgress } from "@/components/slide-in-pages/sheet-scroll-progress";
import { SlideInPageSections, useSlideInHeader } from "@/components/slide-in-pages/slide-in-content";
import { SlideInPageLink } from "@/components/slide-in-pages/slide-in-page-link";
import { Button } from "@/components/ui/button";
import { OverlayDismissButton } from "@/components/ui/overlay-dismiss";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger, sheetStickyBottomClassName, sheetStickyTopClassName } from "@/components/ui/sheet";
import { openBookAppointment } from "@/lib/book-appointment";
import type { HomeFittingFaq } from "@/lib/home-fitting/faq";
import { HOME_VISIT_BOOKING_HREF } from "@/lib/home-fitting/terms";
import { withLocale } from "@/lib/i18n/routing";
import { useI18n } from "@/lib/i18n/use-i18n";
import { cn } from "@/lib/utils";

const STICKY_ACTION =
  "h-auto min-h-11 min-w-0 flex-1 whitespace-normal px-2.5 py-2.5 text-center text-sm leading-tight md:h-9 md:min-h-0 md:flex-none md:px-4 md:py-2 md:text-base";

export function HomeFittingSlideIn({ className, faq }: { className?: string; faq: HomeFittingFaq | null }) {
  const { m, locale } = useI18n();
  const t = m.slides.homeFitting;
  const header = useSlideInHeader("home-fitting");
  const to = React.useCallback((href: string) => withLocale(href, locale), [locale]);
  const [viewport, setViewport] = React.useState<HTMLDivElement | null>(null);

  return (
    <Sheet>
      <SheetTrigger asChild>
        <SlideInPageLink page="home-fitting" label={t.trigger} variant="secondary" className={cn("h-auto px-4 py-3", className)} />
      </SheetTrigger>
      <SheetContent
        side="right"
        mobilePreset="full"
        insetTopPadding={false}
        animation="fade-up"
        hideClose
        className="w-full max-w-none sm:max-w-none p-0 md:p-6 bg-transparent border-0 shadow-none overflow-hidden"
      >
        <div className="flex h-[100dvh] flex-col overflow-hidden rounded-none border-0 bg-background md:rounded-2xl md:border md:shadow-sm">
          <div className={sheetStickyTopClassName}>
            <SheetHeader className="relative px-3 py-3 md:px-8 md:py-6 md:pr-12">
              <SheetTitle>{header.title}</SheetTitle>
              <SheetDescription>{header.description}</SheetDescription>
              <SheetClose asChild>
                <OverlayDismissButton label={m.common.close} className="hidden md:inline-flex" />
              </SheetClose>
            </SheetHeader>
            <div className="px-3 pb-2 md:px-8 md:pb-5">
              <SheetScrollProgress viewport={viewport} className="h-1" />
            </div>
          </div>

          <div ref={setViewport} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
            <div className="mx-auto w-full max-w-6xl pb-20">
              <SlideInPageSections page="home-fitting" resolveHref={to} />
              {faq ? <HomeFittingFaqBlock faq={faq} /> : null}
            </div>
          </div>

          <div className={sheetStickyBottomClassName}>
            <div className="flex items-center gap-1.5 px-3 py-2.5 md:gap-3 md:px-6 md:py-4">
              <Button asChild className={STICKY_ACTION}>
                <Link href={to(HOME_VISIT_BOOKING_HREF)}>{t.bookHomeVisit}</Link>
              </Button>
              <Button type="button" variant="outline" className={STICKY_ACTION} onClick={openBookAppointment}>
                {t.bookStudioVisit}
              </Button>
              <SheetClose asChild>
                <OverlayDismissButton label={m.common.close} variant="inline" className="md:hidden shrink-0" />
              </SheetClose>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
