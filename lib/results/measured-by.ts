export type MeasuredByRow = {
  measured_by_type?: string | null;
  measured_by_staff_id?: string | null;
};

export type MeasuredBy = { type: "by_user" } | { type: "staff"; staffId: string };

export type MeasuringStaff = {
  id: string;
  name: string;
  memberId?: string;
  memberEmail?: string | null;
  archivedAt?: string | null;
};

export type StaffGroup = { key: string; label: string | null; profiles: MeasuringStaff[] };

export function hasMeasuredBy(row: MeasuredByRow): boolean {
  if (row.measured_by_type === "by_user") return true;
  return row.measured_by_type === "staff" && Boolean(row.measured_by_staff_id);
}

export function measuredByValue(row: MeasuredByRow): string {
  if (row.measured_by_type === "staff" && row.measured_by_staff_id) return `staff:${row.measured_by_staff_id}`;
  if (row.measured_by_type === "by_user") return "by_user";
  return "";
}

export function parseMeasuredBy(value: string): MeasuredBy | null {
  if (value === "by_user") return { type: "by_user" };
  if (value.startsWith("staff:") && value.length > "staff:".length) {
    return { type: "staff", staffId: value.slice("staff:".length) };
  }
  return null;
}

export function measuredByColumns(by: MeasuredBy): Required<MeasuredByRow> {
  return {
    measured_by_type: by.type,
    measured_by_staff_id: by.type === "staff" ? by.staffId : null,
  };
}

export function staffGroupsOf(staff: ReadonlyArray<MeasuringStaff>): StaffGroup[] {
  const groups = new Map<string, { label: string | null; profiles: MeasuringStaff[] }>();
  for (const s of staff) {
    if (s.archivedAt) continue;
    const key = s.memberId ?? "";
    const group = groups.get(key) ?? { label: s.memberEmail ?? null, profiles: [] };
    group.profiles.push(s);
    groups.set(key, group);
  }
  return [...groups.entries()]
    .map(([key, g]) => ({ key, ...g }))
    .sort((a, b) => (a.label ?? a.profiles[0]!.name).localeCompare(b.label ?? b.profiles[0]!.name));
}

export type MeasuredByField = { editable: true } | { editable: false; text: string; note: string };

export function measuredByField(row: MeasuredByRow, staff: ReadonlyArray<MeasuringStaff> | null): MeasuredByField {
  if (!staff) {
    const text =
      row.measured_by_type === "by_user" ? "by user" : hasMeasuredBy(row) ? "A staff member" : "Nobody chosen";
    return { editable: false, text, note: "The staff list did not load, so this cannot be changed here. Reload the page to try again." };
  }
  if (row.measured_by_type === "staff" && row.measured_by_staff_id && !staff.some((s) => s.id === row.measured_by_staff_id)) {
    return {
      editable: false,
      text: "A staff profile that no longer exists",
      note: "Kept as recorded, so it cannot be changed here.",
    };
  }
  return { editable: true };
}
