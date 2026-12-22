"use client";

import { useState } from "react";
import { Loader2, Star } from "lucide-react";
import { Dialog as DialogPrimitive, Tabs as TabsPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import type { BoardRange, StarCatchBoard, StarCatchSnapshot } from "@/lib/star-catch/store";
import { cn } from "@/lib/utils";

import { COPY, n, stop } from "./copy";
import type { Ink } from "./sky-poem";

export type BoardStage = Extract<StarCatchSnapshot, { phase: "board" }>;
type Row = StarCatchBoard["rows"][number];

const MEDAL = ["#ffd76a", "#c9d3e6", "#e0a57a"];
const TOP = 20;

const INK: Record<Ink, { text: string; soft: string; you: string; link: string; shade: string }> = {
  light: {
    text: "text-white [text-shadow:0_1px_12px_rgba(6,10,36,0.75)]",
    soft: "text-white/70",
    you: "bg-white/10",
    link: "text-white/80 hover:text-white focus-visible:ring-white/70",
    shade: "from-[#060a24]/55 via-[#060a24]/20",
  },
  dark: {
    text: "text-[#0d1b33] [text-shadow:0_0_12px_rgba(255,255,255,0.9)]",
    soft: "text-[#0d1b33]/70",
    you: "bg-white/45",
    link: "text-[#0d1b33]/80 hover:text-[#0d1b33] focus-visible:ring-[#0d1b33]/60",
    shade: "from-white/55 via-white/20",
  },
};

const LINK = "inline-flex min-h-11 items-center self-start rounded-md px-1 text-left text-sm underline underline-offset-4 outline-none focus-visible:ring-2 aria-disabled:opacity-50";
const KEYBOARD_ONLY =
  "sr-only rounded-md text-sm underline underline-offset-4 outline-none focus-visible:not-sr-only focus-visible:px-1 focus-visible:inline-flex focus-visible:min-h-11 focus-visible:items-center focus-visible:self-start focus-visible:ring-2";
const TAB =
  "relative inline-flex min-h-11 items-center rounded-sm text-sm font-medium opacity-55 outline-none transition-opacity after:absolute after:inset-x-0 after:bottom-2 after:h-px after:bg-current after:opacity-0 after:transition-opacity after:content-[''] hover:opacity-85 focus-visible:ring-2 focus-visible:ring-current data-[state=active]:opacity-100 data-[state=active]:after:opacity-60";

function Place({ rank }: { rank: number }) {
  return (
    <td className="py-0 pr-2 text-right tabular-nums">
      <span className="inline-flex items-center justify-end gap-1">
        {rank <= 3 ? <Star aria-hidden="true" className="size-3.5 shrink-0" style={{ color: MEDAL[rank - 1], fill: MEDAL[rank - 1] }} data-medal={rank} /> : null}
        {rank}
      </span>
    </td>
  );
}

function BoardRow({ row, you }: { row: Row; you: string }) {
  return (
    <tr data-row={row.rank} data-you={row.you ? "" : undefined} className={cn("h-9", row.you && cn("font-semibold", you))}>
      <Place rank={row.rank} />
      <td className="max-w-0 py-0 pl-1 pr-2">
        <span className="flex min-w-0 items-baseline gap-1">
          <bdi className="min-w-0 truncate" data-name>
            {row.name}
          </bdi>
          {row.you ? <span className="shrink-0">{COPY.board.you}</span> : null}
        </span>
      </td>
      <td className="py-0 pr-1 text-right tabular-nums">{n(row.score)}</td>
    </tr>
  );
}

function Pinned({ board, ink }: { board: StarCatchBoard; ink: Ink }) {
  const v = board.viewer;
  const mine = board.rows.find((r) => r.you) ?? null;
  if (v.kind === "not_customer") return null;
  if (v.kind === "customer" && v.hidden) {
    return <p className="text-sm" data-part="hidden">{COPY.board.hidden}</p>;
  }
  if (mine && mine.rank > TOP) {
    const above = board.rows.find((r) => r.rank === mine.rank - 1) ?? null;
    return (
      <div data-part="pinned" className="flex flex-col gap-1 text-sm">
        <div className={cn("flex h-9 items-center font-semibold", INK[ink].you)}>
          <span className="w-12 shrink-0 pr-2 text-right tabular-nums">{mine.rank}</span>
          <span className="flex min-w-0 flex-1 items-baseline gap-1 pl-1 pr-2">
            <span className="shrink-0">{COPY.board.pinned} </span>
            <bdi className="min-w-0 truncate">{mine.name}</bdi>
          </span>
          <span className="w-20 shrink-0 pr-1 text-right tabular-nums">{n(mine.score)}</span>
        </div>
        {above ? (
          <p data-part="rival">
            {COPY.result.rival(Math.max(1, above.score - mine.score + 1))} <bdi>{above.name}</bdi>
            {stop(above.name)}
          </p>
        ) : null}
      </div>
    );
  }
  if (mine) return null;
  if (v.kind === "guest" && board.best !== null && board.wouldRank !== null) {
    return (
      <p data-part="pinned" className="text-sm font-medium">
        {COPY.board.guest(board.best, board.wouldRank)}
      </p>
    );
  }
  if (board.best === null) {
    return (
      <p className={cn("text-sm", INK[ink].soft)} data-part="no-round">
        {COPY.board.noRound}
      </p>
    );
  }
  return null;
}

function Rows({ board, ink }: { board: StarCatchBoard; ink: Ink }) {
  const top = board.rows.filter((r) => r.rank <= TOP);
  if (top.length === 0) {
    return (
      <p className="sr-only" data-part="empty">
        {board.range === "week" ? COPY.board.emptyWeek : COPY.board.emptyAll}
      </p>
    );
  }
  return (
    <div
      data-part="scroll"
      className="-mx-2 min-h-0 overflow-y-auto overscroll-contain px-2 pb-6 [mask-image:linear-gradient(to_bottom,#000_calc(100%-1.5rem),transparent)]"
    >
      <table className="w-full table-fixed border-collapse text-sm" data-part="rows">
        <colgroup>
          <col className="w-12" />
          <col />
          <col className="w-20" />
        </colgroup>
        <thead className="sr-only">
          <tr>
            <th scope="col">{COPY.board.cols.place}</th>
            <th scope="col">{COPY.board.cols.name}</th>
            <th scope="col">{COPY.board.cols.stardust}</th>
          </tr>
        </thead>
        <tbody>
          {top.map((row) => (
            <BoardRow key={row.rank} row={row} you={INK[ink].you} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Handlers = {
  guarded(): boolean;
  onRange(range: BoardRange): void;
  onBack(): void;
  onAgain(): void;
  onRetry(): void;
  onHide(hidden: boolean): void;
  onClose(): void;
  onCloseFocus(e: Event): void;
};

function Body({ stage, ink, h }: { stage: BoardStage; ink: Ink; h: Handlers }) {
  const [kept, setKept] = useState<StarCatchBoard | null>(typeof stage.board === "object" ? stage.board : null);
  if (typeof stage.board === "object" && stage.board !== kept) setKept(stage.board);
  const board = typeof stage.board === "object" ? stage.board : stage.board === "loading" && kept?.range === stage.range ? kept : null;
  const loading = stage.board === "loading";
  const viewer = board?.viewer;
  const canHide = viewer?.kind === "customer";
  const link = cn(LINK, INK[ink].link);
  return (
    <>
      <header className="flex shrink-0 flex-col gap-0.5">
        <DialogPrimitive.Title data-slot="dialog-title" tabIndex={-1} className="text-xl font-semibold outline-none">
          {COPY.board.title}
        </DialogPrimitive.Title>
        <DialogPrimitive.Description className={cn("text-sm", INK[ink].soft)}>{COPY.board.desc}</DialogPrimitive.Description>
      </header>
      <TabsPrimitive.Root value={stage.range} onValueChange={(v) => (v === "week" || v === "all" ? h.onRange(v) : undefined)} className="-my-2 shrink-0">
        <TabsPrimitive.List className="flex gap-5">
          <TabsPrimitive.Trigger value="week" className={TAB}>
            {COPY.board.week}
          </TabsPrimitive.Trigger>
          <TabsPrimitive.Trigger value="all" className={TAB}>
            {COPY.board.all}
          </TabsPrimitive.Trigger>
        </TabsPrimitive.List>
      </TabsPrimitive.Root>
      <div
        className={cn("flex min-h-0 min-w-0 flex-col gap-2 transition-opacity", loading && board && "opacity-60")}
        aria-busy={loading || undefined}
        data-part="board-body"
      >
        {board ? (
          <>
            <Rows board={board} ink={ink} />
            <Pinned board={board} ink={ink} />
          </>
        ) : stage.board === "failed" ? (
          <div className="flex flex-col gap-1" data-part="failed">
            <p className="text-sm" role="alert">
              {COPY.board.failed}
            </p>
            <button type="button" className={link} onClick={h.onRetry}>
              {COPY.error.retry}
            </button>
          </div>
        ) : (
          <p className="flex h-24 items-center" data-part="loading">
            <Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" />
            <span className="sr-only">{COPY.board.loading}</span>
          </p>
        )}
        {canHide ? (
          <button
            type="button"
            data-action="hide"
            className={cn(link, "shrink-0")}
            aria-disabled={stage.hiding === "saving" || loading || undefined}
            onClick={() => {
              if (stage.hiding !== "saving" && !loading) h.onHide(!viewer.hidden);
            }}
          >
            {viewer.hidden ? COPY.board.show : COPY.board.hide}
          </button>
        ) : null}
        {stage.hiding === "failed" ? (
          <p className="text-sm text-[#ffb4b4]" role="alert">
            {COPY.board.hideFailed}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2">
        <Button
          size="lg"
          variant="onColor"
          className="min-h-11 min-w-32 shadow-[0_0_28px_-4px_rgba(232,246,255,0.75)] [text-shadow:none] focus-visible:ring-white/70"
          onClick={h.onAgain}
          data-action="play"
        >
          {stage.back === "result" ? COPY.board.playAgain : COPY.board.play}
        </Button>
        {stage.back === "result" ? (
          <button type="button" className={link} onClick={h.onBack} data-action="back">
            {COPY.board.back}
          </button>
        ) : null}
      </div>
      <DialogPrimitive.Close className={cn(KEYBOARD_ONLY, INK[ink].link)} data-action="close">
        {COPY.board.close}
      </DialogPrimitive.Close>
    </>
  );
}

export function BoardPanel({ stage, ink = "light", handlers: h }: { stage: BoardStage | null; ink?: Ink; handlers: Handlers }) {
  const [last, setLast] = useState<BoardStage | null>(stage);
  if (stage && stage !== last) setLast(stage);
  const shown = stage ?? last;
  return (
    <DialogPrimitive.Root
      open={stage !== null}
      onOpenChange={(open) => {
        if (!open) h.onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          data-typography-scope="app"
          data-star-catch="board"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[data-slot=dialog-title]")?.focus();
          }}
          onCloseAutoFocus={h.onCloseFocus}
          onPointerDownOutside={(e) => {
            if (h.guarded()) e.preventDefault();
          }}
          onEscapeKeyDown={(e) => {
            if (h.guarded()) e.preventDefault();
          }}
          className={cn(
            "group pointer-events-none! fixed inset-y-0 left-0 z-50 isolate flex w-full max-w-sm flex-col justify-center px-6 pb-[max(1.5rem,var(--safe-bottom))] pt-24 outline-none sm:px-10",
            "duration-500 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 motion-reduce:animate-none",
            INK[ink].text,
          )}
        >
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 -z-10 w-[160%] bg-gradient-to-r to-transparent [mask-image:linear-gradient(to_bottom,transparent_12%,#000_32%,#000_75%,transparent)]",
              INK[ink].shade,
            )}
          />
          <div data-part="board-words" className="pointer-events-auto flex min-h-0 flex-col gap-4 group-data-[state=closed]:pointer-events-none">
            {shown ? <Body stage={shown} ink={ink} h={h} /> : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
