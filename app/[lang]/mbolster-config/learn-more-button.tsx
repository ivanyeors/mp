"use client";

import { useState } from "react";
import { toast } from "sonner";

import { SlideInPageLink } from "@/components/slide-in-pages/slide-in-page-link";
import type { MbolsterLearnMoreFaq } from "@/components/slide-in-pages/mbolster-learn-more-slide-in";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { lateParts } from "@/lib/late-parts";

const learnMore = lateParts(
  () => import("@/components/slide-in-pages/mbolster-learn-more-slide-in"),
  { pressFailed: () => void toast.error("Couldn't open this page. Check your connection, then try again.") },
);
const warmOnceShown = (link: HTMLAnchorElement | null) => {
  if (link) learnMore.warm();
};
const MbolsterLearnMoreSheetInner = learnMore.part("MbolsterLearnMoreSheetInner");

export function LearnMoreButton({ label, className, faq }: { label: string; className: string; faq: MbolsterLearnMoreFaq | null }) {
  const [open, setOpen] = useState(false);
  const loaded = learnMore.useLoaded();

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? learnMore.whenLoaded(() => setOpen(true)) : setOpen(false))}>
      <SheetTrigger asChild>
        <SlideInPageLink ref={warmOnceShown} page="mbolster" label={label} variant="secondary" className={className} />
      </SheetTrigger>
      {loaded ? <MbolsterLearnMoreSheetInner faq={faq} /> : null}
    </Sheet>
  );
}
