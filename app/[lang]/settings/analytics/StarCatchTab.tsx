"use client";

import type React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import { RUNS_CAP, STAFF_BOARD_LIMIT, type PlayCounts, type StaffBoard, type StarCatchFigures } from "@/lib/analytics/star-catch-shape";
import { getStarCatchFigures } from "./star-catch-actions";

type Ready = Extract<StarCatchFigures, { state: "ready" }>;

const n = (v: number) => v.toLocaleString("en-SG");

const when = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("en-SG", { timeZone: "Asia/Singapore", weekday: "short", day: "numeric", month: "short" });

export const finishedAt = (iso: string) => when.format(new Date(iso));

function CouldNotLoad({ onRetry }: { onRetry?: () => void }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Star catch</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <span>Couldn&apos;t load Star catch.</span>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Missing() {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Star catch</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">
          Star catch isn&apos;t set up in this database yet: its tables and functions are missing, so there is nothing to show.
          The other tabs work as usual.
        </p>
      </CardContent>
    </Card>
  );
}

function PlayRow({ label, week, allTime, sub = false }: { label: string; week: number; allTime: number; sub?: boolean }) {
  return (
    <tr className="border-b last:border-0">
      <th scope="row" className={`py-2 pr-3 text-left font-normal ${sub ? "pl-4 text-muted-foreground" : ""}`}>
        {label}
      </th>
      <td className="py-2 pr-3 text-right tabular-nums">{n(week)}</td>
      <td className="py-2 text-right tabular-nums">{n(allTime)}</td>
    </tr>
  );
}

const keptOff = (p: PlayCounts) => p.keptOff.olderRules + p.keptOff.blocked + p.keptOff.hidden + p.keptOff.flagged;

