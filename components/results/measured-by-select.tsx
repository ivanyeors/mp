"use client";

import { Fragment } from "react";
import { Select, SelectContent, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { staffGroupsOf, type MeasuringStaff } from "@/lib/results/measured-by";

export function MeasuredBySelect({
  id,
  value,
  staff,
  disabled,
  invalid,
  onChange,
  className,
}: {
  id?: string;
  value: string;
  staff: ReadonlyArray<MeasuringStaff>;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (value: string) => void;
  className?: string;
}) {
  const groups = staffGroupsOf(staff);
  const archived = value.startsWith("staff:")
    ? staff.find((s) => `staff:${s.id}` === value && s.archivedAt)
    : undefined;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        id={id}
        aria-label="Measured by"
        disabled={disabled}
        aria-invalid={invalid || undefined}
        className={className}
      >
        <SelectValue placeholder="Who measured?" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="by_user">by user</SelectItem>
        {groups.map((group) => (
          <Fragment key={group.key}>
            {groups.length > 1 && group.label ? <SelectGroupLabel>{group.label}</SelectGroupLabel> : null}
            {group.profiles.map((s) => (
              <SelectItem key={s.id} value={`staff:${s.id}`} textValue={s.name}>
                {s.name}
              </SelectItem>
            ))}
          </Fragment>
        ))}
        {archived ? (
          <SelectItem value={value} disabled>
            {archived.name} (archived)
          </SelectItem>
        ) : null}
      </SelectContent>
    </Select>
  );
}
