import { readFileSync } from "node:fs";
import { join } from "node:path";
import { permissionEntry, type PagePermission, type Permission } from "@/lib/auth/permissions";
import { permissionRows, type PermissionRow } from "@/lib/auth/page-tabs";

export const VIEW_EDIT_MIGRATION = "supabase/migrations/20261221160000_view_edit_keys.sql";

export const LEFT_AS_STORED: readonly Permission[] = ["customers-edit", "customer-fittings", "customer-import", "categories"];
export const NEVER_GRANTED: readonly Permission[] = ["users-staff-work"];
export const NEWER_THAN_MIGRATION: readonly Permission[] = [];
export const HOLDERS_ALSO_GET: Partial<Record<PagePermission, readonly PagePermission[]>> = { inventory: ["configure"] };

const ROWS = permissionRows();

export const PAGES: readonly PagePermission[] = ROWS.filter((r) => r.depth === 0 && permissionEntry(r.key).href).map(
  (r) => r.key as PagePermission,
);

const ticks = (r: PermissionRow) => [r.view, r.edit].filter((k): k is Permission => !!k);

const below = (key: Permission): Permission[] =>
  ROWS.filter((r) => r.depth > 0 && r.parent === key).flatMap((r) => [...ticks(r), ...below(r.key)]);

const ownGrant = (page: PagePermission): Permission[] => {
  const edit = ROWS.find((r) => r.depth === 0 && r.key === page)?.edit;
  return [...(edit ? [edit] : []), ...below(page)];
};

export type Grant = ReadonlyMap<string, readonly string[]>;

export function viewEditGrant(): Grant {
  const skip = new Set<Permission>([...LEFT_AS_STORED, ...NEVER_GRANTED, ...NEWER_THAN_MIGRATION]);
  const grant = new Map<string, string[]>();
  for (const page of PAGES) {
    const also = HOLDERS_ALSO_GET[page] ?? [];
    const keys = [...ownGrant(page), ...also.flatMap((p) => [p, ...ownGrant(p)])].filter((k) => !skip.has(k));
    if (keys.length) grant.set(page, [...new Set(keys)].sort());
  }
  return grant;
}

export function migrationGrant(sql = readFileSync(join(process.cwd(), VIEW_EDIT_MIGRATION), "utf8")): Grant {
  const code = sql.replace(/--.*$/gm, "");
  return new Map(
    [...code.matchAll(/\('([a-z.-]+)',\s*array\[([^\]]*)\]\)/g)].map(([, holds, adds]) => [
      holds,
      [...adds.matchAll(/'([a-z.-]+)'/g)].map((m) => m[1]),
    ]),
  );
}

export function withMigrationGrant<K extends string>(keys: Iterable<K>, grant: Grant = migrationGrant()): Set<string> {
  const held = [...keys];
  return new Set<string>([...held, ...held.flatMap((k) => grant.get(k) ?? [])]);
}
