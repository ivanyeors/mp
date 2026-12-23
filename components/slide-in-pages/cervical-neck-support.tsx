"use client";

import * as React from "react";
import Link from "next/link";

import { SlideInPageSections, useSlideInHeader } from "@/components/slide-in-pages/slide-in-content";
import { SheetScrollProgress } from "@/components/slide-in-pages/sheet-scroll-progress";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, sheetStickyBottomClassName, sheetStickyTopClassName } from "@/components/ui/sheet";
import { OverlayDismissButton } from "@/components/ui/overlay-dismiss";
import { withLocale } from "@/lib/i18n/routing";
import { useI18n } from "@/lib/i18n/use-i18n";

const OPEN_CERVICAL_NECK_SUPPORT_EVENT = "mpillow:open-cervical-neck-support";

let sheetListeners = 0;
let pendingOpen = false;

export function openCervicalNeckSupportSheet() {
  if (typeof window === "undefined") return;
  if (sheetListeners === 0) {
    pendingOpen = true;
    return;
  }
  window.dispatchEvent(new Event(OPEN_CERVICAL_NECK_SUPPORT_EVENT));
}

function CervicalNeckSupportSheetInner() {
  const { m, locale } = useI18n();
  const header = useSlideInHeader("cervical-neck-support");
  const premiumHref = withLocale("/mpillow-premium", locale);

  const [viewportEl, setViewportEl] = React.useState<HTMLDivElement | null>(null);

  const setViewportNode = React.useCallback((node: HTMLDivElement | null) => {
    setViewportEl(node);
  }, []);

  return (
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
            <SheetScrollProgress viewport={viewportEl} className="h-1" />
          </div>
        </div>

        <div ref={setViewportNode} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div className="space-y-10 pb-20">
            <SlideInPageSections page="cervical-neck-support" />
          </div>
        </div>

        <div className={sheetStickyBottomClassName}>
          <div className="flex items-center gap-1.5 px-3 py-2.5 md:gap-3 md:px-6 md:py-4">
            <SheetClose asChild>
              <Button asChild className="h-auto min-w-0 flex-1 py-2.5 md:h-9 md:flex-none md:py-2">
                <Link href={premiumHref}>{m.slides.cervicalNeckSupport.bottomPremium}</Link>
              </Button>
            </SheetClose>
            <SheetClose asChild>
              <OverlayDismissButton label={m.common.close} variant="inline" className="md:hidden shrink-0" />
            </SheetClose>
            <p className="sr-only">{m.slides.cervicalNeckSupport.bottomViewSource}</p>
          </div>
        </div>
      </div>
    </SheetContent>
  );
}

export function CervicalNeckSupportSheet() {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_CERVICAL_NECK_SUPPORT_EVENT, onOpen);
    sheetListeners += 1;
    if (pendingOpen) {
      pendingOpen = false;
      onOpen();
    }
    return () => {
      sheetListeners -= 1;
      window.removeEventListener(OPEN_CERVICAL_NECK_SUPPORT_EVENT, onOpen);
    };
  }, []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <CervicalNeckSupportSheetInner />
    </Sheet>
  );
}
