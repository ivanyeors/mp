"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedLoad } from "@/hooks/use-keyed-load";
import { customerFilterParams } from "@/lib/crm/customer-filters";
import type { LifecycleStage } from "@/lib/crm/lifecycle-stage";
import type { LifecycleSummary } from "@/lib/crm/lifecycle-summary";
import type { ReturningSummary } from "@/lib/crm/returning-customers";
import { LifecycleChart } from "../customers/lifecycle-card";
import { ReturningCustomersCard } from "../customers/returning-customers-card";
import { getRetention } from "./retention-actions";

type StageHref = ((stage: LifecycleStage) => string) | null;

const n = (v: number) => v.toLocaleString("en-SG");

function stageHrefFor(customersHref: string | null): StageHref {
  if (!customersHref) return null;
  return (stage) => `${customersHref}?${customerFilterParams({ stage: [stage] }).toString()}`;
}

function CouldNotLoad({ what, onRetry }: { what: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
      <span>Couldn&apos;t load {what}.</span>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

function LifecycleNowCard({ summary, stageHref, onRetry }: { summary: LifecycleSummary | null; stageHref: StageHref; onRetry?: () => void }) {
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-1.5 text-base">
          Customer lifecycle
          <InfoTip label="About the customer lifecycle">
            <p>
              Every customer is in one stage, read from their purchases, their attended re-adjustment bookings and their
              email consent, and nothing else. It is checked in order: Lost, Lead, At risk, Loyal, New.
            </p>
            <p>
              Each bar is the stage&apos;s share of all customers, split by where they are within it. Customers move both
              ways: an At risk customer who buys again is Loyal again.
            </p>
            {stageHref ? <p>Choose a stage to open its customers in the Customers list.</p> : null}
          </InfoTip>
        </CardTitle>
        {summary && summary.total > 0 ? (
          <CardDescription>
            {`Where each of your ${n(summary.total)} customers is now.${stageHref ? " Choose a stage to see them in Customers." : ""}`}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent>
        {summary === null ? (
          <CouldNotLoad what="the customer lifecycle" onRetry={onRetry} />
        ) : summary.total < 1 ? (
          <p className="text-sm text-muted-foreground">No customers yet.</p>
        ) : (
          <LifecycleChart summary={summary} stageHref={stageHref} />
        )}
      </CardContent>
    </Card>
  );
}

function ReturningPart({ summary, onRetry }: { summary: ReturningSummary | null; onRetry?: () => void }) {
  if (summary) return <ReturningCustomersCard summary={summary} />;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Returning customers</CardTitle>
      </CardHeader>
      <CardContent>
        <CouldNotLoad what="returning customers" onRetry={onRetry} />
      </CardContent>
    </Card>
  );
}

export function RetentionView({
  lifecycle,
  returning,
  customersHref,
  onRetry,
}: {
  lifecycle: LifecycleSummary | null;
  returning: ReturningSummary | null;
  customersHref: string | null;
  onRetry?: () => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-6">
      <LifecycleNowCard summary={lifecycle} stageHref={stageHrefFor(customersHref)} onRetry={onRetry} />
      <ReturningPart summary={returning} onRetry={onRetry} />
    </div>
  );
}

export function RetentionTab({ customersHref }: { customersHref: string | null }) {
  const { data, loading, reload } = useKeyedLoad("retention", getRetention);
  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-6" aria-busy="true">
        <Skeleton className="h-[420px] w-full rounded-xl" />
        <Skeleton className="h-[320px] w-full rounded-xl" />
      </div>
    );
  }
  return <RetentionView lifecycle={data?.lifecycle ?? null} returning={data?.returning ?? null} customersHref={customersHref} onRetry={reload} />;
}
