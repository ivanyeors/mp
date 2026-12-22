"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";

import type { FillingItem } from "@/components/configurator/staff-assist-panel";
import { onEscapeBeforeDialogs, takeKeys } from "@/components/spatial/picker-keys";
import { SunburstMenu } from "@/components/ui/sunburst-menu";
import { fillingItemsToSunburst, fillingsOnly, isNeckPiece } from "@/lib/spatial-fillings/filling-groups";

export const MADE_OF_QUESTION = "Which filling is this one made of?";

const NECK_RING = ["fam:neck"];

export function FillingPicker({
  items,
  changing,
  onPick,
  onClose,
  ariaLabel,
  size,
  ringWidth,
  holeRadius,
  largeLabels,
}: {
  items: FillingItem[];
  changing?: number;
  onPick: (itemId: number, madeOfItemId: number | null) => void;
  onClose: () => void;
  ariaLabel: string;
  size: number;
  ringWidth: number;
  holeRadius: number;
  largeLabels?: boolean;
}) {
  const [neck, setNeck] = useState<number | null>(changing ?? null);
  const [path, setPath] = useState<string[]>([]);
  const asking = neck !== null;
  const everything = useMemo(() => fillingItemsToSunburst(items), [items]);
  const fillings = useMemo(() => fillingsOnly(items), [items]);
  const fillingTree = useMemo(() => fillingItemsToSunburst(fillings), [fillings]);

  const stepBack = () => {
    if (path.length > 0) setPath(path.slice(0, -1));
    else if (asking && changing === undefined) {
      setNeck(null);
      setPath(NECK_RING);
    } else onClose();
  };

  const select = (itemId: number): void | false => {
    if (asking) {
      if (!fillings.some((i) => i.id === itemId)) return false;
      onPick(neck, itemId);
      return;
    }
    const item = items.find((i) => i.id === itemId);
    if (item && isNeckPiece(item)) {
      setNeck(itemId);
      setPath([]);
      return false;
    }
    onPick(itemId, null);
  };

  return (
    <div ref={takeKeys} data-filling-picker={asking ? "made-of" : "piece"}>
      <div ref={() => onEscapeBeforeDialogs(stepBack)} className="contents">
        <SunburstMenu
          open
          root={asking ? fillingTree : everything}
          path={path}
          onPathChange={setPath}
          onStepBack={stepBack}
          canStepBack={path.length > 0 || (asking && changing === undefined)}
          heading={asking ? MADE_OF_QUESTION : undefined}
          display="text"
          size={size}
          ringWidth={ringWidth}
          holeRadius={holeRadius}
          largeLabels={largeLabels}
          centerIcon={Plus}
          ariaLabel={asking ? MADE_OF_QUESTION : ariaLabel}
          onOpenChange={(o) => {
            if (!o) onClose();
          }}
          onSelect={(leaf) => select(Number(leaf.id))}
        />
      </div>
    </div>
  );
}
