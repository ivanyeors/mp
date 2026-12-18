"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

import type { SingleSelectOption } from "@/lib/configurator/answer-options";

export {
  AGE_GROUP_OPTIONS,
  BED_FIRMNESS_OPTIONS,
  BLOOD_PRESSURE_OPTIONS,
  GENDER_OPTIONS,
  type SingleSelectOption,
} from "@/lib/configurator/answer-options";

export function SingleSelectOptionRows({
  options,
  value,
  onChange,
  invalid = false,
  error,
  labelledBy,
}: {
  options: SingleSelectOption[];
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  error?: string;
  labelledBy?: string;
}) {
  return (
    <div className="space-y-2" role="radiogroup" aria-invalid={invalid || undefined} aria-labelledby={labelledBy}>
      {options.map((opt) => {
        const isSelected = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onChange(opt.value)}
            className={cn(
              "w-full flex items-center justify-between rounded-lg border-2 p-3 transition-all",
              "hover:border-primary/50",
              isSelected ? "border-primary bg-primary/5" : "border-border",
              invalid && !isSelected && "border-destructive",
            )}
          >
            <p className="font-medium text-sm text-left">{opt.label}</p>
            {isSelected && <Check className="size-4 text-primary shrink-0" />}
          </button>
        );
      })}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
