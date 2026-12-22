import { AlertTriangle } from "lucide-react";

import { FILLING_NOT_CHOSEN, type PlacedPieceName } from "@/lib/spatial-fillings/filling-groups";
import { cn } from "@/lib/utils";

export function FillingNotChosen({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 whitespace-nowrap text-amber-700 dark:text-amber-400", className)}
      data-filling-not-chosen
    >
      <AlertTriangle className="size-[1em] shrink-0" aria-hidden />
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
