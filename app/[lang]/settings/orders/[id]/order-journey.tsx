import { Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatAdminDateMY } from "@/lib/format/admin-date";
import {
  orderJourney,
  type JourneyExit,
  type JourneyOrder,
  type JourneyPhase,
  type JourneyStep,
  type JourneyStepState,
} from "@/lib/ecommerce/order-journey";
import { orderStatusLabel } from "@/lib/shop/order-display";
import type { OrderStatus } from "@/lib/types/ecommerce";
import { cn } from "@/lib/utils";

const CURRENT_TONE: Partial<Record<OrderStatus, string>> = {
  pending: "border-amber-500 ring-amber-500/25 [&>span]:bg-amber-500",
  confirmed: "border-sky-500 ring-sky-500/25 [&>span]:bg-sky-500",
  processing: "border-blue-500 ring-blue-500/25 [&>span]:bg-blue-500",
  shipped: "border-purple-500 ring-purple-500/25 [&>span]:bg-purple-500",
  delivered: "border-green-600 bg-green-600 text-white ring-green-600/25",
};

const STATE_SR: Record<JourneyStepState, string> = {
  done: "done",
  current: "current stage",
  upcoming: "not yet",
  not_reached: "never reached",
};

const ALARMING_EXITS: readonly OrderStatus[] = ["cancelled", "payment_failed", "disputed"];

type Segment = "reached" | "ahead" | null;

function segmentAfter(steps: JourneyStep[], i: number): Segment {
  const next = steps[i + 1];
  if (!next) return null;
  return next.state === "done" || next.state === "current" ? "reached" : "ahead";
}

function Line({ segment, className }: { segment: Exclude<Segment, null>; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "w-0 border-l",
        segment === "reached" ? "border-foreground/40" : "border-dashed border-muted-foreground/40",
        className,
      )}
    />
  );
}

function Node({ step, complete }: { step: JourneyStep; complete: boolean }) {
  const finished = step.state === "done" || (step.state === "current" && complete);
  if (finished) {
    return (
      <span
        aria-hidden
        className={cn(
          "relative z-10 flex size-4 shrink-0 items-center justify-center rounded-full bg-foreground text-background",
          step.state === "current" && cn("ring-4", CURRENT_TONE[step.status]),
        )}
      >
        <Check className="size-2.5" strokeWidth={3} />
      </span>
    );
  }
  if (step.state === "current") {
    return (
      <span
        aria-hidden
        className={cn(
          "relative z-10 flex size-4 shrink-0 items-center justify-center rounded-full border-2 bg-background ring-4",
          CURRENT_TONE[step.status],
        )}
      >
        <span className="size-1.5 rounded-full" />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "relative z-10 block size-4 shrink-0 rounded-full border-2 bg-background",
        step.state === "not_reached" ? "border-muted-foreground/25" : "border-muted-foreground/50",
      )}
    />
  );
}

function ExitBranch({ exit, complete, continues }: { exit: JourneyExit; complete: boolean; continues: Segment }) {
  const alarming = ALARMING_EXITS.includes(exit.status);
  let outcome = "Order can still move on";
  if (exit.ended) outcome = "Journey ended here";
  else if (complete) outcome = "Journey still complete";
  return (
    <div className="flex" data-testid="journey-exit">
      <div className="relative w-4 shrink-0">
        {continues ? (
          <span aria-hidden className="absolute inset-y-0 left-1/2 flex -translate-x-1/2">
            <Line segment={continues} />
          </span>
        ) : null}
        <span
          aria-hidden
          className={cn(
            "absolute left-1/2 top-0 h-[7px] w-[16px] -translate-x-px rounded-bl-md border-b border-l",
            alarming ? "border-red-400 dark:border-red-500/70" : "border-muted-foreground/50",
          )}
        />
      </div>
      <div
        className={cn(
          "mb-3 ml-2 min-w-0 flex-1 rounded-md border px-2.5 py-1.5",
          alarming
            ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
            : "border-border bg-muted/50 text-foreground",
        )}
      >
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {exit.ended ? <X aria-hidden className="size-3.5 shrink-0" strokeWidth={2.5} /> : null}
          <span className="text-sm font-medium">{orderStatusLabel(exit.status)}</span>
          <span className={cn("text-xs", alarming ? "opacity-80" : "text-muted-foreground")}>· {outcome}</span>
        </div>
        {exit.hint ? (
          <p className={cn("mt-0.5 text-xs", alarming ? "opacity-80" : "text-muted-foreground")}>{exit.hint}</p>
        ) : null}
      </div>
    </div>
  );
}

