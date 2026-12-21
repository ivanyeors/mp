"use client";

import { useId } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { CardState } from "@/hooks/use-star-catch";
import { cn } from "@/lib/utils";

import { COPY } from "./copy";

export const LINE_DELAY_MS = [150, 850, 1550] as const;
export const LINE_FADE_MS = 900;

const focusQuietly = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
const SKY =
  "radial-gradient(1.5px 1.5px at 12% 22%,rgba(255,255,255,.9),transparent 60%),radial-gradient(1.5px 1.5px at 78% 14%,rgba(255,255,255,.8),transparent 60%),radial-gradient(1.5px 1.5px at 88% 46%,rgba(232,246,255,.8),transparent 60%),radial-gradient(1px 1px at 36% 8%,rgba(255,255,255,.55),transparent 60%),radial-gradient(1.5px 1.5px at 62% 82%,rgba(255,255,255,.6),transparent 60%),radial-gradient(1px 1px at 6% 64%,rgba(255,255,255,.5),transparent 60%),radial-gradient(120% 80% at 50% 0%,rgba(94,110,220,.28),transparent 70%),linear-gradient(180deg,#1b1d45 0%,#0d1b33 100%)";
const TEXT_LINK =
  "inline-flex min-h-11 shrink-0 items-center rounded-md px-1 text-sm text-white/75 underline underline-offset-4 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-white/70";
const APPEAR = "animate-in fade-in-0 fill-mode-both";

export function InviteCard({
  card,
  best,
  board,
  reducedMotion,
  onStart,
  onBoard,
  onClose,
  onCloseFocus,
}: {
  card: CardState | null;
  best: number | null;
  board: boolean;
  reducedMotion: boolean;
  onStart(): void;
  onBoard(): void;
  onClose(): void;
  onCloseFocus(e: Event): void;
}) {
  const titleId = useId();
  const poemId = useId();
  const lines = card ? COPY.invite.poems[card.poem] : null;
  const ready = card?.ready === true;
  const canStart = card?.rect != null;
  const start = canStart ? (
    <Button
      size="lg"
      variant="onColor"
      className="min-h-11 flex-1 shadow-[0_0_24px_-6px_rgba(232,246,255,0.7)] focus-visible:ring-white/70"
      onClick={onStart}
      data-action="start"
    >
      {COPY.invite.start}
    </Button>
  ) : (
    <p className="flex min-h-11 flex-1 items-center rounded-lg bg-white/10 px-3 text-sm font-medium" data-upright>
      {COPY.invite.upright}
    </p>
  );
  return (
    <Popover
      open={card !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {card ? (
        <PopoverAnchor asChild>
          <div aria-hidden="true" className="pointer-events-none fixed size-px" style={{ left: card.anchor.x, top: card.anchor.y }} />
        </PopoverAnchor>
      ) : null}
      <PopoverContent
        side="top"
        sideOffset={12}
        avoidCollisions={false}
        aria-labelledby={titleId}
        aria-describedby={poemId}
        data-typography-scope="app"
        data-star-catch-card="invited"
        data-start={ready ? "shown" : "waiting"}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={onCloseFocus}
        style={{ backgroundImage: SKY }}
        className="relative w-72 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-2xl border-white/15 bg-[#13183d] px-5 pb-4 pt-4 text-[#e8f6ff] shadow-[0_18px_50px_-12px_rgba(6,10,36,0.8)] motion-reduce:animate-none max-h-[var(--radix-popover-content-available-height)]"
      >
        <h2 id={titleId} tabIndex={-1} ref={focusQuietly} className="pr-9 text-xs font-semibold uppercase tracking-[0.18em] text-white/60 outline-none">
          {COPY.invite.title}
        </h2>
        {best !== null ? (
          <p data-part="best" className="mt-1 text-xs tabular-nums text-white/55">
            {COPY.invite.best(best)}
          </p>
        ) : null}
        <p id={poemId} data-part="poem" data-reveal={reducedMotion ? "still" : "lines"} className="mt-3 flex flex-col gap-0.5 text-[15px] italic leading-relaxed">
          {lines?.map((line, i) => (
            <span
              key={line}
              data-line={i}
              className={cn("block", !reducedMotion && "animate-in fade-in-0 slide-in-from-bottom-1 fill-mode-both motion-reduce:animate-none")}
              style={reducedMotion ? undefined : { animationDelay: `${LINE_DELAY_MS[i]}ms`, animationDuration: `${LINE_FADE_MS}ms` }}
            >
              {line}
            </span>
          ))}
        </p>
        <p className="sr-only">{COPY.invite.sr}</p>
        <div aria-live="polite" data-part="actions" className="mt-4 flex min-h-11 items-center gap-3">
          {ready ? (
            <>
              <div className={cn("flex min-w-0 flex-1", !reducedMotion && cn(APPEAR, "duration-500 motion-reduce:animate-none"))}>{start}</div>
              {board ? (
                <button
                  type="button"
                  onClick={onBoard}
                  data-action="board"
                  className={cn(TEXT_LINK, !reducedMotion && cn(APPEAR, "duration-500 motion-reduce:animate-none"))}
                >
                  {COPY.invite.board}
                </button>
              ) : null}
            </>
          ) : (
            <span aria-hidden="true" data-part="waiting" className="mx-auto flex gap-2">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={cn("size-1 rounded-full bg-white/45", !reducedMotion && "animate-pulse motion-reduce:animate-none")}
                  style={reducedMotion ? undefined : { animationDelay: `${i * 300}ms` }}
                />
              ))}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={COPY.invite.close}
          data-action="close"
          className="absolute right-1 top-0.5 inline-flex size-11 items-center justify-center rounded-full text-white/70 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </PopoverContent>
    </Popover>
  );
}
