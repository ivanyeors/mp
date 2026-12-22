"use client";

import type { ExploreSound } from "@/hooks/use-explore-sound";
import type { StarCatchGame } from "@/hooks/use-star-catch";
import { useCountUp } from "@/hooks/use-count-up";
import type { Locale } from "@/lib/i18n/locales";
import type { StarCatchSnapshot } from "@/lib/star-catch/store";
import { cn } from "@/lib/utils";

import { BoardPanel } from "./board";
import { Callouts } from "./callouts";
import { COPY, n } from "./copy";
import { Hud } from "./hud";
import { InviteCard } from "./invite-card";
import { COUNT_MS, ResultDialog, type DialogHandlers, type DialogStage } from "./result-dialog";

const DIALOG = new Set<StarCatchSnapshot["phase"]>(["result", "error", "name", "claiming"]);
const ROUND = new Set<StarCatchSnapshot["phase"]>(["starting", "playing", "finishing"]);
const STYLE =
  "@keyframes sc-go{0%{opacity:0;transform:translate(-50%,-50%) scale(.92)}15%{opacity:1;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.04)}}" +
  "@keyframes sc-go-still{0%{opacity:1}100%{opacity:0}}";

const BIG = "pointer-events-none fixed z-30 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-center font-semibold text-white [text-shadow:0_2px_22px_rgba(6,10,36,0.7)]";

function Counting({ total, animate, at }: { total: number; animate: boolean; at: { x: number; y: number } }) {
  const shown = useCountUp(total, COUNT_MS, animate);
  return (
    <div data-part="counting" className={cn(BIG, "flex flex-col items-center gap-1")} style={{ left: at.x, top: at.y }}>
      <span className="text-base">{COPY.finish.counting}</span>
      <span className="text-4xl tabular-nums" aria-hidden="true">
        {n(shown)}
      </span>
    </div>
  );
}

const focusField = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

export function StarCatch({ game, sound, locale, ink = "light" }: { game: StarCatchGame; sound: Pick<ExploreSound, "unlock">; locale: Locale; ink?: "light" | "dark" }) {
  const { snap, rect } = game;
  const inRound = ROUND.has(snap.phase);
  const centre = rect ? { x: rect.ox + rect.width / 2, y: rect.oy + rect.height * 0.42 } : { x: 0, y: 0 };
  const at = rect ? centre : { x: typeof window === "undefined" ? 0 : window.innerWidth / 2, y: typeof window === "undefined" ? 0 : window.innerHeight * 0.4 };
  const stage = DIALOG.has(snap.phase) ? (snap as DialogStage) : null;
  const board = snap.phase === "board" ? snap : null;
  const withSound = (go: () => void) => () => {
    sound.unlock();
    go();
  };
  const handlers: DialogHandlers = {
    guarded: game.guarded,
    fromBoard: game.backFromBoard,
    onAgain: withSound(game.again),
    onRetry: withSound(game.retry),
    onClose: game.dismiss,
    onCloseFocus: game.focusReturn,
    onBoard: game.openBoard,
    onRange: game.range,
    onBack: game.closeBoard,
    onHide: game.setHidden,
    onSaveName: game.saveName,
    onSkipName: game.skipName,
    onEditName: game.editName,
    onSignIn: game.signIn,
  };
  return (
    <>
      <InviteCard
        card={game.card}
        best={snap.phase === "invited" ? snap.best : null}
        board={snap.phase === "invited" && (snap.best !== null || snap.played)}
        reducedMotion={game.reducedMotion}
        ink={ink}
        fadeOut={snap.phase !== "starting"}
        poemRef={game.poemEl}
        onStart={withSound(game.start)}
        onBoard={game.openBoard}
        onClose={game.dismiss}
        onCloseFocus={game.focusReturn}
      />
      {snap.phase !== "hidden" ? (
        <>
          <style>{STYLE}</style>
          <div aria-live="polite" className="sr-only" ref={game.pool.put("live")} />
        </>
      ) : null}
      {inRound ? (
        <div
          key={game.round}
          ref={focusField}
          tabIndex={-1}
          aria-label={COPY.hud.field}
          data-part="field"
          onPointerDown={game.pointerDown}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          onKeyDown={game.keyDown}
          className={cn(
            "fixed inset-0 z-30 touch-none select-none overscroll-none outline-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] [-webkit-user-select:none]",
            snap.phase === "finishing" && "bg-black/20 transition-colors duration-300",
          )}
        />
      ) : null}
      {inRound ? <Callouts key={`c${game.round}`} pool={game.pool} /> : null}
      {snap.phase === "starting" && snap.step === "countdown" && !game.off ? (
        <div data-part="ready" className={cn(BIG, "text-3xl")} style={{ left: at.x, top: at.y }}>
          {COPY.start.ready}
        </div>
      ) : null}
      {snap.phase === "playing" ? (
        <>
          <div
            key={`go${game.round}`}
            data-part="go"
            className={cn(BIG, "text-3xl")}
            style={{ left: at.x, top: at.y, opacity: 0, animation: `${game.reducedMotion ? "sc-go-still" : "sc-go"} 700ms ease-out forwards` }}
          >
            {COPY.start.go}
          </div>
          <div onKeyDown={game.keyDown}>
            <Hud hud={snap.hud} field={snap.field} rect={rect} pool={game.pool} onLeave={game.leave} />
          </div>
        </>
      ) : null}
      {(snap.phase === "starting" || snap.phase === "playing") && game.off ? (
        <div data-part="turn-back" className={cn(BIG, "max-w-[80vw] whitespace-normal text-xl")} style={{ left: at.x, top: at.y }}>
          {COPY.round.turnBack}
        </div>
      ) : null}
      {snap.phase === "finishing" ? <Counting total={snap.local.score} animate={!game.reducedMotion} at={at} /> : null}
      <ResultDialog stage={stage} lang={locale} reducedMotion={game.reducedMotion} handlers={handlers} />
      <BoardPanel stage={board} ink={ink} handlers={handlers} />
    </>
  );
}
