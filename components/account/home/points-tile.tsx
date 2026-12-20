import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PointsHero, pointsCardFigures } from "@/components/account/points-card";
import { dayLabel } from "@/lib/account-home/dates";
import type { HomePoints } from "@/lib/account-home/tiles";
import { milestoneProgress } from "@/lib/points/milestones";
import { formatDollars, formatEarnRate, pointsToDollars } from "@/lib/points/value";

const count = (n: number) => Math.round(n).toLocaleString("en-SG");
const pct = (f: number) => `${Math.round(f * 1000) / 10}%`;

export function homePointsTotal(points: HomePoints | null): number | null {
  return points?.view === "live" ? pointsCardFigures(points.available, points.pending).total : null;
}

function releaseLine(pending: Extract<HomePoints, { view: "live" }>["pending"], notUsableYet: number): string | null {
  if (notUsableYet <= 0) return null;
  const dates = pending.flatMap((p) => (p.releaseAt ? [p.releaseAt] : [])).sort();
  const first = dates[0];
  if (!first) return `The other ${count(notUsableYet)} become usable 30 days after delivery.`;
  return pending.length === 1
    ? `The other ${count(notUsableYet)} become usable on ${dayLabel(first)}, 30 days after delivery.`
    : `The other ${count(notUsableYet)} become usable from ${dayLabel(first)}, 30 days after each delivery.`;
}

function Milestones({ ladder, earned, pending }: { ladder: Parameters<typeof milestoneProgress>[0]; earned: number; pending: number }) {
  const p = milestoneProgress(ladder, earned, pending);
  if (!p.steps.length) return null;
  const next = p.next;
  const toGo = next ? Math.max(next.at - p.earned - p.pending, 0) : 0;
  return (
    <div className="mt-5 space-y-2" data-section="points-milestones">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-blue-100">
          {next ? (
            toGo > 0 ? (
              <>
                <span className="font-semibold text-white tabular-nums">{count(toGo)}</span> more points from orders for your next bonus
              </>
            ) : (
              "Your next bonus comes when your order points become usable"
            )
          ) : (
            "You've reached every bonus"
          )}
        </span>
        {next ? <span className="shrink-0 font-semibold tabular-nums text-white">+{count(next.bonus)} points</span> : null}
      </p>
      <div aria-hidden="true" className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${p.steps.length}, minmax(0, 1fr))` }}>
        {p.steps.map((s) => (
          <span key={s.milestone} className="relative h-1.5 overflow-hidden rounded-full bg-white/15">
            {s.pendingFill > s.fill ? (
              <span className="absolute inset-y-0 left-0 rounded-full bg-white/40" style={{ width: pct(s.pendingFill) }} />
            ) : null}
            {s.fill > 0 ? <span className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: pct(s.fill) }} /> : null}
          </span>
        ))}
        {p.steps.map((s) => (
          <span key={`at-${s.milestone}`} className={s.reached ? "text-right text-xs font-medium text-white tabular-nums" : "text-right text-xs text-blue-100 tabular-nums"}>
            {count(s.at)}
          </span>
        ))}
      </div>
      <p className="sr-only">
        {`${count(p.earned)} points earned from orders so far. Points from activities don't move this bar.`}
      </p>
    </div>
  );
}

export function PointsTile({ points, shopHref, monthLine }: { points: HomePoints; shopHref: string; monthLine?: ReactNode }) {
  if (points.view === "soon") {
    return (
      <section data-tile="points" aria-labelledby="home-points-title" className="overflow-hidden rounded-2xl border">
        <PointsHero>
          <h2 id="home-points-title" className="flex items-center gap-2 text-sm font-medium text-blue-100">
            <Coins className="size-4" aria-hidden="true" />
            Points
          </h2>
          <p className="mt-3 text-2xl font-semibold">Coming soon</p>
          <p className="mt-1 text-sm text-blue-100">
            {points.earnPerDollar > 0
              ? `You'll earn ${formatEarnRate(points.earnPerDollar)} for every S$1 you pay for products, before GST.`
              : "Money off shop orders."}
          </p>
        </PointsHero>
      </section>
    );
  }
  const { usable, notUsableYet, total } = pointsCardFigures(points.available, points.pending);
  const release = releaseLine(points.pending, notUsableYet);
  return (
    <section data-tile="points" aria-labelledby="home-points-title" className="overflow-hidden rounded-2xl border">
      <PointsHero>
        <div className="flex items-start justify-between gap-3">
          <h2 id="home-points-title" className="flex items-center gap-2 text-sm font-medium text-blue-100">
            <Coins className="size-4" aria-hidden="true" />
            Points
          </h2>
          <Button asChild size="sm" variant="onColor" className="shrink-0 shadow-none">
            <Link href={shopHref}>
              Shop
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-2">
          <p className="flex items-baseline gap-1.5" data-figure="total">
            <span className="text-5xl font-semibold leading-none tracking-tight tabular-nums">{count(total)}</span>
            <span className="text-sm text-blue-100">points</span>
          </p>
          {total > 0 ? (
            <dl className="flex gap-5 pb-1 text-sm" data-section="points-split">
              <div>
                <dt className="text-xs text-blue-100">Usable</dt>
                <dd className="font-semibold tabular-nums">{count(usable)}</dd>
              </div>
              {notUsableYet > 0 ? (
                <div>
                  <dt className="text-xs text-blue-100">Not usable yet</dt>
                  <dd className="font-semibold tabular-nums">{count(notUsableYet)}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-blue-100">
          {usable > 0 ? (
            <>
              <span className="font-medium text-white">{formatDollars(pointsToDollars(usable))}</span> usable now off shop orders.
            </>
          ) : (
            "Money off shop orders."
          )}
          {release ? ` ${release}` : null}
        </p>
        {monthLine ? <div className="mt-4 empty:hidden">{monthLine}</div> : null}
        {points.milestones ? (
          <Milestones ladder={points.milestones.ladder} earned={points.milestones.earned} pending={notUsableYet} />
        ) : null}
      </PointsHero>
    </section>
  );
}
