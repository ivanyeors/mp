"use client";

import * as React from "react";

import type { ControlledSheetProps } from "@/components/slide-in-pages/controlled-sheet";
import { SlideInPageLink } from "@/components/slide-in-pages/slide-in-page-link";
import { useNearScreen } from "@/hooks/use-near-screen";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { Messages } from "@/lib/i18n/messages/types";

type LearnMorePage = "size-matters" | "ambassadors" | "basic-mpillow" | "premium-mpillow" | "mbolster";

const LOAD = {
  "size-matters": () => import("./size-matters-slide-in").then((m) => m.SizeMattersSheet),
  ambassadors: () => import("./ambassadors-slide-in").then((m) => m.AmbassadorsSheet),
  "basic-mpillow": () => import("./basic-mpillow-learn-more-slide-in").then((m) => m.BasicMpillowLearnMoreSheet),
  "premium-mpillow": () => import("./premium-learn-more-dialog").then((m) => m.PremiumLearnMoreSheet),
  mbolster: () => import("./mbolster-learn-more-slide-in").then((m) => m.MbolsterLearnMoreSheet),
} satisfies Record<LearnMorePage, () => Promise<React.ComponentType<ControlledSheetProps>>>;

const LABEL: Record<LearnMorePage, (m: Messages) => string> = {
  "size-matters": (m) => m.slides.sizeMatters.trigger,
  ambassadors: (m) => m.slides.ambassadors.trigger,
  "basic-mpillow": (m) => m.slides.basicMpillow.trigger,
  "premium-mpillow": (m) => m.slides.premiumMpillow.trigger,
  mbolster: (m) => m.slides.mbolster.trigger,
};

function isOnScreen(el: HTMLElement | null): boolean {
  if (!el?.isConnected) return false;
  const { top, bottom } = el.getBoundingClientRect();
  return bottom >= 0 && top <= window.innerHeight;
}

export function LearnMoreSlideIn({ page, className }: { page: LearnMorePage; className?: string }) {
  const { m } = useI18n();
  const linkRef = React.useRef<HTMLAnchorElement>(null);
  const contentId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [Popup, setPopup] = React.useState<React.ComponentType<ControlledSheetProps> | null>(null);

  const preload = React.useCallback(() => {
    LOAD[page]().catch(() => undefined);
  }, [page]);
  useNearScreen(linkRef, preload, "25% 0px");

  const show = () => {
    const pending = new AbortController();
    document.addEventListener("click", () => pending.abort(), { capture: true, signal: pending.signal });
    LOAD[page]()
      .then((Sheet) => {
        if (pending.signal.aborted || !isOnScreen(linkRef.current)) return;
        setPopup(() => Sheet);
        setOpen(true);
      })
      .catch(() => undefined)
      .finally(() => pending.abort());
  };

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
        onFocus={preload}
        onPointerEnter={preload}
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
