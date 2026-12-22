"use client";

import { Volume2, VolumeX, X } from "lucide-react";

import type { ExploreSound } from "@/hooks/use-explore-sound";
import type { FieldId } from "@/lib/star-catch/field";
import type { RainbowPip, StarCatchHud } from "@/lib/star-catch/store";
import type { ViewRect } from "@/lib/star-catch/view";
import { cn } from "@/lib/utils";

import type { CalloutPool } from "./bridge";
import { clock, COPY, n } from "./copy";

const SHADOW = "[text-shadow:0_1px_14px_rgba(6,10,36,0.6)]";
export const RAINBOW_FILL = "linear-gradient(135deg,#ff5d73,#ff9f45,#ffe45c,#6fe28a,#4fc3ff,#8f7bff,#d47bff)";
const TOP_MULT = 5;

export function ComboChip({ hud }: { hud: StarCatchHud }) {
  const top = hud.mult >= TOP_MULT;
  const size = hud.step?.size ?? 5;
  const done = hud.step?.done ?? size;
  return (
    <div
      data-part="combo"
      aria-label={COPY.hud.combo(hud.mult)}
      className={cn(
        "flex h-7 items-center gap-2 rounded-full border px-3 text-sm font-semibold tabular-nums",
        top ? "border-[#5eead4] bg-[#5eead4]/25 text-[#5eead4]" : "border-white/30 bg-white/12 text-white",
      )}
    >
      <span aria-hidden="true">×{hud.mult}</span>
      <span className="flex items-center gap-[3px]" aria-hidden="true">
        {Array.from({ length: size }, (_, i) => (
          <span
            key={i}
            data-pip={i < done ? "on" : "off"}
            className={cn("size-[5px] rounded-full", i < done ? (top ? "bg-[#5eead4]" : "bg-white") : "bg-white/30")}
          />
        ))}
      </span>
    </div>
  );
}

export function RainbowPips({ pips }: { pips: RainbowPip[] }) {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true">
      {pips.map((p, i) => (
        <span
          key={i}
          data-rainbow={p}
          className={cn(
            "relative size-3 overflow-hidden rounded-full",
            p === "pending" && "border-[1.5px] border-white/40",
            p === "away" && "border-[1.5px] border-[#8792a8]",
          )}
          style={p === "caught" ? { background: RAINBOW_FILL } : undefined}
        >
          {p === "away" ? <span className="absolute left-1/2 top-[-2px] h-4 w-[1.5px] -translate-x-1/2 rotate-45 bg-[#8792a8]" /> : null}
        </span>
      ))}
    </div>
  );
}

