import { ChevronDown, Coins } from "lucide-react";
import type { WayToEarn } from "@/lib/account-home/pillow-year";
import { PointsBadge, Tile, TileHeading } from "./tile";

function HowList({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

export function WaysToEarnTile({ ways, how }: { ways: readonly WayToEarn[]; how: readonly string[] }) {
  return (
    <Tile name="ways-to-earn" id="ways-to-earn" aria-labelledby="home-ways-title" className="scroll-mt-32 lg:scroll-mt-24">
      <TileHeading icon={Coins} id="home-ways-title">
        Ways to earn
      </TileHeading>
      <ul className="mt-3 divide-y">
        {ways.map((way) => (
          <li key={way.key} data-way={way.key} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="block text-sm font-medium">{way.title}</span>
              <span className="block text-xs text-muted-foreground">{way.meta}</span>
            </span>
            <PointsBadge points={way.points} />
          </li>
        ))}
      </ul>
      <div className="mt-2 border-t pt-3 lg:hidden">
        <h3 className="text-sm font-medium">How points work</h3>
        <HowList lines={how} />
      </div>
      <details className="group mt-2 border-t pt-1 max-lg:hidden">
        <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden">
          How points work
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <HowList lines={how} />
      </details>
    </Tile>
  );
}
