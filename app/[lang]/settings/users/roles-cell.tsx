"use client";

import { Check, Lock } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Permission } from "@/lib/auth/permissions";
import { rowOf, type AccessCell, type AccessRow, type Side } from "./roles-access";

export const DENIED_REASON = "Your role doesn't have this page.";
export const BUILT_IN_REASON = "Built in: always every page";

export const sideName = (side: Side, single: boolean) => (single ? "Allowed" : side === "view" ? "View" : "Edit");

export function deniedId(scope: string, row: AccessRow) {
  return `denied-${scope}-${row.key.replace(/[^a-z0-9-]/gi, "-")}`;
}

export function AccessCellView({
  cell,
  row,
  side,
  single = false,
  reasonScope,
  roleName,
  control = "box",
  busy = false,
  onToggle,
}: {
  cell: AccessCell;
  row: AccessRow;
  side: Side;
  single?: boolean;
  reasonScope: string;
  roleName: string;
  control?: "box" | "switch";
  busy?: boolean;
  onToggle: (key: Permission, on: boolean) => void;
}) {
  const name = sideName(side, single);
  if (cell.kind === "none" || !cell.key) return null;
  const key = cell.key;

  if (cell.kind === "checkbox" || cell.kind === "denied") {
    const label = `${roleName}: ${row.path}, ${name}`;
    const disabled = cell.kind === "denied" || busy;
    const describedBy = cell.kind === "denied" ? deniedId(reasonScope, row) : undefined;
    return control === "switch" ? (
      <Switch
        aria-label={label}
        aria-describedby={describedBy}
        checked={cell.on}
        disabled={disabled}
        onCheckedChange={(on) => onToggle(key, on)}
      />
    ) : (
      <Checkbox
        aria-label={label}
        aria-describedby={describedBy}
        checked={cell.on}
        disabled={disabled}
        onCheckedChange={(v) => onToggle(key, v === true)}
      />
    );
  }

  if (cell.kind === "locked") {
    return (
      <span className="inline-flex items-center gap-0.5 text-muted-foreground">
        <Lock className="size-3" aria-hidden />
        <Check className="size-4" aria-hidden />
        <span className="sr-only">
          {name}: yes. {BUILT_IN_REASON}
        </span>
      </span>
    );
  }

  const follows = cell.kind === "follows";
  return (
    <span className={cn("inline-flex items-center text-sm", follows || !cell.on ? "text-muted-foreground" : "text-foreground")}>
      {cell.on ? <Check className={cn("size-4", follows && "opacity-60")} aria-hidden /> : <span aria-hidden>—</span>}
      <span className="sr-only">
        {name}: {cell.on ? "yes" : "no"}
        {follows ? `. Comes with ${rowOf(key)?.label ?? "its page"}.` : ""}
      </span>
    </span>
  );
}

export function DeniedTip({ scope, row }: { scope: string; row: AccessRow }) {
  return (
    <>
      <Popover>
        <PopoverTrigger
          aria-label={`Why ${row.label} is locked`}
          className="relative inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground outline-none after:absolute after:-inset-2.5 after:content-[''] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:bg-press"
        >
          <Lock className="size-3.5" aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 text-sm">
          {DENIED_REASON}
        </PopoverContent>
      </Popover>
      <span id={deniedId(scope, row)} className="sr-only">
        {DENIED_REASON}
      </span>
    </>
  );
}
