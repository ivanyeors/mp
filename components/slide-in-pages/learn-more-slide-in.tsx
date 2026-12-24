"use client";

import * as React from "react";

import type { ControlledSheetProps } from "@/components/slide-in-pages/controlled-sheet";
import {
  loadAmbassadorsSheet,
  loadBasicSheet,
  loadMbolsterSheet,
  loadPremiumSheet,
  loadSizeMattersSheet,
} from "@/components/slide-in-pages/sheet-parts";
import { SlideInPageLink } from "@/components/slide-in-pages/slide-in-page-link";
import { useWarmUp } from "@/hooks/use-warm-up";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { Messages } from "@/lib/i18n/messages/types";
import { openWhenLoaded } from "@/lib/open-when-loaded";
import type { PersistentLoad } from "@/lib/persistent-load";

type LearnMorePage = "size-matters" | "ambassadors" | "basic-mpillow" | "premium-mpillow" | "mbolster";

const LOAD = {
  "size-matters": loadSizeMattersSheet,
  ambassadors: loadAmbassadorsSheet,
  "basic-mpillow": loadBasicSheet,
  "premium-mpillow": loadPremiumSheet,
  mbolster: loadMbolsterSheet,
} satisfies Record<LearnMorePage, PersistentLoad<React.ComponentType<ControlledSheetProps>>>;

const LABEL: Record<LearnMorePage, (m: Messages) => string> = {
  "size-matters": (m) => m.slides.sizeMatters.trigger,
  ambassadors: (m) => m.slides.ambassadors.trigger,
  "basic-mpillow": (m) => m.slides.basicMpillow.trigger,
  "premium-mpillow": (m) => m.slides.premiumMpillow.trigger,
  mbolster: (m) => m.slides.mbolster.trigger,
};

export function LearnMoreSlideIn({ page, className }: { page: LearnMorePage; className?: string }) {
  const { m } = useI18n();
  const linkRef = React.useRef<HTMLAnchorElement>(null);
  const contentId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [opened, setOpened] = React.useState(false);
  const load = LOAD[page];
  const Popup = opened ? load.value : undefined;
  useWarmUp(load);

  const show = () =>
    openWhenLoaded([load], () => {
      setOpened(true);
      setOpen(true);
    });

  return (
    <>
      <SlideInPageLink
        ref={linkRef}
        page={page}
        label={LABEL[page](m)}
        variant="secondary"
        className={className}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        data-slot="sheet-trigger"
        data-state={open ? "open" : "closed"}
        onClick={show}
      />
      {Popup ? (
        <Popup
          open={open}
          onOpenChange={setOpen}
          contentProps={{
            id: contentId,
            onCloseAutoFocus: (event) => {
              event.preventDefault();
              linkRef.current?.focus();
            },
          }}
        />
      ) : null}
    </>
  );
}
