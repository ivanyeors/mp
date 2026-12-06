"use client";

import type { KeyboardEvent, MouseEvent } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

export type SelectProps = {
  selected: ReadonlySet<string>;
  onToggle: (id: string, range: boolean) => void;
};

const keepTextUnselected = (event: MouseEvent) => {
  if (event.shiftKey) event.preventDefault();
};

export function openOrToggle(
  id: string,
  selecting: boolean,
  onOpen: (id: string) => void,
  onToggle: (id: string, range: boolean) => void,
) {
  return {
    onMouseDown: keepTextUnselected,
    onClick: (event: MouseEvent) => (selecting ? onToggle(id, event.shiftKey) : onOpen(id)),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== " ") return;
      event.preventDefault();
      onToggle(id, event.shiftKey);
    },
    onKeyUp: (event: KeyboardEvent) => {
      if (event.key === " ") event.preventDefault();
    },
  };
}

export function SelectCheckbox({
  label,
  checked,
  onToggle,
  className,
}: {
  label: string;
  checked: boolean | "indeterminate";
  onToggle: (range: boolean) => void;
  className?: string;
}) {
  return (
    <Checkbox
      checked={checked}
      aria-label={label}
      onMouseDown={keepTextUnselected}
      onClick={(event) => {
        event.preventDefault();
        onToggle(event.shiftKey);
      }}
      className={cn("size-5 rounded-md bg-background/90 shadow-sm dark:bg-background/80", className)}
    />
  );
}
