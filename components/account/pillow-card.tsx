"use client";

import { useMemo, type ReactNode } from "react";
import { BedDouble } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PillowContents, PillowXray } from "@/components/customer-pillow/pillow-drawing";
import { rowsToPillowPlacements } from "@/lib/spatial-fillings/core";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import type { OwnBolster } from "@/lib/sleepers/profile";

const sgDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-SG", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Singapore",
  });

function describe(pillow: OwnPillowView, whose: string): ReactNode {
  if (pillow.source === "order") {
    return (
      <>
        What&apos;s inside the pillow we built
        {pillow.orderNumber ? (
          <>
            {" "}for order <span className="whitespace-nowrap">{pillow.orderNumber}</span>
          </>
        ) : null}
        {pillow.date ? ` on ${sgDate(pillow.date)}` : ""}, section by section.
      </>
    );
  }
  if (pillow.source === "fitting") {
    return `What's inside ${whose} pillow, section by section, from ${whose === "your" ? "your" : "the"} in-store fitting${pillow.date ? ` on ${sgDate(pillow.date)}` : ""}.`;
  }
  if (pillow.readjusted) {
    return `What's inside ${whose} pillow, section by section, as we re-adjusted it${pillow.date ? ` on ${sgDate(pillow.date)}` : ""}.`;
  }
  return `What's inside ${whose} pillow, section by section, as our team recorded it.`;
}

export function OwnPillowCard({
  pillow,
  name = null,
  bolsters = [],
}: {
  pillow: OwnPillowView | null;
  name?: string | null;
  bolsters?: readonly OwnBolster[];
}) {
  const placements = useMemo(() => rowsToPillowPlacements(pillow?.placements ?? []), [pillow?.placements]);
  const title = name ?? (pillow ? "Your pillow" : bolsters.length === 1 ? "Your bolster" : "Your bolsters");
  return (
    <Card className="rounded-lg shadow-none" data-section="pillow">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BedDouble className="h-4 w-4" aria-hidden />
          <span className="min-w-0 truncate">{title}</span>
        </CardTitle>
        {pillow ? <CardDescription>{describe(pillow, name ? `${name}'s` : "your")}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {pillow ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {pillow.size && <Badge variant="secondary">Size {pillow.size}</Badge>}
              <span className="font-medium">{pillow.name ?? "Custom mix"}</span>
            </div>
            <PillowXray
              placements={placements}
              items={pillow.items}
              size={pillow.size}
              colorOverrides={pillow.colorOverrides}
              dimensionOverrides={pillow.dimensionOverrides}
            />
            <PillowContents label="What's inside" placements={placements} items={pillow.items} />
          </>
        ) : null}
        {bolsters.length ? (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{bolsters.length === 1 ? "Bolster" : "Bolsters"}</p>
            <ul className="space-y-1 text-sm text-muted-foreground">
              {bolsters.map((b) => (
                <li key={b.key}>
                  {b.title}
                  {b.orderNumber ? <span className="whitespace-nowrap"> · Order {b.orderNumber}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