function PlayedCard({ figures }: { figures: Ready }) {
  const { week, allTime } = figures.played;
  const started = day.format(new Date(figures.weekStartsAt));
  const resets = day.format(new Date(figures.weekResetsAt));
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-1.5 text-base">
          How much it is played
          <InfoTip label="About how much Star catch is played">
            <p>Every finished round, by Customers and by guests. A guest is one browser that played signed out.</p>
            <p>
              Kept off the board counts the rounds the leaderboard leaves out: played under older rules, played by a Customer
              Staff blocked or who hid themselves, or flagged by the checks for inhuman play. Customers with no first name, and
              Staff or partner accounts, are left off too and are not counted here.
            </p>
            <p>
              A guest&apos;s rounds are kept 30 days, and a Customer&apos;s 35 days apart from their best, so All time is every
              round still kept.
            </p>
          </InfoTip>
        </CardTitle>
        <CardDescription>
          {`This week started ${started} at 00:00 and starts again ${resets} at 00:00, Singapore time.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {allTime.rounds < 1 ? (
          <p className="text-sm text-muted-foreground">No one has finished a round yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="star-catch-played">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 text-left font-medium">
                    <span className="sr-only">Figure</span>
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    This week
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    All time
                  </th>
                </tr>
              </thead>
              <tbody>
                <PlayRow label="Rounds finished" week={week.rounds} allTime={allTime.rounds} />
                <PlayRow label="Customers who played" week={week.customers} allTime={allTime.customers} />
                <PlayRow label="Guests who played" week={week.guests} allTime={allTime.guests} />
                <PlayRow label="Rounds kept off the board" week={keptOff(week)} allTime={keptOff(allTime)} />
                <PlayRow label="Older rules" week={week.keptOff.olderRules} allTime={allTime.keptOff.olderRules} sub />
                <PlayRow label="Blocked by Staff" week={week.keptOff.blocked} allTime={allTime.keptOff.blocked} sub />
                <PlayRow label="Hidden by the player" week={week.keptOff.hidden} allTime={allTime.keptOff.hidden} sub />
                <PlayRow label="Flagged by the checks" week={week.keptOff.flagged} allTime={allTime.keptOff.flagged} sub />
              </tbody>
            </table>
          </div>
        )}
        {figures.capped.week || figures.capped.allTime ? (
          <p className="pt-2 text-xs text-muted-foreground">
            {`${figures.capped.week ? "This week and All time are" : "All time is"} counted from ${n(RUNS_CAP)} of their rounds, not all of them.`}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Name({ name, customerId, customersHref }: { name: string; customerId: string | null; customersHref: string | null }) {
  if (!customerId || !customersHref) return <span>{name}</span>;
  return (
    <a
      href={`${customersHref}/${customerId}`}
      className="underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground"
    >
      {name}
    </a>
  );
}

function Board({ board, empty, customersHref }: { board: StaffBoard; empty: string; customersHref: string | null }) {
  if (board.rows.length < 1) return <p className="pt-2 text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="grid gap-2 pt-2">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th scope="col" className="w-12 py-2 pr-3 text-right font-medium">
                Place
              </th>
              <th scope="col" className="w-full py-2 pr-3 text-left font-medium">
                Name
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                Stardust
              </th>
              <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">
                Finished
              </th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((r) => (
              <tr key={`${r.rank}`} className="border-b last:border-0" data-rank={r.rank}>
                <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{r.rank}</td>
                <td className="py-2 pr-3">
                  <Name name={r.name} customerId={r.customerId} customersHref={customersHref} />
                  <span className="block text-xs text-muted-foreground sm:hidden">{finishedAt(r.finishedAt)}</span>
                </td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{n(r.score)}</td>
                <td className="hidden whitespace-nowrap py-2 text-right tabular-nums text-muted-foreground sm:table-cell">{finishedAt(r.finishedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        {board.players > board.rows.length
          ? `The top ${n(board.rows.length)} of ${n(board.players)} players on this board.`
          : `${n(board.players)} ${board.players === 1 ? "player" : "players"} on this board.`}
      </p>
    </div>
  );
}

function BoardCard({ figures, customersHref }: { figures: Ready; customersHref: string | null }) {
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-1.5 text-base">
          Leaderboard
          <InfoTip label="About the Star catch leaderboard">
            <p>
              {`The boards visitors see, in the same order: each listed Customer's best round, equal stardust going to the earlier finish. The top ${STAFF_BOARD_LIMIT}, where visitors see 20.`}
            </p>
            <p>Names are as visitors see them: first name and last initial.</p>
          </InfoTip>
        </CardTitle>
        <CardDescription>
          {`A new week starts every Monday at 00:00, Singapore time.${customersHref ? " Choose a name to open the Customer." : ""}`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="week">
          <TabsList>
            <TabsTrigger value="week">This week</TabsTrigger>
            <TabsTrigger value="all">All time</TabsTrigger>
          </TabsList>
          <TabsContent value="week">
            <Board board={figures.week} empty="No one is on the board this week yet." customersHref={customersHref} />
          </TabsContent>
          <TabsContent value="all">
            <Board board={figures.allTime} empty="No one is on the board yet." customersHref={customersHref} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

export function StarCatchView({
  figures,
  customersHref,
  onRetry,
}: {
  figures: StarCatchFigures | null;
  customersHref: string | null;
  onRetry?: () => void;
}): React.ReactElement {
  if (figures === null) return <CouldNotLoad onRetry={onRetry} />;
  if (figures.state === "missing") return <Missing />;
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:items-start">
      <PlayedCard figures={figures} />
      <BoardCard figures={figures} customersHref={customersHref} />
    </div>
  );
}

export function StarCatchTab({ customersHref }: { customersHref: string | null }) {
  const { data, loading, reload } = useKeyedLoad("star-catch", getStarCatchFigures);
  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-6" aria-busy="true">
        <Skeleton className="h-[320px] w-full rounded-xl" />
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </div>
    );
  }
  return <StarCatchView figures={data} customersHref={customersHref} onRetry={reload} />;
}
