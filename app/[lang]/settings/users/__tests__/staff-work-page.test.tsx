// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { settle } from "@/components/block-editor/__tests__/dom";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import { ADMIN_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import type { StaffWorkSummary } from "@/lib/staff/work";

const h = vi.hoisted(() => ({
  ctx: null as null | { memberId: string; isOwner: boolean; grantsAll: boolean; permissions: ReadonlySet<string> },
  staffWorkSummary: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/auth/admin", () => ({ requireAdminPage: async () => h.ctx, assertAdmin: async () => h.ctx }));
vi.mock("@/lib/auth/members", () => ({ listMembers: async () => MEMBERS, listRoles: async () => ROLES }));
vi.mock("@/lib/staff/admin", () => ({ listStaffProfiles: async () => [] }));
vi.mock("@/lib/telegram/operators", () => ({ listTelegramLinks: async () => [] }));
vi.mock("@/lib/staff/work", async (original) => ({
  ...(await original<typeof import("@/lib/staff/work")>()),
  staffWorkSummary: h.staffWorkSummary,
}));

const { default: UsersPermissionsPage } = await import("../page");

const ROLES: RoleRow[] = [
  { id: "r-owner", key: "owner", name: "Owner", description: null, is_system: true, grants_all: true, permissions: [], memberCount: 1 },
  { id: "r-desk", key: "desk", name: "Front desk", description: null, is_system: false, grants_all: false, permissions: ["users", "orders"], memberCount: 1 },
];
const MEMBERS: MemberRow[] = [
  { id: "m1", email: "owner@x.test", roleId: "r-owner", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
  { id: "m2", email: "desk@x.test", roleId: "r-desk", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
];

const SUMMARY: StaffWorkSummary = {
  range: { from: "2026-11-22", to: "2026-12-21" },
  recordedSince: null,
  totals: { results: 3, profilesActive: 1, measuredByStaff: 1, measuredByCustomer: 0, built: 2, nobodyChosen: 0 },
  logins: [
    {
      memberId: "m2",
      email: "desk@x.test",
      roleId: "r-desk",
      roleName: "Front desk",
      shared: false,
      deactivated: false,
      profiles: [
        { profileId: "p-amy", name: "Amy Sample", archived: false, results: 3, counts: { measured: 1, built: 2, payment: 0, other: 0 }, latestAt: null },
      ],
    },
  ],
};

const ROLES_AND_RESULTS: Permission[] = ["users", "users-roles", "results"];

async function open(permissions: readonly Permission[], query: Record<string, string>, owner = false) {
  h.ctx = { memberId: owner ? "m1" : "m2", isOwner: owner, grantsAll: owner, permissions: new Set(permissions) };
  const el = (await UsersPermissionsPage({
    params: Promise.resolve({ lang: "en-sg" }),
    searchParams: Promise.resolve(query),
  })) as ReactElement<{ canSeeStaffWork: boolean; initialStaffWork: StaffWorkSummary | null }>;
  const html = renderToString(el).replaceAll("<!-- -->", "");
  const tabs = [...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map((m) => m[1]);
  return { el, html, tabs };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T04:00:00.000Z") });
  h.staffWorkSummary.mockReset().mockResolvedValue(SUMMARY);
});

let root: Root | null = null;

async function mount(el: ReactElement, query: Record<string, string>) {
  window.history.replaceState(null, "", `/en-sg/settings/users?${new URLSearchParams(query)}`);
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(el));
  await settle();
}

async function openTab(name: string) {
  const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === name)!;
  await act(async () => tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
  await settle();
}

const params = () => Object.fromEntries(new URL(window.location.href).searchParams);

const selected = (name: string) =>
  [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent === name)?.getAttribute("aria-selected");

afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("Users & permissions page: Staff work is loaded on the server only for users-staff-work", () => {
  it("a custom role with users, users-roles and results but not users-staff-work: never loaded, nothing passed, no lens, ?show=work falls back to Access", async () => {
    const { el, html, tabs } = await open(ROLES_AND_RESULTS, { tab: "roles", show: "work" });
    expect(h.staffWorkSummary).not.toHaveBeenCalled();
    expect(el.props.canSeeStaffWork).toBe(false);
    expect(el.props.initialStaffWork).toBeNull();
    expect(tabs).toEqual(["Members", "Staff profiles", "Roles", "Telegram"]);
    expect(html).toContain("You can see what each role can do, but not change it.");
    expect(html).not.toContain("Which Staff profiles worked on which Results");
    expect(html).not.toContain("Amy Sample");
  });

  it("the Owner on ?tab=roles&show=work gets the last 30 days for All roles, rendered on the server", async () => {
    const { el, html, tabs } = await open(ADMIN_PERMISSIONS, { tab: "roles", show: "work" }, true);
    expect(h.staffWorkSummary).toHaveBeenCalledTimes(1);
    expect(h.staffWorkSummary).toHaveBeenCalledWith({ range: { from: "2026-11-22", to: "2026-12-21" }, scope: "all" });
    expect(el.props.initialStaffWork).toBe(SUMMARY);
    expect(tabs).toEqual(["Members", "Staff profiles", "Roles", "Telegram", "Access", "Staff work"]);
    expect(html).toMatch(/role="tab" aria-selected="true"[^>]*>Staff work</);
    expect(html).toContain("Which Staff profiles worked on which Results");
    expect(html).toContain("Amy Sample");
    expect(html).toContain("Staff work from 22 Nov 2026 to 21 Dec 2026");
  });

  it("a role in the URL narrows the load to that role", async () => {
    await open(ADMIN_PERMISSIONS, { tab: "roles", show: "work", role: "r-desk" }, true);
    expect(h.staffWorkSummary).toHaveBeenCalledWith({ range: { from: "2026-11-22", to: "2026-12-21" }, scope: "r-desk" });
  });

  it("a custom role holding users-staff-work gets it too", async () => {
    const { el } = await open([...ROLES_AND_RESULTS, "users-staff-work"], { tab: "roles", show: "work" });
    expect(h.staffWorkSummary).toHaveBeenCalledTimes(1);
    expect(el.props.initialStaffWork).toBe(SUMMARY);
  });

  it("on Access, or on another tab, nothing is loaded until the Staff work lens is opened", async () => {
    const roles = await open(ADMIN_PERMISSIONS, { tab: "roles" }, true);
    expect(roles.tabs).toEqual(["Members", "Staff profiles", "Roles", "Telegram", "Access", "Staff work"]);
    const members = await open(ADMIN_PERMISSIONS, { show: "work" }, true);
    expect(h.staffWorkSummary).not.toHaveBeenCalled();
    expect(roles.el.props.initialStaffWork).toBeNull();
    expect(members.el.props.initialStaffWork).toBeNull();
  });

  it.each<Record<string, string>>([{ show: "work" }, { tab: "members", show: "work" }])(
    "%o then clicking Roles opens on Access, with a URL that says so, and Staff work loads when it is opened",
    async (query) => {
      const { el } = await open(ADMIN_PERMISSIONS, query, true);
      await mount(el, query);
      await openTab("Roles");
      expect(selected("Roles")).toBe("true");
      expect(selected("Access")).toBe("true");
      expect(params()).toEqual({ tab: "roles" });
      expect(document.body.textContent).not.toContain("Couldn't load Staff work.");
      expect(document.body.textContent).toContain("Compare what each role can open and change.");
      expect(h.staffWorkSummary).not.toHaveBeenCalled();

      await openTab("Staff work");
      expect(h.staffWorkSummary).toHaveBeenCalledTimes(1);
      expect(h.staffWorkSummary).toHaveBeenCalledWith({ range: { from: "2026-11-22", to: "2026-12-21" }, scope: "all" });
      expect(document.body.textContent).toContain("Amy Sample");
      expect(document.body.textContent).not.toContain("Couldn't load Staff work.");
      expect(params()).toEqual({ tab: "roles", show: "work" });
    },
  );

  it("leaving Roles and coming back shows the same role and lens, and the URL says them again", async () => {
    const query = { tab: "roles", role: "r-desk", show: "work" };
    const { el } = await open(ADMIN_PERMISSIONS, query, true);
    await mount(el, query);
    expect(selected("Staff work")).toBe("true");

    await openTab("Members");
    expect(params()).toEqual({ tab: "members" });
    await openTab("Roles");
    expect(selected("Staff work")).toBe("true");
    expect(document.body.textContent).toContain("Amy Sample");
    expect(params()).toEqual(query);

    await openTab("Access");
    expect(params()).toEqual({ tab: "roles", role: "r-desk" });
    await openTab("Telegram");
    expect(params()).toEqual({ tab: "telegram" });
    await openTab("Roles");
    expect(selected("Access")).toBe("true");
    expect(params()).toEqual({ tab: "roles", role: "r-desk" });
  });

  it("a failed load renders the error with Try again, not an empty panel", async () => {
    h.staffWorkSummary.mockRejectedValueOnce(new Error("database down"));
    const { el, html } = await open(ADMIN_PERMISSIONS, { tab: "roles", show: "work" }, true);
    expect(el.props.initialStaffWork).toBeNull();
    expect(html).toContain("Couldn&#x27;t load Staff work.");
    expect(html).toContain("Try again");
  });
});
