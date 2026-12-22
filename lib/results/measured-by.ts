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

export type FinishedRow = MeasuredByRow & { is_final?: boolean | null; status?: string | null };

export function resultFinished(row: Pick<FinishedRow, "is_final" | "status">): boolean {
  return Boolean(row.is_final) || row.status != null;
}

export const STAFF_ONLY_ONCE_FINISHED =
  "This Result was submitted or finished by Staff, so who measured can only move between Staff profiles: switching between Staff and the customer would change the measurement fee.";

export const OWNER_OR_ADMIN_ONCE_FINISHED =
  "This Result was submitted or finished by Staff, so only an Owner or Admin can change which Staff profile measured it.";

const measuredByKind = (row: MeasuredByRow): MeasuredBy["type"] => (row.measured_by_type === "staff" ? "staff" : "by_user");

export type MeasuredByChange = "none" | "profile" | "type";

export function measuredByChange(row: MeasuredByRow, next: MeasuredBy): MeasuredByChange {
  if (measuredByKind(row) !== next.type) return "type";
  return next.type === "staff" && next.staffId !== (row.measured_by_staff_id ?? null) ? "profile" : "none";
}

export async function finishedMeasuredByRefusal(
  row: FinishedRow,
  next: MeasuredBy,
  ownerOrAdmin: () => Promise<boolean>,
): Promise<{ status: 400 | 403; error: string } | null> {
  if (!resultFinished(row)) return null;
  const change = measuredByChange(row, next);
  if (change === "type") return { status: 400, error: STAFF_ONLY_ONCE_FINISHED };
  if (change === "none" || (await ownerOrAdmin())) return null;
  return { status: 403, error: OWNER_OR_ADMIN_ONCE_FINISHED };
}

export type MeasuredByAsk = "any" | "customer" | "owner_or_admin";

export function measuredByAsk(row: FinishedRow): MeasuredByAsk {
  if (!resultFinished(row)) return "any";
  return measuredByKind(row) === "by_user" ? "customer" : "owner_or_admin";
}

export function measuredByAnswer(row: FinishedRow, picked: MeasuredBy): MeasuredBy | null {
  const ask = measuredByAsk(row);
  if (ask === "any") return picked;
  return ask === "customer" ? { type: "by_user" } : null;
}

export type MeasuredByLock = { locked: boolean; staffOnly: boolean; note: string | null };

export function measuredByLock(row: FinishedRow, ownerOrAdmin: boolean): MeasuredByLock {
  if (!resultFinished(row)) return { locked: false, staffOnly: false, note: null };
  if (!ownerOrAdmin) {
    const note = row.is_final ? "Sent to the group, so it stays as sent." : "Finished by Staff, so only an Owner or Admin can change who measured.";
    return { locked: true, staffOnly: false, note };
  }
  if (measuredByKind(row) === "staff") {
    return {
      locked: false,
      staffOnly: true,
      note: `${row.is_final ? "Submitted" : "Finished by Staff"}, so only another Staff profile can be picked: switching to the customer would change the measurement fee.`,
    };
  }
  return {
    locked: true,
    staffOnly: false,
    note: "Measured by the customer, so it stays: switching to Staff would add the measurement fee.",
  };
}
