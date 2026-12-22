import { AlertTriangle } from "lucide-react";

import { FILLING_NOT_CHOSEN, type PlacedPieceName } from "@/lib/spatial-fillings/filling-groups";
import { cn } from "@/lib/utils";

export function FillingNotChosen({ className }: { className?: string }) {
  return (
    <span
      className={cn("text-amber-700 dark:text-amber-400", className)}
      data-filling-not-chosen
    >
      <AlertTriangle className="mr-1 inline size-[1em] align-[-0.125em]" aria-hidden />
      {FILLING_NOT_CHOSEN}
    </span>
  );
}

export function PlacedPieceLabel({ piece }: { piece: PlacedPieceName }) {
  if (!piece.notChosen) return piece.name;
  return (
    <>
      {piece.name} · <FillingNotChosen />
    </>
  );
}
