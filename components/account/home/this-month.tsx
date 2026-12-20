import { Check, Sparkles } from "lucide-react";
import { monthName, type ThisMonth } from "@/lib/account-home/pillow-year";
import { PointsBadge, Tile, TileHeading } from "./tile";

const count = (n: number) => n.toLocaleString("en-SG");

export function ThisMonthTile({ month, live }: { month: ThisMonth; live: boolean }) {
  const washes = month.washes;
  const share = washes ? Math.round((washes.done / washes.total) * 100) : 0;
  return (
    <Tile name="this-month" aria-labelledby="home-month-title">
      <TileHeading
        icon={Sparkles}
        id="home-month-title"
        aside={<span className="text-xs text-muted-foreground">{monthName(month.month)}</span>}
      >
        This month
      </TileHeading>
      {live ? (
        <p className="mt-3 flex flex-wrap items-baseline gap-x-2" data-figure="month-points">
          <span className="text-4xl font-semibold tracking-tight tabular-nums">{`+${count(month.points)}`}</span>
          <span className="text-sm text-muted-foreground">points from activities so far</span>
        </p>
      ) : null}
      {washes ? (
        <div className="mt-4" data-section="month-washes">
          <p className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium">{`${washes.done} of ${washes.total} ${washes.total === 1 ? "wash" : "washes"}`}</span>
            {live && washes.points > 0 ? <span className="text-muted-foreground tabular-nums">{`+${count(washes.points)} so far`}</span> : null}
          </p>
          <div
            role="progressbar"
            aria-label="Washes ticked this month"
            aria-valuemin={0}
            aria-valuemax={washes.total}
            aria-valuenow={washes.done}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <span className="block h-full rounded-full bg-blue-500" style={{ width: `${share}%` }} />
          </div>
          {month.bonus?.state === "offer" ? (
            <p className="mt-2 text-sm text-muted-foreground" data-section="month-bonus">
              {`Tick all ${washes.total} for `}
              <span className="font-semibold text-foreground">{`+${count(month.bonus.points)} more`}</span>
              {". A wash that moves on isn't counted, so there's nothing to catch up on."}
            </p>
          ) : null}
          {month.bonus?.state === "complete" ? (
            <p className="mt-2 flex items-center gap-2 text-sm font-medium" data-section="month-bonus">
              <Check className="size-4 text-blue-600 dark:text-blue-300" aria-hidden="true" />
              Month complete
              {live ? <PointsBadge points={month.bonus.points} /> : null}
            </p>
          ) : null}
        </div>
      ) : null}
      {live && month.lines.length ? (
        <ul className="mt-4 divide-y border-t text-sm">
          {month.lines.map((line) => (
            <li key={line.label} className="flex items-center justify-between gap-3 py-2">
              <span>{line.label}</span>
              <span className="tabular-nums text-muted-foreground">{`+${count(line.points)}`}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Tile>
  );
}
