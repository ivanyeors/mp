"use client";

import { useState } from "react";
import { Check } from "lucide-react";

import type { FillingItem } from "@/components/configurator/staff-assist-panel";
import { FillingPicker } from "@/components/spatial/filling-picker";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { setMadeOf, unansweredNecks, type PieceRef } from "@/lib/configurator/staff-assist";
import type { PillowPlacement } from "@/lib/spatial-fillings/core";
import { fillingLabel } from "@/lib/spatial-fillings/filling-groups";
import { cn } from "@/lib/utils";

const keyOf = (ref: PieceRef) => `${ref.section}/${ref.subSection}/${ref.slot}`;

export function NeckFillingAnswers({
  placements,
  onPlacementsChange,
  items,
  className,
}: {
  placements: PillowPlacement[];
  onPlacementsChange?: (next: PillowPlacement[]) => void;
  items: FillingItem[] | undefined;
  className?: string;
}) {
  const [choosing, setChoosing] = useState<string | null>(null);
  const isMobile = useIsMobile();
  if (!items || !onPlacementsChange) return null;
  const necks = unansweredNecks(placements, items);
  if (necks.length === 0) return null;
  const asked = necks.find((n) => keyOf(n.ref) === choosing);
  const answer = (ref: PieceRef, madeOfItemId: number) => {
    setChoosing(null);
    onPlacementsChange(setMadeOf(placements, ref, madeOfItemId));
  };

  return (
    <section
      aria-label="Neck supports to answer"
      className={cn("relative rounded-lg border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-left text-foreground", className)}
      data-neck-filling-answers
    >
      <h3 className="text-sm font-medium">Which filling is each neck support made of?</h3>
      <ul className="divide-y divide-amber-500/30">
        {necks.map(({ ref, name, where, suggested }) => {
          const piece = `${name}, ${where}`;
          return (
            <li key={keyOf(ref)} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
              <span className="min-w-0 flex-1 basis-48 text-sm">
                <span className="font-medium">{name}</span> <span className="text-muted-foreground">{where}</span>
                <span className="block text-xs text-amber-800 dark:text-amber-300">
                  {suggested ? `${fillingLabel(suggested)} suggested` : "Filling not chosen"}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                {suggested && (
                  <Button
                    type="button"
                    size="sm"
                    className="max-md:h-11"
                    aria-label={`Use ${fillingLabel(suggested)} for ${piece}`}
                    onClick={() => answer(ref, suggested.id)}
                  >
                    <Check aria-hidden />
                    Use {fillingLabel(suggested)}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="max-md:h-11"
                  aria-label={`${suggested ? "Choose another" : "Choose"} filling for ${piece}`}
                  onClick={() => setChoosing(keyOf(ref))}
                >
                  {suggested ? "Choose another" : "Choose filling"}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      {asked && (
        <div className="absolute top-1/2 left-1/2 z-40 w-full -translate-x-1/2 -translate-y-1/2 md:w-60">
          <FillingPicker
            key={keyOf(asked.ref)}
            items={items}
            changing={asked.itemId}
            ariaLabel={`Choose the filling of ${asked.name}, ${asked.where}`}
            onPick={(_, madeOfItemId) => {
              if (madeOfItemId !== null) answer(asked.ref, madeOfItemId);
            }}
            onClose={() => setChoosing(null)}
            size={isMobile ? 280 : 220}
            ringWidth={isMobile ? 48 : 40}
            holeRadius={isMobile ? 26 : 18}
          />
        </div>
      )}
    </section>
  );
}

export function NeckFillingReason({ reason, className }: { reason: string | null; className?: string }) {
  if (!reason) return null;
  return (
    <p className={cn("text-sm text-amber-800 dark:text-amber-300", className)} role="status" data-neck-filling-reason>
      {reason}
    </p>
  );
}
