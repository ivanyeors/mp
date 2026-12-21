import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import { ADMIN_PERMISSIONS, type Permission } from "@/lib/auth/permissions";

const h = vi.hoisted(() => ({
  ctx: null as null | { memberId: string; isOwner: boolean; grantsAll: boolean; permissions: ReadonlySet<string> },
  listRoles: vi.fn(),
  listMembers: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/auth/admin", () => ({ requireAdminPage: async () => h.ctx }));
vi.mock("@/lib/auth/members", () => ({ listMembers: h.listMembers, listRoles: h.listRoles }));
vi.mock("@/lib/staff/admin", () => ({ listStaffProfiles: async () => [] }));
vi.mock("@/lib/telegram/operators", () => ({ listTelegramLinks: async () => [] }));

const { default: UsersPermissionsPage } = await import("../page");

const ROLES: RoleRow[] = [
  { id: "r-owner", key: "owner", name: "Owner", description: null, is_system: true, grants_all: true, permissions: [], memberCount: 1 },
  { id: "r-desk", key: "desk", name: "Front desk", description: null, is_system: false, grants_all: false, permissions: ["users", "orders"], memberCount: 1 },
];
const MEMBERS: MemberRow[] = [
  { id: "m1", email: "owner@x.test", roleId: "r-owner", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
  { id: "m2", email: "desk@x.test", roleId: "r-desk", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
];

beforeEach(() => {
  h.listRoles.mockReset().mockResolvedValue(ROLES);
  h.listMembers.mockReset().mockResolvedValue(MEMBERS);
});

async function open(permissions: readonly Permission[], query: Record<string, string> = {}, owner = false) {
  h.ctx = { memberId: owner ? "m1" : "m2", isOwner: owner, grantsAll: owner, permissions: new Set(permissions) };
  const el = (await UsersPermissionsPage({
    params: Promise.resolve({ lang: "en-sg" }),
    searchParams: Promise.resolve(query),
  })) as ReactElement<{ initialTab: string }>;
  const html = renderToString(el).replaceAll("<!-- -->", "");
  const tabs = [...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map((m) => m[1]);
  return { el, html, tabs };
}

describe("Users & permissions page: in-page tabs come from the registry", () => {
  it("a custom role with users but not users-roles gets no Roles tab, and never loads roles", async () => {
    const { tabs, el } = await open(["users"]);
    expect(tabs).toEqual(["Members", "Staff profiles", "Telegram"]);
    expect(el.props.initialTab).toBe("members");
    expect(h.listRoles).not.toHaveBeenCalled();
    expect(h.listMembers).toHaveBeenCalled();
  });

  it("?tab=roles without users-roles lands on Members", async () => {
    const { el, html } = await open(["users", "users-edit"], { tab: "roles" });
    expect(el.props.initialTab).toBe("members");
    expect(html).not.toContain("View opens a page");
    expect(h.listRoles).not.toHaveBeenCalled();
  });

  it("with users-roles the Roles tab shows, ?tab=roles opens it, and roles load", async () => {
    const { tabs, el, html } = await open(["users", "users-roles"], { tab: "roles" });
    expect(tabs).toEqual(["Members", "Staff profiles", "Roles", "Telegram"]);
    expect(el.props.initialTab).toBe("roles");
    expect(h.listRoles).toHaveBeenCalledTimes(1);
    expect(html).toContain("You can see what each role can do, but not change it.");
  });

  it("the Owner gets every tab, the Roles tab can be edited, and it opens on All roles", async () => {
    const { tabs, el, html } = await open(ADMIN_PERMISSIONS, { tab: "roles" }, true);
    expect(tabs).toEqual(["Members", "Staff profiles", "Roles", "Telegram"]);
    expect(el.props.initialTab).toBe("roles");
    expect(h.listRoles).toHaveBeenCalledTimes(1);
    expect(html).toContain("All roles");
    expect(html).toContain("New role");
    expect(html).not.toContain("You can see what each role can do, but not change it.");
  });

  it("an unknown tab lands on Members", async () => {
    const { el } = await open(ADMIN_PERMISSIONS, { tab: "nope" }, true);
    expect(el.props.initialTab).toBe("members");
  });
});
