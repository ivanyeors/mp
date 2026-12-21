import type { RoleRow } from "@/lib/auth/members";
import { visibleTabs } from "@/lib/auth/page-tabs";
import { permissionsForRoleRow, type Permission } from "@/lib/auth/permissions";
import { roleAnswers, type PolicyActor, type RoleAnswers } from "@/lib/auth/role-policy";
import { TELEGRAM_ACTIONS, type TelegramAction } from "@/lib/telegram/roles";

export type RoleSummary = RoleAnswers & {
  readonly id: string;
  readonly name: string;
  readonly grants_all: boolean;
  readonly telegramActions: TelegramAction[];
};

export type DirectoryRole = RoleSummary | (RoleSummary & RoleRow);

export function hasGrants(role: DirectoryRole): role is RoleSummary & RoleRow {
  return "permissions" in role;
}

export function seesRoleGrants(permissions: Iterable<Permission>): boolean {
  return visibleTabs("users", permissions).some((t) => t.id === "roles");
}

export function summarizeRole(actor: PolicyActor, role: RoleRow): RoleSummary {
  const granted = permissionsForRoleRow(role);
  return {
    id: role.id,
    name: role.name,
    grants_all: role.grants_all,
    ...roleAnswers(actor, role),
    telegramActions: TELEGRAM_ACTIONS.filter((a) => granted.has(a)),
  };
}

export function directoryRoles(actor: PolicyActor, roles: readonly RoleRow[]): DirectoryRole[] {
  const withGrants = seesRoleGrants(actor.permissions);
  return roles.map((role) => (withGrants ? { ...role, ...summarizeRole(actor, role) } : summarizeRole(actor, role)));
}
