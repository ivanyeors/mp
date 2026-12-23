"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function RmaStatusFilter({ status, options }: { status: string; options: { value: string; label: string }[] }) {
  return (
    <Select name="status" defaultValue={status}>
      <SelectTrigger id="status" className="w-full min-w-0 sm:w-52">
        <SelectValue />
      </SelectTrigger>
      <SelectContent sheetTitle="Status">
        <SelectItem value="">All statuses</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
