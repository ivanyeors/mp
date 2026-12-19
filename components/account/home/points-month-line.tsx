import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { earnAmounts, thisMonth, waysToEarn, type PillowYearRead } from "@/lib/account-home/pillow-year";
import type { AccountHomeData } from "@/lib/account-home/tiles";

export function PointsMonthLine({ points, waysHref }: { points: number; waysHref: string | null }) {
  return (
    <div data-section="points-month-line" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-white/10 px-3 py-1.5 text-sm">
      <p className="flex items-center gap-2 py-1">
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-blue-900">{`+${points.toLocaleString("en-SG")}`}</span>
        <span className="text-blue-50">points from activities this month</span>
      </p>
      {waysHref ? (
        <a href={waysHref} className="inline-flex min-h-11 items-center gap-1 font-medium text-white md:min-h-8">
          Ways to earn
          <ChevronRight className="size-4" aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}

export function pointsMonthLineSlot(read: PillowYearRead | null, data: Pick<AccountHomeData, "points" | "visits">): ReactNode {
  if (!read || data.points?.view !== "live") return null;
  const amounts = earnAmounts(read, data);
  const points = thisMonth(read, amounts).points;
  if (points <= 0) return null;
  return <PointsMonthLine points={points} waysHref={waysToEarn(amounts).length ? "#ways-to-earn" : null} />;
}
