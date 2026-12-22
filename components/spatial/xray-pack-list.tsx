"use client";

import { useMemo } from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { removeFilling } from "@/lib/configurator/staff-assist";
import { flattenToPackList, type AnyPlacement } from "@/lib/spatial-fillings/core";
import { fillingLabel, pieceLabel, type FillingItemLike } from "@/lib/spatial-fillings/filling-groups";

export function XrayPackList<T extends AnyPlacement>({
  placements,
  onPlacementsChange,
  items,
  className,
}: {
  placements: T[];
  onPlacementsChange?: (next: T[]) => void;
  items: Array<FillingItemLike & { label?: string }>;
  className?: string;
}) {
  const lines = useMemo(() => flattenToPackList(placements), [placements]);
  const labelOf = ({ item_id, made_of_item_id }: (typeof lines)[number]) => {
    const item = items.find((i) => i.id === item_id);
    const madeOf = made_of_item_id == null ? undefined : items.find((i) => i.id === made_of_item_id);
    if (item && madeOf) return pieceLabel(item, madeOf);
    return item ? item.label ?? fillingLabel(item) : `Item #${item_id}`;
  };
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
          const label = labelOf(line);
          return (
            <TableRow key={`${line.item_id}/${line.made_of_item_id ?? ""}`}>
              <TableCell className="font-medium">{label}</TableCell>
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
                    onClick={() => onPlacementsChange?.(removeFilling(placements, line.item_id))}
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
