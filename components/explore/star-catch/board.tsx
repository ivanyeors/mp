"use client";

import { useState } from "react";
import { Loader2, Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BoardRange, StarCatchBoard, StarCatchSnapshot } from "@/lib/star-catch/store";
import { cn } from "@/lib/utils";

import { COPY, n, stop } from "./copy";

type Stage = Extract<StarCatchSnapshot, { phase: "board" }>;
type Row = StarCatchBoard["rows"][number];

const MEDAL = ["#ffd76a", "#c9d3e6", "#e0a57a"];
const TOP = 20;
const STUCK =
  "sticky bottom-0 z-10 border-t bg-background after:absolute after:inset-x-0 after:top-full after:h-[calc(1rem+var(--safe-bottom))] after:bg-background md:after:h-6";
const ABOVE = "relative z-20";
const QUIET_LINK =
  "min-h-11 self-start rounded-md px-1 text-left text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-disabled:opacity-50";

const focusNow = (el: HTMLElement | null) => el?.focus();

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

function BoardRow({ row }: { row: Row }) {
  return (
    <tr data-row={row.rank} data-you={row.you ? "" : undefined} className={cn("h-11 border-b last:border-b-0", row.you && "bg-muted font-medium")}>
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

function Pinned({ board }: { board: StarCatchBoard }) {
  const v = board.viewer;
  const mine = board.rows.find((r) => r.you) ?? null;
  if (v.kind === "not_customer") {
    return <p className="text-sm" data-part="not-customer">{COPY.result.notCustomer}</p>;
  }
  if (v.kind === "customer" && v.hidden) {
    return <p className="text-sm" data-part="hidden">{COPY.board.hidden}</p>;
  }
  if (mine && mine.rank > TOP) {
    const above = board.rows.find((r) => r.rank === mine.rank - 1) ?? null;
    return (
      <div data-part="pinned" className={cn(STUCK, "-mx-1 flex flex-col gap-1 px-1 pb-1 pt-2 text-sm")}>
        <div className="flex h-11 items-center bg-muted font-medium">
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
      <p data-part="pinned" className={cn(STUCK, "py-2 text-sm font-medium")}>
        {COPY.board.guest(board.best, board.wouldRank)}
      </p>
    );
  }
  if (board.best === null) return <p className="text-sm text-muted-foreground" data-part="no-round">{COPY.board.noRound}</p>;
  return null;
}

function Rows({ board }: { board: StarCatchBoard }) {
  const top = board.rows.filter((r) => r.rank <= TOP);
  if (top.length === 0) {
    return (
      <p className="py-2 text-sm" data-part="empty">
        {board.range === "week" ? COPY.board.emptyWeek : COPY.board.emptyAll}
      </p>
    );
  }
  return (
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
          <BoardRow key={row.rank} row={row} />
        ))}
      </tbody>
    </table>
  );
}

export function Board({
  stage,
  onRange,
  onBack,
  onAgain,
  onRetry,
  onHide,
}: {
  stage: Stage;
  onRange(range: BoardRange): void;
  onBack(): void;
  onAgain(): void;
  onRetry(): void;
  onHide(hidden: boolean): void;
}) {
  const [kept, setKept] = useState<StarCatchBoard | null>(typeof stage.board === "object" ? stage.board : null);
  if (typeof stage.board === "object" && stage.board !== kept) setKept(stage.board);
  const board = typeof stage.board === "object" ? stage.board : stage.board === "loading" && kept?.range === stage.range ? kept : null;
  const loading = stage.board === "loading";
  const viewer = board?.viewer;
  const canHide = viewer?.kind === "customer";
  return (
    <>
      <DialogHeader className="text-left">
        <DialogTitle data-slot="dialog-title" tabIndex={-1} className="text-xl font-semibold outline-none" ref={focusNow}>
          {COPY.board.title}
        </DialogTitle>
        <DialogDescription>{COPY.board.desc}</DialogDescription>
      </DialogHeader>
      <Tabs value={stage.range} onValueChange={(v) => (v === "week" || v === "all" ? onRange(v) : undefined)}>
        <TabsList className="w-full">
          <TabsTrigger value="week" className="min-h-11 flex-1">
            {COPY.board.week}
          </TabsTrigger>
          <TabsTrigger value="all" className="min-h-11 flex-1">
            {COPY.board.all}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div className={cn("flex min-w-0 flex-col gap-2", loading && board && "opacity-60")} aria-busy={loading || undefined} data-part="board-body">
        {board ? (
          <>
            <Rows board={board} />
            <Pinned board={board} />
          </>
        ) : stage.board === "failed" ? (
          <div className="flex flex-col gap-2" data-part="failed">
            <p className="text-sm" role="alert">
              {COPY.board.failed}
            </p>
            <Button variant="outline" size="lg" className="min-h-11 self-start" onClick={onRetry}>
              {COPY.error.retry}
            </Button>
          </div>
        ) : (
          <p className="flex h-24 items-center justify-center text-muted-foreground" data-part="loading">
            <Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" />
            <span className="sr-only">{COPY.board.loading}</span>
          </p>
        )}
        {stage.range === "week" ? <p className={cn(ABOVE, "text-xs text-muted-foreground")}>{COPY.board.noteWeek}</p> : null}
        {canHide ? (
          <button
            type="button"
            data-action="hide"
            className={cn(ABOVE, QUIET_LINK)}
            aria-disabled={stage.hiding === "saving" || loading || undefined}
            onClick={() => {
              if (stage.hiding !== "saving" && !loading) onHide(!viewer.hidden);
            }}
          >
            {viewer.hidden ? COPY.board.show : COPY.board.hide}
          </button>
        ) : null}
        {stage.hiding === "failed" ? (
          <p className={cn(ABOVE, "text-sm text-destructive")} role="alert">
            {COPY.board.hideFailed}
          </p>
        ) : null}
      </div>
      <div className={cn(ABOVE, "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end")}>
        {stage.back === "result" ? (
          <Button variant="outline" size="lg" className="min-h-11" onClick={onBack} data-action="back">
            {COPY.board.back}
          </Button>
        ) : null}
        <Button size="lg" className="min-h-11" onClick={onAgain} data-action="play">
          {stage.back === "result" ? COPY.board.playAgain : COPY.board.play}
        </Button>
      </div>
    </>
  );
}
