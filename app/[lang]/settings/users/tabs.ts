import type { TabId } from "@/lib/auth/page-tabs";

export type UsersTab = TabId<"users">;

export type RolesLens = "access" | "work";

export type RolesView = {
  scope: "all" | (string & {});
  lens: RolesLens;
  profile: { memberId: string; profileId: string | null } | null;
};

type Param = string | string[] | undefined;

export type RolesViewParams = { role?: Param; show?: Param; profile?: Param };

const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

function parseProfile(value: string | undefined): RolesView["profile"] {
  const m = /^([^.\s]+)\.([^.\s]+)$/.exec(value ?? "");
  if (!m) return null;
  return { memberId: m[1], profileId: m[2] === "none" ? null : m[2] };
}

export function parseRolesView(
  params: RolesViewParams,
  { canSeeStaffWork, roleIds, tab }: { canSeeStaffWork: boolean; roleIds: readonly string[]; tab: UsersTab },
): RolesView {
  const role = first(params.role);
  const scope = role && roleIds.includes(role) ? role : "all";
  const lens: RolesLens = canSeeStaffWork && tab === "roles" && first(params.show) === "work" ? "work" : "access";
  return { scope, lens, profile: lens === "work" ? parseProfile(first(params.profile)) : null };
}

export function rolesViewQuery(view: Pick<RolesView, "scope" | "lens">): Record<string, string | null> {
  return {
    role: view.scope === "all" ? null : view.scope,
    show: view.lens === "work" ? "work" : null,
    profile: null,
  };
}
