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
  { id: "r-help", key: "help", name: "Helpdesk", description: "Answers people", is_system: false, grants_all: false, permissions: ["users", "telegram.social-inbox-reply"], memberCount: 1 },
];
const MEMBERS: MemberRow[] = [
  { id: "m1", email: "owner@x.test", roleId: "r-owner", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
  { id: "m2", email: "desk@x.test", roleId: "r-desk", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
  { id: "m3", email: "help@x.test", roleId: "r-help", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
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
  })) as ReactElement<{ initialTab: string; canEdit: boolean; initialRoles?: Record<string, unknown>[] }>;
  const html = renderToString(el).replaceAll("<!-- -->", "");
  const tabs = [...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map((m) => m[1]);
  return { el, html, tabs };
}

describe("Users & permissions page: in-page tabs come from the registry", () => {
  it("a custom role with users but not users-roles gets no Roles tab, and no role's permissions", async () => {
    const { tabs, el } = await open(["users"]);
    expect(tabs).toEqual(["Members", "Staff profiles", "Telegram"]);
    expect(el.props.initialTab).toBe("members");
    expect(el.props.initialRoles!.length).toBe(3);
    for (const r of el.props.initialRoles!) expect(Object.keys(r)).not.toContain("permissions");
    expect(h.listMembers).toHaveBeenCalled();
  });

  it("without users-roles, each role still comes with its name and the server's answers", async () => {
    const { el } = await open(["users", "users-edit", "telegram.social-inbox-reply"]);
    const byId = new Map(el.props.initialRoles!.map((r) => [r.id, r]));
    expect(byId.get("r-help")).toEqual({
      id: "r-help",
      key: "help",
      name: "Helpdesk",
      grants_all: false,
      assign: { ok: true },
      holder: { ok: true },
      telegramActions: ["telegram.social-inbox-reply"],
    });
    expect(byId.get("r-desk")).toMatchObject({
      name: "Front desk",
      assign: { ok: false, error: "You can't give a role with pages you don't have." },
    });
    expect(byId.get("r-owner")).toMatchObject({ holder: { ok: false, error: "Only an Owner can change an Owner." } });
  });

  it("without users-roles, Members works on first render: no row locked for a missing role, roles to invite with", async () => {
    const { html } = await open(["users", "users-edit", "telegram.social-inbox-reply"]);
    expect(html).not.toContain("That Member&#x27;s role no longer exists.");
    expect(html).toContain("Only an Owner can change an Owner.");
    expect(html).toContain("You can&#x27;t change your own role or deactivate yourself.");
    const helpRow = html.slice(html.indexOf("help@x.test"), html.indexOf("</tr>", html.indexOf("help@x.test")));
    expect(helpRow).toContain("Helpdesk");
    expect(helpRow).not.toMatch(/disabled=""/);
  });

  it("?tab=roles without users-roles lands on Members", async () => {
    const { el, html } = await open(["users", "users-edit"], { tab: "roles" });
    expect(el.props.initialTab).toBe("members");
    expect(html).not.toContain("View opens a page");
  });

  it("with users-roles the Roles tab shows, ?tab=roles opens it, and roles load", async () => {
    const { tabs, el, html } = await open(["users", "users-roles"], { tab: "roles" });
    expect(tabs).toEqual(["Members", "Staff profiles", "Roles", "Telegram"]);
    expect(el.props.initialTab).toBe("roles");
    expect(h.listRoles).toHaveBeenCalledTimes(1);
    expect(el.props.initialRoles!.find((r) => r.id === "r-desk")!.permissions).toEqual(["users", "orders"]);
    expect(html).toContain("You can see what each role can do, but not change it.");
  });

  it("the Owner gets every tab, the Roles tab can be edited, and it opens on All roles", async () => {
    const { tabs, el, html } = await open(ADMIN_PERMISSIONS, { tab: "roles" }, true);
    expect(tabs).toEqual(["Members", "Staff profiles", "Roles", "Telegram", "Access", "Staff work"]);
    expect(el.props.initialTab).toBe("roles");
    expect(h.listRoles).toHaveBeenCalledTimes(1);
    expect(html).toContain("All roles");
    expect(html).toContain("New role");
    expect(html).not.toContain("You can see what each role can do, but not change it.");
  });

  it("users without users-edit renders Members read-only; users-edit gets Invite", async () => {
    const viewer = await open(["users"]);
    expect(viewer.el.props.canEdit).toBe(false);
    expect(viewer.html).toContain("desk@x.test");
    expect(viewer.html).not.toContain("Invite member");
    expect(viewer.html).not.toContain("Deactivate");
    const editor = await open(["users", "users-edit"]);
    expect(editor.el.props.canEdit).toBe(true);
    expect(editor.html).toContain("Invite member");
  });

  it("an unknown tab lands on Members", async () => {
    const { el } = await open(ADMIN_PERMISSIONS, { tab: "nope" }, true);
    expect(el.props.initialTab).toBe("members");
  });
});
