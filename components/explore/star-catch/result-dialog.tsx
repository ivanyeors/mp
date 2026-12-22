"use client";

import { Loader2 } from "lucide-react";

import { LoginForm } from "@/components/auth/login-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCountUp } from "@/hooks/use-count-up";
import type { StarCatchPlaced } from "@/app/[lang]/explore/star-catch-actions";
import type { BoardRange, StarCatchSnapshot } from "@/lib/star-catch/store";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";

import { COPY, ERRORS } from "./copy";
import { NameStep } from "./name-step";

export const COUNT_MS = 900;

export type DialogStage = Extract<StarCatchSnapshot, { phase: "result" | "error" | "name" | "claiming" }>;

export const TITLE = "outline-none";
const HEADING = "text-xl font-semibold outline-none";
export const focusNow = (el: HTMLElement | null) => el?.focus();

function Total({ score, animate }: { score: number; animate: boolean }) {
  const shown = useCountUp(score, COUNT_MS, animate);
  return (
    <span aria-hidden="true" className="text-4xl font-semibold tabular-nums">
      {COPY.result.total(shown)}
    </span>
  );
}

const QUIET_LINK =
  "min-h-11 self-start rounded-md px-1 text-left text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

function GuestBlock({ placed, lang, onSignIn }: { placed: StarCatchPlaced; lang: Locale; onSignIn(): void }) {
  const place = placed.wouldRank?.week ?? null;
  return (
    <section data-part="guest" className="flex flex-col gap-3 border-t pt-4">
      <h3 className="text-base font-semibold">{COPY.guest.title(placed.result.score)}</h3>
      {place !== null ? <p className="text-sm">{COPY.guest.body(place)}</p> : null}
      <LoginForm audience="customer" nextPath={`${withLocale("/explore", lang)}?stars=1`} submitLabel={COPY.guest.submit} onStart={onSignIn} />
      <p className="text-sm text-muted-foreground">{COPY.guest.tip}</p>
      <p className="text-sm text-muted-foreground">{COPY.guest.kept}</p>
    </section>
  );
}

function Result({
  stage,
  lang,
  reducedMotion,
  fromBoard,
  onAgain,
  onBoard,
  onEditName,
  onSignIn,
}: {
  stage: Extract<DialogStage, { phase: "result" }>;
  lang: Locale;
  reducedMotion: boolean;
  fromBoard: boolean;
  onAgain(): void;
  onBoard(): void;
  onEditName(): void;
  onSignIn(): void;
}) {
  const { placed, from } = stage;
  const r = placed.result;
  const claimed = from === "claim";
  const guest = placed.guest && !placed.notCustomer && r.score > 0;
  return (
    <>
      <DialogHeader className="text-left">
        <DialogTitle data-slot="dialog-title" tabIndex={-1} data-total={r.score} data-from={from} className={TITLE} ref={fromBoard ? undefined : focusNow}>
          <span className="sr-only">{COPY.result.total(r.score)}</span>
          <Total score={r.score} animate={!reducedMotion && !fromBoard && !claimed} />
        </DialogTitle>
        <DialogDescription className="sr-only">{COPY.result.total(r.score)}</DialogDescription>
      </DialogHeader>
      {!placed.guest && !placed.notCustomer && placed.needsName ? (
        <button type="button" onClick={onEditName} data-action="add-name" className={QUIET_LINK}>
          {COPY.result.addName}
        </button>
      ) : null}
      {guest ? <GuestBlock placed={placed} lang={lang} onSignIn={onSignIn} /> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" size="lg" className="min-h-11" onClick={onBoard} data-action="board" ref={fromBoard ? focusNow : undefined}>
          {COPY.result.board}
        </Button>
        <Button size="lg" className="min-h-11" onClick={onAgain}>
          {COPY.result.again}
        </Button>
      </div>
    </>
  );
}

function Claiming() {
  return (
    <DialogHeader className="items-center py-6 text-center">
      <Loader2 aria-hidden="true" className="size-6 animate-spin text-muted-foreground motion-reduce:animate-none" />
      <DialogTitle data-slot="dialog-title" tabIndex={-1} className={HEADING} ref={focusNow}>
        {COPY.claim.working}
      </DialogTitle>
      <DialogDescription className="sr-only">{COPY.claim.working}</DialogDescription>
    </DialogHeader>
  );
}

function ErrorStage({ stage, onAgain, onRetry, onClose }: { stage: Extract<DialogStage, { phase: "error" }>; onAgain(): void; onRetry(): void; onClose(): void }) {
  const error = ERRORS[stage.error];
  return (
    <>
      <DialogHeader className="text-left">
        <DialogTitle data-slot="dialog-title" tabIndex={-1} className={HEADING} ref={focusNow}>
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
  );
}

export type DialogHandlers = {
  guarded(): boolean;
  fromBoard(): boolean;
  onAgain(): void;
  onRetry(): void;
  onClose(): void;
  onCloseFocus(e: Event): void;
  onBoard(): void;
  onRange(range: BoardRange): void;
  onBack(): void;
  onHide(hidden: boolean): void;
  onSaveName(first: string, last: string): void;
  onSkipName(): void;
  onEditName(): void;
  onSignIn(): void;
};

function tag(stage: DialogStage | null): string {
  if (!stage) return "result";
  return stage.phase === "error" ? `error:${stage.error}` : stage.phase;
}

export function ResultDialog({
  stage,
  lang,
  reducedMotion,
  handlers: h,
}: {
  stage: DialogStage | null;
  lang: Locale;
  reducedMotion: boolean;
  handlers: DialogHandlers;
}) {
  const wide = stage?.phase === "result" && stage.placed.guest && !stage.placed.notCustomer;
  return (
    <Dialog
      open={stage !== null}
      onOpenChange={(open) => {
        if (!open) h.onClose();
      }}
    >
      <DialogContent
        data-typography-scope="app"
        data-star-catch={tag(stage)}
        className={cn("md:max-h-[calc(100dvh-2rem)] md:overflow-y-auto md:overscroll-contain", wide ? "sm:max-w-md" : "sm:max-w-sm")}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          const root = e.currentTarget as HTMLElement | null;
          const target = h.fromBoard() ? root?.querySelector<HTMLElement>("[data-action=board]") : root?.querySelector<HTMLElement>("[data-slot=dialog-title]");
          target?.focus();
        }}
        onCloseAutoFocus={h.onCloseFocus}
        onPointerDownOutside={(e) => {
          if (h.guarded()) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (h.guarded()) e.preventDefault();
        }}
      >
        {stage?.phase === "result" ? (
          <Result
            stage={stage}
            lang={lang}
            reducedMotion={reducedMotion}
            fromBoard={h.fromBoard()}
            onAgain={h.onAgain}
            onBoard={h.onBoard}
            onEditName={h.onEditName}
            onSignIn={h.onSignIn}
          />
        ) : stage?.phase === "name" ? (
          <NameStep stage={stage} onSave={h.onSaveName} onSkip={h.onSkipName} />
        ) : stage?.phase === "claiming" ? (
          <Claiming />
        ) : stage?.phase === "error" ? (
          <ErrorStage stage={stage} onAgain={h.onAgain} onRetry={h.onRetry} onClose={h.onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
