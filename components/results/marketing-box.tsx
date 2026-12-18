"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { MARKETING_BOX_LABEL } from "@/lib/marketing-consent/state";

export function MarketingBox({ checked, onCheckedChange }: { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-start gap-2.5 rounded-md border p-3">
      <Checkbox checked={checked} onCheckedChange={(v) => onCheckedChange(v === true)} className="mt-0.5" />
      <span className="space-y-0.5">
        <span className="block text-sm">The customer agrees: &ldquo;{MARKETING_BOX_LABEL}&rdquo;</span>
        <span className="block text-xs text-muted-foreground">
          Only subscribes someone who hasn&apos;t chosen yet. Never someone who unsubscribed.
        </span>
      </span>
    </label>
  );
}
