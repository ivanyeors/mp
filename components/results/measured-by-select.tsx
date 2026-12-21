"use client";

import { Fragment } from "react";
import { Select, SelectContent, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  measuredByField,
  measuredByValue,
  staffGroupsOf,
  type MeasuredByRow,
  type MeasuringStaff,
} from "@/lib/results/measured-by";

export function MeasuredBySelect({
  id,
  value,
  staff,
  disabled,
  invalid,
  staffOnly,
  onChange,
  className,
}: {
  id?: string;
  value: string;
  staff: ReadonlyArray<MeasuringStaff>;
  disabled?: boolean;
  invalid?: boolean;
  staffOnly?: boolean;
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
        {staffOnly ? null : <SelectItem value="by_user">by user</SelectItem>}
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

export function MeasuredByField({
  id,
  row,
  staff,
  disabled,
  staffOnly,
  onChange,
}: {
  id: string;
  row: MeasuredByRow;
  staff: ReadonlyArray<MeasuringStaff> | null;
  disabled?: boolean;
  staffOnly?: boolean;
  onChange: (value: string) => void;
}) {
  const field = measuredByField(row, staff);
  if (!field.editable) {
    return (
      <div id={id} className="space-y-1">
        <div className="text-sm">{field.text}</div>
        <p className="text-xs text-muted-foreground">{field.note}</p>
      </div>
    );
  }
  return (
    <MeasuredBySelect
      id={id}
      value={measuredByValue(row)}
      staff={staff ?? []}
      disabled={disabled}
      staffOnly={staffOnly}
      onChange={onChange}
      className="w-full min-w-0"
    />
  );
}
