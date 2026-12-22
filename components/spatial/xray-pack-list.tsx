"use client";

import { useMemo } from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PlacedPieceLabel } from "@/components/spatial/filling-not-chosen";
import { removeFilling } from "@/lib/configurator/staff-assist";
import { flattenToPackList, type AnyPlacement } from "@/lib/spatial-fillings/core";
import { fillingLabel, placedPieceName, placedPieceText, type FillingItemLike } from "@/lib/spatial-fillings/filling-groups";

export function XrayPackList<T extends AnyPlacement>({
  placements,
  onPlacementsChange,
  items,
  className,
  markNotChosen = Boolean(onPlacementsChange),
}: {
  placements: T[];
  onPlacementsChange?: (next: T[]) => void;
  items: Array<FillingItemLike & { label?: string }>;
  className?: string;
  markNotChosen?: boolean;
}) {
  const lines = useMemo(() => flattenToPackList(placements), [placements]);
  const editable = Boolean(onPlacementsChange);

  return (
    <Table className={className}>
      <TableHeader>
        <TableRow>
          <TableHead>Filling</TableHead>
          <TableHead>Count</TableHead>
          {editable && (
            <TableHead className="w-0">
              <span className="sr-only">Remove</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((line) => {
          const piece = placedPieceName(
            items,
            { itemId: line.item_id, madeOfItemId: line.made_of_item_id },
            { labelOf: (item) => item.label ?? fillingLabel(item), markNotChosen },
          );
          const label = placedPieceText(piece);
          return (
            <TableRow key={`${line.item_id}/${line.made_of_item_id ?? ""}`}>
              <TableCell className="font-medium"><PlacedPieceLabel piece={piece} /></TableCell>
              <TableCell className="tabular-nums">{line.count}</TableCell>
              {editable && (
                <TableCell className="py-0 text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Remove all ${label} from the pack list`}
                    title={`Remove all ${label}`}
                    onClick={() => onPlacementsChange?.(removeFilling(placements, line.item_id, line.made_of_item_id ?? null))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </TableCell>
              )}
            </TableRow>
          );
        })}
        {lines.length === 0 && (
          <TableRow>
            <TableCell colSpan={editable ? 3 : 2} className="text-sm text-muted-foreground">
              No pieces placed yet.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
