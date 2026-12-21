"use client";

import { useId } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { CardState } from "@/hooks/use-star-catch";

import { COPY } from "./copy";

const focus = (el: HTMLElement | null) => el?.focus();
const TEXT_LINK =
  "min-h-11 shrink-0 rounded-md px-1 text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function InviteCard({
  card,
  best,
  onStart,
  onBoard,
  onClose,
  onCloseFocus,
}: {
  card: CardState | null;
  best: number | null;
  onStart(): void;
  onBoard(): void;
  onClose(): void;
  onCloseFocus(e: Event): void;
}) {
  const titleId = useId();
  const canStart = card?.rect != null;
  const start = canStart ? (
    <Button size="lg" className="min-h-11 flex-1" onClick={onStart} ref={focus} data-action="start">
      {COPY.invite.start}
    </Button>
  ) : (
    <p className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-muted px-3 text-center text-sm font-medium" data-upright>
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
        data-typography-scope="app"
        data-star-catch-card="invited"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={onCloseFocus}
        className="relative w-72 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-2xl px-4 pb-3.5 pt-3 motion-reduce:animate-none max-h-[var(--radix-popover-content-available-height)]"
      >
        <h2 id={titleId} tabIndex={-1} className="pr-8 text-base font-semibold outline-none">
          {COPY.invite.title}
        </h2>
        <div className="mt-1.5 flex flex-col gap-2.5 text-sm">
          <p>{COPY.invite.body}</p>
          <p className="sr-only">{COPY.invite.sr}</p>
          {best !== null ? <p className="font-medium tabular-nums">{COPY.invite.best(best)}</p> : null}
          <div className="flex items-center gap-3">{start}</div>
          <div className="-my-1 flex items-center justify-end gap-3">
            <button type="button" onClick={onBoard} data-action="board" className={TEXT_LINK}>
              {COPY.invite.board}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={COPY.invite.close}
          data-action="close"
          className="absolute right-1 top-0.5 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </PopoverContent>
    </Popover>
  );
}
