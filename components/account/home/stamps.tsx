import { Moon, ShieldCheck, Sparkles, Stamp as StampIcon, Users, WashingMachine, type LucideIcon } from "lucide-react";
import type { Stamp } from "@/lib/account-home/pillow-year";
import { cn } from "@/lib/utils";
import { Tile, TileHeading } from "./tile";

const ICONS: Record<string, LucideIcon> = {
  named: Users,
  "sleep-week": Moon,
  "fresh-weeks": Sparkles,
  "whole-wash": WashingMachine,
  checkup: ShieldCheck,
};

export function StampsTile({ stamps }: { stamps: readonly Stamp[] }) {
  const collected = stamps.filter((s) => s.collected).length;
  return (
    <Tile name="stamps" aria-labelledby="home-stamps-title">
      <TileHeading
        icon={StampIcon}
        id="home-stamps-title"
        aside={<span className="text-xs text-muted-foreground">{`${collected} of ${stamps.length} · just for fun`}</span>}
      >
        Stamps
      </TileHeading>
      <ul className="mt-4 grid grid-cols-5 gap-1.5">
        {stamps.map((stamp) => {
          const Icon = ICONS[stamp.key] ?? StampIcon;
          return (
            <li
              key={stamp.key}
              data-stamp={stamp.key}
              data-collected={stamp.collected}
              className={cn("flex flex-col items-center gap-1.5 text-center text-xs leading-tight", stamp.collected ? "font-medium" : "text-muted-foreground")}
            >
              <span
                className={cn(
                  "flex size-11 items-center justify-center rounded-full",
                  stamp.collected ? "bg-blue-600 text-white shadow-[0_0_0_3px_rgba(59,130,246,0.2)]" : "border border-dashed text-muted-foreground",
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span>
                {stamp.label}
                {stamp.collected ? null : <span className="sr-only">, not yet</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </Tile>
  );
}
