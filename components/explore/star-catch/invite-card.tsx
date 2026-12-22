"use client";

import { Fragment, useId, useState, type Ref } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import type { CardState } from "@/hooks/use-star-catch";
import { cn } from "@/lib/utils";

import { COPY } from "./copy";
import { LETTER_FADE_MS, writePoem, type Ink } from "./sky-poem";

const focusQuietly = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
const APPEAR = "animate-in fade-in-0 fill-mode-both duration-500 motion-reduce:animate-none";
const GLOW: Record<Ink, string> = {
  light: "text-[#f4f8ff] [text-shadow:0_0_10px_rgba(168,196,255,0.85),0_1px_14px_rgba(6,10,36,0.6)]",
  dark: "text-[#0d1b33] [text-shadow:0_0_12px_rgba(255,255,255,0.95),0_0_22px_rgba(255,255,255,0.75)]",
};
const BIG = "[@media(min-width:640px)_and_(min-height:560px)]:text-[26px]";
const KEYBOARD_ONLY =
  "sr-only rounded-md text-sm underline underline-offset-4 outline-none focus-visible:not-sr-only focus-visible:px-2 focus-visible:mt-1 focus-visible:inline-flex focus-visible:min-h-11 focus-visible:items-center focus-visible:ring-2";

export function InviteCard({
  card,
  best,
  board,
  reducedMotion,
  ink = "light",
  fadeOut = true,
  poemRef,
  onStart,
  onBoard,
  onClose,
  onCloseFocus,
}: {
  card: CardState | null;
  best: number | null;
  board: boolean;
  reducedMotion: boolean;
  ink?: Ink;
  fadeOut?: boolean;
  poemRef?: Ref<HTMLParagraphElement>;
  onStart(): void;
  onBoard(): void;
  onClose(): void;
  onCloseFocus(e: Event): void;
}) {
  const readId = useId();
  const hintId = useId();
  const [last, setLast] = useState<CardState | null>(card);
  if (card && card !== last) setLast(card);
  const shown = card ?? last;
  const lines = shown ? COPY.invite.poems[shown.poem] : null;
  const written = lines ? writePoem(lines) : null;
  const ready = shown?.ready === true;
  const sky = shown?.sky === true && !reducedMotion;
  const still = reducedMotion || shown?.lost === true;
  const canStart = shown?.rect != null;
  const link =
    ink === "dark"
      ? "text-[#0d1b33] focus-visible:ring-[#0d1b33]/60 [text-shadow:0_0_12px_rgba(255,255,255,0.95)]"
      : "text-white/85 hover:text-white focus-visible:ring-white/70 [text-shadow:0_1px_10px_rgba(6,10,36,0.7)]";
  const start = canStart ? (
    <Button
      size="lg"
      variant="onColor"
      className="min-h-11 min-w-40 shadow-[0_0_28px_-4px_rgba(232,246,255,0.75)] focus-visible:ring-white/70"
      onClick={onStart}
      data-action="start"
    >
      {COPY.invite.start}
    </Button>
  ) : (
    <p className={cn("flex min-h-11 items-center px-3 text-sm font-medium", GLOW[ink])} data-upright>
      {COPY.invite.upright}
    </p>
  );
  return (
    <DialogPrimitive.Root
      open={card !== null}
      modal={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          ref={focusQuietly}
          tabIndex={-1}
          aria-label={COPY.invite.title}
          aria-describedby={`${readId} ${hintId}`}
          data-typography-scope="app"
          data-star-catch-card="invited"
          data-start={ready ? "shown" : "waiting"}
          data-draw={sky ? "sky" : "page"}
          data-leave={fadeOut ? "fade" : "cut"}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={onCloseFocus}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center outline-none data-[state=closed]:pointer-events-none",
            fadeOut ? "duration-500 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 motion-reduce:animate-none" : "data-[state=closed]:animate-none",
          )}
        >
          <p
            ref={sky ? poemRef : undefined}
            aria-hidden="true"
            data-part="poem"
            data-reveal={still ? "still" : "letters"}
            data-ink={ink}
            className={cn("px-2 text-[17px] italic leading-[1.5] tracking-[0.01em]", BIG, sky ? "invisible" : GLOW[ink])}
          >
            {written?.lines.map((words, i) => (
              <span key={i} data-line={i} className="block">
                {words.map((letters, w) => (
                  <Fragment key={w}>
                    {w > 0 ? " " : null}
                    <span data-word className="inline-block whitespace-nowrap">
                      {letters.map((l, k) => (
                        <span
                          key={k}
                          data-letter
                          data-at={l.at}
                          className={cn(!still && !sky && "animate-in fade-in-0 fill-mode-both motion-reduce:animate-none")}
                          style={still || sky ? undefined : { animationDelay: `${l.at}ms`, animationDuration: `${LETTER_FADE_MS}ms` }}
                        >
                          {l.ch}
                        </span>
                      ))}
                    </span>
                  </Fragment>
                ))}
              </span>
            ))}
          </p>
          <p id={readId} data-part="poem-read" className="sr-only whitespace-pre-line">
            {lines?.join("\n")}
          </p>
          <p id={hintId} data-part="poem-hint" className="sr-only">
            {COPY.invite.sr}
          </p>
          <div className="mt-2 flex min-h-5 items-center">
            {best !== null ? (
              <p data-part="best" className={cn("text-xs tabular-nums", GLOW[ink], ink === "light" && "text-white/75")}>
                {COPY.invite.best(best)}
              </p>
            ) : null}
          </div>
          <div aria-live="polite" data-part="actions" className="mt-2 flex min-h-11 items-center justify-center gap-4">
            {ready ? (
              <>
                <div className={cn("flex", !reducedMotion && APPEAR)}>{start}</div>
                {board ? (
                  <button
                    type="button"
                    onClick={onBoard}
                    data-action="board"
                    className={cn(
                      "inline-flex min-h-11 shrink-0 items-center rounded-md px-1 text-sm underline underline-offset-4 outline-none focus-visible:ring-2",
                      link,
                      !reducedMotion && APPEAR,
                    )}
                  >
                    {COPY.invite.board}
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
          <button type="button" onClick={onClose} data-action="close" className={cn(KEYBOARD_ONLY, link)}>
            {COPY.invite.close}
          </button>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