function StageRow({
  step,
  segment,
  exit,
  complete,
}: {
  step: JourneyStep;
  segment: Segment;
  exit: JourneyExit | null;
  complete: boolean;
}) {
  const isCurrent = step.state === "current";
  const lineBelow: Segment = segment ?? (exit ? "reached" : null);
  return (
    <li aria-current={isCurrent ? "step" : undefined} data-status={step.status}>
      <div className="flex">
        <div className="flex w-4 shrink-0 flex-col items-center">
          <span className="mt-0.5">
            <Node step={step} complete={complete} />
          </span>
          {lineBelow ? <Line segment={lineBelow} className="mt-1 flex-1" /> : null}
        </div>
        <div className={cn("ml-2 min-w-0 flex-1", lineBelow ? "pb-3" : "pb-1")}>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span
              className={cn(
                "text-sm",
                isCurrent && "font-semibold",
                step.state === "upcoming" && "text-muted-foreground",
                step.state === "not_reached" && "text-muted-foreground/70 line-through",
              )}
            >
              {orderStatusLabel(step.status)}
            </span>
            <span className="sr-only">({STATE_SR[step.state]})</span>
            {step.marker === "start" ? (
              <Badge variant="outline" className="h-4 px-1.5 py-0 text-[10px] uppercase tracking-wide">
                Start
              </Badge>
            ) : null}
            {step.marker === "final" ? (
              <Badge variant="outline" className="h-4 px-1.5 py-0 text-[10px] uppercase tracking-wide">
                Final
              </Badge>
            ) : null}
            {step.at ? (
              <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                {formatAdminDateMY(step.at)}
              </span>
            ) : null}
          </div>
          {isCurrent ? <p className="mt-0.5 text-xs text-muted-foreground">{step.hint}</p> : null}
        </div>
      </div>
      {exit ? <ExitBranch exit={exit} complete={complete} continues={segment} /> : null}
    </li>
  );
}

function summary(steps: JourneyStep[], exit: JourneyExit | null, position: number, complete: boolean): string {
  if (complete) return "Journey complete";
  const at = steps[position];
  if (exit?.ended) return `Left the journey after ${orderStatusLabel(exit.afterStatus)}`;
  if (exit?.status === "disputed") return `Disputed after ${orderStatusLabel(exit.afterStatus)}`;
  return `Stage ${position + 1} of ${steps.length} · ${at.phase}`;
}

export function OrderJourney({ order }: { order: JourneyOrder }) {
  const { steps, exit, position, complete } = orderJourney(order);
  const phases: { phase: JourneyPhase; items: { step: JourneyStep; index: number }[] }[] = [];
  steps.forEach((step, index) => {
    const last = phases[phases.length - 1];
    if (last?.phase === step.phase) last.items.push({ step, index });
    else phases.push({ phase: step.phase, items: [{ step, index }] });
  });

  return (
    <nav aria-label="Order journey" className="space-y-2">
      <p className="text-sm font-medium" data-testid="journey-summary">
        {summary(steps, exit, position, complete)}
      </p>
      <ol className="space-y-0">
        {phases.map(({ phase, items }) => {
          const before = items[0].index > 0 ? segmentAfter(steps, items[0].index - 1) : null;
          return (
            <li key={phase}>
              <div className="flex">
                <div className="flex w-4 shrink-0 justify-center">
                  {before ? <Line segment={before} /> : null}
                </div>
                <p className="ml-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {phase}
                </p>
              </div>
              <ol>
                {items.map(({ step, index }) => (
                  <StageRow
                    key={step.status}
                    step={step}
                    segment={segmentAfter(steps, index)}
                    exit={exit && exit.afterStatus === step.status ? exit : null}
                    complete={complete}
                  />
                ))}
              </ol>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
