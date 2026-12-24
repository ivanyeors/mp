"use client";

import * as React from "react";

import { SlideInPageLink } from "@/components/slide-in-pages/slide-in-page-link";
import { useI18n } from "@/lib/i18n/use-i18n";
import { requestCervicalNeckSupportSheet } from "@/lib/slide-in-pages/cervical-sheet";

export function CervicalNeckSupportLearnMoreCta({ className }: { className?: string }) {
  const { m } = useI18n();

  return (
    <SlideInPageLink
      page="cervical-neck-support"
      label={m.common.learnMore}
      variant="outline"
      className={className}
      onClick={() => requestCervicalNeckSupportSheet()}
    />
  );
}
