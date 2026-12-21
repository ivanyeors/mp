import { permissionRows, registryTabFor, type PermissionRow } from "@/lib/auth/page-tabs";
import {
  ADMIN_PERMISSIONS,
  isPermission,
  permissionEntry,
  type Permission,
  type PermissionGroup,
} from "@/lib/auth/permissions";
import { canEditRole, type PolicyActor } from "@/lib/auth/role-policy";
import type { RoleRow } from "@/lib/auth/members";

export type AccessRow = PermissionRow & {
  readonly path: string;
  readonly isNew: boolean;
  readonly follows?: Permission;
};

export type AccessGroup = {
  readonly group: PermissionGroup;
  readonly single: boolean;
  readonly rows: readonly AccessRow[];
};

const NEW_ROWS: ReadonlySet<Permission> = new Set<Permission>(["users-staff-work"]);

function buildRows(): AccessRow[] {
  const rows = permissionRows();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const pathOf = (r: PermissionRow): string => {
    const parent = r.parent ? byKey.get(r.parent) : undefined;
    return parent ? `${pathOf(parent)} › ${r.label}` : r.label;
  };
  return rows.map((r) => {
    const tab = registryTabFor(r.key)?.tab;
    const follows = r.editOnly && tab && !tab.key ? r.parent : undefined;
    return { ...r, path: pathOf(r), isNew: NEW_ROWS.has(r.key), ...(follows ? { follows } : {}) };
  });
}

export const ACCESS_ROWS: readonly AccessRow[] = buildRows();

export const ACCESS_GROUPS: readonly AccessGroup[] = ACCESS_ROWS.reduce<AccessGroup[]>((groups, row) => {
  const last = groups.at(-1);
  if (last?.group === row.group) (last.rows as AccessRow[]).push(row);
  else groups.push({ group: row.group, single: permissionEntry(row.key).surface === "telegram", rows: [row] });
  return groups;
}, []);

const ROW_BY_KEY = new Map(ACCESS_ROWS.map((r) => [r.key, r]));
const PAGE_ROW_BY_EDIT = new Map(ACCESS_ROWS.flatMap((r) => (r.view && r.edit ? [[r.edit, r] as const] : [])));
const TICKS: readonly Permission[] = ACCESS_ROWS.flatMap((r) => [r.view, r.edit].filter((k): k is Permission => !!k));

export function rowOf(key: Permission): AccessRow | undefined {
  return ROW_BY_KEY.get(key);
}

export function keyLabel(key: Permission): string {
  const own = ROW_BY_KEY.get(key);
  if (own) return own.path;
  const page = PAGE_ROW_BY_EDIT.get(key);
  return page ? `${page.path}: make changes` : permissionEntry(key).label;
}

export function rowChanges(
  before: ReadonlySet<Permission>,
  after: ReadonlySet<Permission>,
): { added: Permission[]; removed: Permission[] } {
  return {
    added: TICKS.filter((k) => after.has(k) && !before.has(k)),
    removed: TICKS.filter((k) => before.has(k) && !after.has(k)),
  };
}

export function rowChanged(row: AccessRow, before: ReadonlySet<Permission>, after: ReadonlySet<Permission>): boolean {
  return [row.view, row.edit].some((k) => !!k && before.has(k) !== after.has(k));
}

export function heldBy(role: Pick<RoleRow, "grants_all" | "permissions">): Set<Permission> {
  return new Set(role.grants_all ? ADMIN_PERMISSIONS : role.permissions.filter(isPermission));
}

export type RoleMode =
  | { readonly kind: "built-in" }
  | { readonly kind: "read-only" }
  | { readonly kind: "beyond"; readonly reason: string }
  | { readonly kind: "editable" };

export function roleMode(actor: PolicyActor, role: RoleRow, canEditRoles: boolean): RoleMode {
  if (role.grants_all || role.is_system) return { kind: "built-in" };
  if (!canEditRoles) return { kind: "read-only" };
  const decision = canEditRole(actor, role, role.permissions.filter(isPermission));
  return decision.ok ? { kind: "editable" } : { kind: "beyond", reason: decision.error };
}

export type Side = "view" | "edit";

export type CellKind = "checkbox" | "locked" | "denied" | "mark" | "follows" | "none";

export type AccessCell = { readonly kind: CellKind; readonly key: Permission | null; readonly on: boolean };

const NONE: AccessCell = { kind: "none", key: null, on: false };

export function cellOf(
  mode: RoleMode,
  actor: PolicyActor,
  current: ReadonlySet<Permission>,
  row: AccessRow,
  side: Side,
): AccessCell {
  const key = row[side];
  if (!key) return side === "view" && row.follows ? { kind: "follows", key: row.follows, on: current.has(row.follows) } : NONE;
  const on = current.has(key);
  if (mode.kind === "built-in") return { kind: "locked", key, on: true };
  if (mode.kind !== "editable") return { kind: "mark", key, on };
  if (!actor.grantsAll && !actor.permissions.has(key)) return { kind: "denied", key, on };
  return { kind: "checkbox", key, on };
}

export type AccessColumn = { readonly mode: RoleMode; readonly current: ReadonlySet<Permission> };

export function rowDenied(actor: PolicyActor, columns: readonly AccessColumn[], row: AccessRow): boolean {
  return columns.some((c) => (["view", "edit"] as const).some((s) => cellOf(c.mode, actor, c.current, row, s).kind === "denied"));
}

export function lockedRows(actor: PolicyActor, columns: readonly AccessColumn[]): number {
  return ACCESS_ROWS.filter((r) => rowDenied(actor, columns, r)).length;
}

const PAGE_ROWS = ACCESS_ROWS.filter((r) => r.depth === 0 && permissionEntry(r.key).surface === "admin-panel");

export function pageCounts(held: ReadonlySet<Permission>): { opens: number; changes: number } {
  return {
    opens: PAGE_ROWS.filter((r) => !!r.view && held.has(r.view)).length,
    changes: PAGE_ROWS.filter((r) => !!r.edit && held.has(r.edit)).length,
  };
}

export function rowDiffers(row: AccessRow, sets: readonly ReadonlySet<Permission>[]): boolean {
  const sig = (s: ReadonlySet<Permission>) => `${!!row.view && s.has(row.view)}|${!!row.edit && s.has(row.edit)}`;
  return new Set(sets.map(sig)).size > 1;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
