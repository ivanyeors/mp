"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCountUp } from "@/hooks/use-count-up";
import type { StarCatchPlaced } from "@/app/[lang]/explore/star-catch-actions";
import type { StarCatchSnapshot } from "@/lib/star-catch/store";

import { COPY, ERRORS } from "./copy";

export const COUNT_MS = 900;

type Stage = Extract<StarCatchSnapshot, { phase: "result" } | { phase: "error" }>;

export function bestLine(placed: StarCatchPlaced): string | null {
  const { score } = placed.result;
  if (score === 0) return COPY.result.zero;
  if (placed.best.before === null) return COPY.result.first;
  if (placed.best.isNew) return COPY.result.best;
  if (score < placed.best.before) return COPY.result.short(placed.best.before - score, placed.best.before);
  return null;
}

export function rainbowLine(placed: StarCatchPlaced): string | null {
  const r = placed.result;
  if (r.sweep > 0) return COPY.result.sweepLine;
  const away = r.escaped.rainbow;
  if (away <= 0 || r.rainbowLoss <= 0) return null;
  return away === 1 ? COPY.result.awayOne(r.rainbowLoss) : COPY.result.awayMany(away, r.rainbowLoss);
}

function Total({ score, animate }: { score: number; animate: boolean }) {
  const shown = useCountUp(score, COUNT_MS, animate);
  return (
    <span aria-hidden="true" className="text-4xl font-semibold tabular-nums">
      {COPY.result.total(shown)}
    </span>
  );
}

function Result({ placed, reducedMotion, onAgain, onClose }: { placed: StarCatchPlaced; reducedMotion: boolean; onAgain(): void; onClose(): void }) {
  const r = placed.result;
  const best = bestLine(placed);
  const rainbow = rainbowLine(placed);
  const rows: [string, string][] = [
    [COPY.result.stars, COPY.result.of(r.caught.star, r.spawned.star)],
    [COPY.result.gold, COPY.result.of(r.caught.gold, r.spawned.gold)],
    [COPY.result.rainbow, COPY.result.of(r.caught.rainbow, r.spawned.rainbow)],
    [COPY.result.combo, COPY.result.inARow(r.bestCombo)],
  ];
  if (r.steadyAim > 0) rows.push([COPY.result.steady, COPY.result.plus(r.steadyAim)]);
  if (r.sweep > 0) rows.push([COPY.result.sweep, COPY.result.plus(r.sweep)]);
  return (
    <>
      <DialogHeader className="text-left">
        <p className="text-sm text-muted-foreground">{COPY.result.eyebrow}</p>
        <DialogTitle data-slot="dialog-title" tabIndex={-1} data-total={r.score} className="outline-none">
          <span className="sr-only">{COPY.result.total(r.score)}</span>
          <Total score={r.score} animate={!reducedMotion} />
        </DialogTitle>
        <DialogDescription className={best ? undefined : "sr-only"}>{best ?? rainbow ?? COPY.result.total(r.score)}</DialogDescription>
      </DialogHeader>
      <ul className="divide-y rounded-lg border text-sm">
        {rows.map(([label, value]) => (
          <li key={label} className="flex items-center justify-between gap-3 px-3 py-2">
            <span>{label}</span>
            <span className="font-medium tabular-nums">{value}</span>
          </li>
        ))}
      </ul>
      {rainbow ? <p className="text-sm">{rainbow}</p> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" size="lg" className="min-h-11" onClick={onClose}>
          {COPY.result.close}
        </Button>
        <Button size="lg" className="min-h-11" onClick={onAgain}>
          {COPY.result.again}
        </Button>
      </div>
    </>
  );
}

export function ResultDialog({
  stage,
  reducedMotion,
  guarded,
  onAgain,
  onRetry,
  onClose,
  onCloseFocus,
}: {
  stage: Stage | null;
  reducedMotion: boolean;
  guarded(): boolean;
  onAgain(): void;
  onRetry(): void;
  onClose(): void;
  onCloseFocus(e: Event): void;
}) {
  const error = stage?.phase === "error" ? ERRORS[stage.error] : null;
  return (
    <Dialog
      open={stage !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        data-typography-scope="app"
        data-star-catch={stage?.phase === "error" ? `error:${stage.error}` : "result"}
        className="sm:max-w-sm"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[data-slot=dialog-title]")?.focus();
        }}
        onCloseAutoFocus={onCloseFocus}
        onPointerDownOutside={(e) => {
          if (guarded()) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (guarded()) e.preventDefault();
        }}
      >
        {stage?.phase === "result" ? (
          <Result placed={stage.placed} reducedMotion={reducedMotion} onAgain={onAgain} onClose={onClose} />
        ) : error ? (
          <>
            <DialogHeader className="text-left">
              <DialogTitle data-slot="dialog-title" tabIndex={-1} className="outline-none">
                {error.title}
              </DialogTitle>
              <DialogDescription role="alert">{error.body}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" size="lg" className="min-h-11" onClick={onClose}>
                {COPY.error.close}
              </Button>
              {error.action === "retry" ? (
                <Button size="lg" className="min-h-11" onClick={onRetry}>
                  {COPY.error.retry}
                </Button>
              ) : error.action === "again" ? (
                <Button size="lg" className="min-h-11" onClick={onAgain}>
                  {COPY.error.again}
                </Button>
              ) : null}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
