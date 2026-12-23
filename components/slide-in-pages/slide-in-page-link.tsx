"use client";

import * as React from "react";
import type { VariantProps } from "class-variance-authority";

import { Button, buttonVariants } from "@/components/ui/button";
import { withLocale } from "@/lib/i18n/routing";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { Messages } from "@/lib/i18n/messages/types";
import { SLIDE_IN_PAGES, type SlideInPageKey } from "@/lib/slide-in-pages/pages";

const SR_ONLY_OUTSIDE_BRAND_INK_TEXT_CLIP = "sr-only -left-[10000px]";

const DESTINATION: Record<SlideInPageKey, (m: Messages) => string> = {
  "size-matters": (m) => m.slides.sizeMatters.triggerSrSuffix,
  ambassadors: (m) => m.slides.ambassadors.triggerSrSuffix,
  "basic-mpillow": (m) => m.slides.basicMpillow.triggerSrSuffix,
  "premium-mpillow": (m) => m.slides.premiumMpillow.triggerSrSuffix,
  "cervical-neck-support": (m) => m.slides.cervicalNeckSupport.triggerSrSuffix,
  mbolster: (m) => m.slides.mbolster.triggerSrSuffix,
  "home-fitting": (m) => m.slides.homeFitting.triggerSrSuffix,
};

export function opensInPlace(event: React.MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

type SlideInPageLinkProps = Omit<React.ComponentPropsWithRef<"a">, "href" | "onClick"> &
  VariantProps<typeof buttonVariants> & {
    page: SlideInPageKey;
    label: React.ReactNode;
    onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  };

export function SlideInPageLink({ page, label, onClick, variant, size, className, ...rest }: SlideInPageLinkProps) {
  const { m, locale } = useI18n();

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!opensInPlace(event)) return;
    onClick?.(event);
    event.preventDefault();
  };

  return (
    <Button asChild variant={variant} size={size} className={className}>
      <a {...rest} type={undefined} href={withLocale(SLIDE_IN_PAGES[page].path, locale)} onClick={handleClick}>
        {label}
        <span className={SR_ONLY_OUTSIDE_BRAND_INK_TEXT_CLIP}>{DESTINATION[page](m)}</span>
      </a>
    </Button>
  );
}
