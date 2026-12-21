import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import { visibleTabs } from "@/lib/auth/page-tabs";
import { ADMIN_PERMISSIONS } from "@/lib/auth/permissions";
import { directoryRoles } from "@/lib/auth/role-summary";
import type { RolesView } from "../tabs";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { UsersClient } = await import("../users-client");

const role = (id: string, key: string, name: string, permissions: string[], system = false): RoleRow => ({
  id,
  key,
  name,
  description: null,
  is_system: system,
  grants_all: system,
  permissions,
  memberCount: 0,
});

const roles = [
  role("r-owner", "owner", "Owner", [], true),
  role("r-admin", "admin", "Admin", [], true),
  role("r-fulfilment", "fulfilment", "Fulfilment", ["orders", "returns", "results"]),
];

const members: MemberRow[] = [
  { id: "m1", email: "sg@mpillow.com", roleId: "r-owner", status: "active", isActive: true, createdAt: "2026-06-21T00:00:00Z", lastSignInAt: "2026-10-03T00:00:00Z", inviteSentAt: null },
  { id: "m2", email: "new@x.test", roleId: "r-fulfilment", status: "invited", isActive: true, createdAt: "2026-10-04T00:00:00Z", lastSignInAt: null, inviteSentAt: "2026-10-04T00:00:00Z" },
];

const actor = { memberId: "m1", isOwner: true, grantsAll: true, permissions: [...ADMIN_PERMISSIONS] };
const serverRoles = directoryRoles({ ...actor, permissions: new Set(ADMIN_PERMISSIONS) }, roles);
const ALL_TABS = visibleTabs("users", ADMIN_PERMISSIONS).map(({ id, label }) => ({ id, label }));
const ALL_ROLES: RolesView = { scope: "all", lens: "access", profile: null };
const text = (el: ReactElement) => renderToString(el).replaceAll("<!-- -->", "");

function render(tab: "members" | "roles" | "profiles" | "telegram", more: Partial<Parameters<typeof UsersClient>[0]> = {}) {
  return text(
    <UsersClient
      initialTab={tab}
      tabs={ALL_TABS}
      actor={actor}
      canEdit
      canEditRoles
      canSeeStaffWork
      initialRolesView={ALL_ROLES}
      initialMembers={members}
      initialRoles={serverRoles}
      initialProfiles={[
        { id: "p1", name: "Kai Lin", memberId: "m1", memberEmail: "sg@mpillow.com", archivedAt: null, createdAt: "", updatedAt: "" },
        { id: "p2", name: "Old", memberId: "m1", memberEmail: "sg@mpillow.com", archivedAt: "2026-10-01", createdAt: "", updatedAt: "" },
      ]}
      initialTelegram={[]}
      {...more}
    />,
  );
}

describe("Users & permissions render", () => {
  it.each(["members", "roles", "profiles", "telegram"] as const)("renders the %s tab", (tab) => {
    const html = render(tab);
    expect(html).toContain("Users &amp; permissions");
    if (tab === "members") {
      expect(html).toContain("sg@mpillow.com");
      expect(html).toContain("Invited");
    }
    if (tab === "members") expect(html).toContain("1 profile");
    if (tab === "profiles") {
      expect(html).toContain("Kai Lin");
      expect(html).not.toContain(">Old<");
    }
    if (tab === "roles") {
      expect(html).toContain("Fulfilment");
      expect(html).toContain("Page Builder");
      expect(html).toContain("Reply to Google reviews");
    }
  });

  it("Roles opens on All roles with Compare under Access, Staff work beside it unloaded, and no lens strip without users-staff-work", () => {
    const html = render("roles");
    expect(html).toContain("All roles");
    expect(html).toContain("3 roles · 2 Members · 1 Staff profile");
    expect(html).toContain("Compare what each role can open and change.");
    expect(html).toContain("New role");
    expect(html).toMatch(/aria-selected="true"[^>]*>Access</);
    expect(html).toContain(">Staff work<");
    expect(html).not.toContain("Which Staff profiles worked on which Results");
    const without = render("roles", { canSeeStaffWork: false });
    expect(without).toContain("Compare what each role can open and change.");
    expect(without).not.toContain(">Access<");
    expect(without).not.toContain(">Staff work<");
  });

  it("a viewer without users-roles-edit gets no New role and read-only marks", () => {
    const html = render("roles", { canEditRoles: false, initialRolesView: { ...ALL_ROLES, scope: "r-fulfilment" } });
    expect(html).not.toContain("New role");
    expect(html).not.toContain("Edit details");
    expect(html).toContain("You can see what each role can do, but not change it.");
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain('role="switch"');
  });

  it("a built-in role shows the built-in banner and locked marks, with nothing to change", () => {
    const html = render("roles", { initialRolesView: { ...ALL_ROLES, scope: "r-owner" } });
    expect(html).toContain("Owner is built in and always has every page, including ones added later. Nothing here can be changed.");
    expect(html).toContain("Built in: always every page");
    expect(html).not.toContain("Edit details");
    expect(html).not.toContain('role="checkbox"');
  });

  it("the tab strip is the tabs it is given", () => {
    const html = render("members", { tabs: ALL_TABS.filter((t) => t.id !== "roles") });
    const tabs = [...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(tabs).toEqual(["Members", "Staff profiles", "Telegram"]);
  });
});