export function Hud({
  hud,
  field,
  rect,
  pool,
  sound,
  onLeave,
}: {
  hud: StarCatchHud;
  field: FieldId;
  rect: ViewRect | null;
  pool: CalloutPool;
  sound: Pick<ExploreSound, "on" | "toggle">;
  onLeave(): void;
}) {
  const wide = field === "wide";
  const late = hud.secondsLeft <= 10;
  const best = hud.best === null ? null : hud.bestPassed ? COPY.hud.newBest : COPY.hud.best(hud.best);
  const dust = (
    <div className="flex min-w-0 flex-col" aria-hidden="true">
      <span
        data-part="stardust"
        className="text-[28px] font-semibold leading-none tabular-nums transition-colors group-data-[rush=1]:text-[#5eead4] group-data-[rush=1]:[text-shadow:0_0_16px_rgba(94,234,212,0.8)] motion-reduce:transition-none"
      >
        {n(hud.stardust)}
      </span>
      <span className="mt-1 flex items-baseline gap-2 whitespace-nowrap text-[11px] leading-none text-white/85">
        {COPY.hud.stardust}
        {best ? (
          <span data-part="best" className={cn(hud.bestPassed && "font-semibold text-[#ffd76a]")}>
            {best}
          </span>
        ) : null}
      </span>
    </div>
  );
  const time = (
    <div className="flex flex-col items-center">
      <span role="timer" data-part="time" aria-label={COPY.hud.time} className={cn("text-xl font-semibold leading-none tabular-nums", late && "text-[#ffd76a]")}>
        <span aria-hidden="true">{clock(hud.secondsLeft)}</span>
      </span>
      <span className="mt-2 block h-[3px] w-28 overflow-hidden rounded-full bg-white/25" aria-hidden="true">
        <span ref={pool.put("timeBar")} className={cn("block h-full w-full origin-left rounded-full", late ? "bg-[#ffd76a]" : "bg-white")} />
      </span>
    </div>
  );
  return (
    <>
      <div
        ref={pool.put("hud")}
        data-part="hud"
        className={cn(
          "group pointer-events-none fixed inset-x-0 top-0 z-30 select-none text-white",
          SHADOW,
          wide ? "pt-[calc(env(safe-area-inset-top)+24px)]" : "pt-[calc(env(safe-area-inset-top)+8px)]",
        )}
      >
        {wide ? (
          <div className="mx-auto grid w-[640px] max-w-[calc(100vw-7rem)] grid-cols-[1fr_auto_1fr] items-start gap-4">
            {dust}
            {time}
            <div className="flex flex-col items-end gap-2">
              <ComboChip hud={hud} />
              <RainbowPips pips={hud.rainbows} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 pl-4 pr-[60px]">
            <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
              {dust}
              {time}
              <span />
            </div>
            <div className="flex items-center justify-between">
              <ComboChip hud={hud} />
              <RainbowPips pips={hud.rainbows} />
            </div>
          </div>
        )}
      </div>
      <div
        ref={pool.put("rush")}
        data-part="rush"
        aria-hidden="true"
        className={cn("pointer-events-none fixed z-30 w-40 -translate-x-1/2 flex-col items-center gap-1 text-[13px] font-semibold text-[#5eead4]", SHADOW)}
        style={{ display: "none", left: rect ? rect.ox + rect.width / 2 : "50%", top: rect ? rect.oy + rect.height - 34 : "70%" }}
      >
        {COPY.hud.rush}
        <span className="block h-1 w-40 overflow-hidden rounded-full bg-white/20">
          <span ref={pool.put("rushBar")} className="block h-full w-full origin-left rounded-full bg-[#5eead4]" />
        </span>
      </div>
      <button
        type="button"
        data-part="leave"
        onClick={onLeave}
        aria-label={hud.leaveArmed ? COPY.hud.leaveArmed : COPY.hud.leave}
        className={cn(
          "fixed right-[calc(env(safe-area-inset-right)+8px)] z-30 flex h-11 touch-manipulation items-center justify-center gap-1.5 rounded-full text-white",
          wide ? "top-[calc(env(safe-area-inset-top)+16px)]" : "top-[calc(env(safe-area-inset-top)+8px)]",
          hud.leaveArmed ? "bg-[rgba(13,27,51,0.72)] px-3 text-sm font-medium" : "w-11 bg-white/12 hover:bg-white/20",
        )}
      >
        {hud.leaveArmed ? <span>{COPY.hud.leaveArmed}</span> : null}
        <X className="size-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        data-part="sound"
        onClick={sound.toggle}
        aria-label={COPY.hud.sound}
        aria-pressed={sound.on}
        className={cn(
          "fixed z-30 flex touch-manipulation items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20",
          wide
            ? "left-[calc(env(safe-area-inset-left)+8px)] top-[calc(env(safe-area-inset-top)+16px)] size-11"
            : "right-[calc(env(safe-area-inset-right)+12px)] top-[calc(env(safe-area-inset-top)+56px)] size-9",
        )}
      >
        {sound.on ? <Volume2 className="size-5" aria-hidden="true" /> : <VolumeX className="size-5" aria-hidden="true" />}
      </button>
    </>
  );
}
