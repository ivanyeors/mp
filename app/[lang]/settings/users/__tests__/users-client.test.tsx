// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { choose, click, press, settle, typeField } from "@/components/block-editor/__tests__/dom";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import { visibleTabs } from "@/lib/auth/page-tabs";
import { ADMIN_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import { directoryRoles } from "@/lib/auth/role-summary";
import { TELEGRAM_ACTIONS } from "@/lib/telegram/roles";
import type { TelegramLinkRow } from "@/lib/telegram/operators";
import type { StaffWorkSummary } from "@/lib/staff/work";

const work = vi.hoisted(() => ({ loadStaffWorkSummary: vi.fn(), loadStaffWorkResults: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../staff-work-actions", () => work);

const { UsersClient } = await import("../users-client");

const role = (id: string, name: string, permissions: string[], system = false): RoleRow => ({
  id,
  key: system ? name.toLowerCase() : id,
  name,
  description: null,
  is_system: system,
  grants_all: system,
  permissions,
  memberCount: 0,
});

const OWNER_ROLE = role("r-owner", "Owner", [], true);
const DESK = role("r-desk", "Desk", ["orders"]);
const SPARE = role("r-spare", "Spare", ["orders"]);
const NIGHT = role("r-night", "Night shift", []);
const LATE = role("r-late", "Late shift", []);
const BASE = [OWNER_ROLE, DESK, SPARE];

const MEMBERS: MemberRow[] = [
  { id: "m1", email: "owner@x.test", roleId: "r-owner", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
  { id: "m2", email: "desk@x.test", roleId: "r-desk", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
];

type Actor = { memberId: string; isOwner: boolean; grantsAll: boolean; permissions: Permission[] };
const OWNER: Actor = { memberId: "m1", isOwner: true, grantsAll: true, permissions: [...ADMIN_PERMISSIONS] };
const asPolicy = (a: Actor) => ({ ...a, permissions: new Set(a.permissions) });
const wire = (a: Actor, rows: RoleRow[]) => JSON.parse(JSON.stringify(directoryRoles(asPolicy(a), rows)));

const SOCIAL_STATUS = {
  meta: {
    connected: true,
    pageId: "pg1",
    instagramId: null,
    humanAgent: false,
    setup: { ok: true, page: { id: "pg1", name: "Mpillow" }, instagram: null, problems: [], notes: [] },
    webhookUrl: "https://example.test/api/social-inbox/meta/webhook",
  },
  tiktok: { appConfigured: true, connected: false, accountName: null, accessExpiresAt: null, refreshExpiresAt: null, lastError: null },
};

const LINK: TelegramLinkRow = {
  id: "l1",
  staff_profile_id: "p2",
  actions: ["telegram.shop-review-reply"],
  is_active: true,
  telegram_user_id: 42,
  telegram_username: "dee",
  linked_at: "2026-06-01T00:00:00Z",
  link_code_expires_at: null,
  created_by: null,
  created_at: "2026-06-01T00:00:00Z",
  updated_at: "2026-06-01T00:00:00Z",
};

let root: Root | null = null;
let directoryReplies: ((rows: RoleRow[]) => void)[];

function mount({
  actor = OWNER,
  roles = BASE,
  tab = "roles",
  scope = "all",
  telegram = [],
  members = MEMBERS,
  staffWork,
}: {
  actor?: Actor;
  roles?: RoleRow[];
  tab?: "members" | "profiles" | "roles" | "telegram";
  scope?: string;
  telegram?: TelegramLinkRow[];
  members?: MemberRow[];
  staffWork?: StaffWorkSummary;
} = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <UsersClient
        initialTab={tab}
        tabs={visibleTabs("users", actor.permissions).map(({ id, label }) => ({ id, label }))}
        actor={actor}
        canEdit={actor.permissions.includes("users-edit")}
        canEditRoles={actor.permissions.includes("users-roles-edit")}
        canSeeStaffWork={!!staffWork}
        initialRolesView={{ scope, lens: staffWork ? "work" : "access", profile: null }}
        initialStaffWork={staffWork ?? null}
        initialMembers={members}
        initialRoles={wire(actor, roles)}
        initialProfiles={[
          { id: "p2", name: "Dee", memberId: "m2", memberEmail: "desk@x.test", archivedAt: null, createdAt: "", updatedAt: "" },
        ]}
        initialTelegram={telegram}
      />,
    ),
  );
}

beforeEach(() => {
  directoryReplies = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
      if (url === "/api/admin/users" && method === "GET") {
        return new Promise((resolve) => {
          directoryReplies.push((rows) => resolve(reply({ ok: true, members: MEMBERS, roles: wire(OWNER, rows) })));
        });
      }
      if (url === "/api/social-inbox/status") return reply(SOCIAL_STATUS);
      if (url === "/api/admin/roles" && method === "POST") {
        const name = JSON.parse(String(init!.body)).name;
        return reply({ ok: true, role: [NIGHT, LATE].find((r) => r.name === name) });
      }
      return reply({ ok: true });
    }),
  );
  window.history.replaceState(null, "", "/en-sg/settings/users?tab=roles");
});

afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const buttonText = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text) ?? null;

async function openTab(name: string) {
  const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === name)!;
  await act(async () => tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
}

async function rolesOfferedFor(email: string): Promise<string[]> {
  const row = [...document.querySelectorAll("tr")].find((r) => r.textContent?.includes(email))!;
  const trigger = row.querySelector<HTMLElement>('[aria-haspopup="menu"]')!;
  await settle();
  await act(async () => trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  const names = [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.querySelector("span span")?.textContent ?? "");
  press("Escape");
  await settle();
  return names;
}

async function createRole(name: string) {
  await click(buttonText("New role")!);
  typeField(document.querySelector<HTMLInputElement>("#new-role-name")!, name);
  await click(buttonText("Create role")!);
  await settle();
}

describe("Members and Invite follow the server's roles after a Roles-tab change", () => {
  it("a role created on the Roles tab is offered on Members once the refetch lands", async () => {
    mount();
    await createRole("Night shift");
    expect(directoryReplies).toHaveLength(1);
    await openTab("Members");
    expect(await rolesOfferedFor("desk@x.test")).not.toContain("Night shift");
    await act(async () => directoryReplies[0]([...BASE, NIGHT]));
    await settle();
    expect(await rolesOfferedFor("desk@x.test")).toContain("Night shift");
    await click(buttonText("Invite member")!);
    await choose(document.querySelector<HTMLElement>("#invite-role")!, "Night shift");
    expect(document.querySelector("#invite-role")!.textContent).toContain("Night shift");
  });

  it("a deleted role is no longer offered once the refetch lands", async () => {
    mount({ scope: "r-spare" });
    await choose(document.querySelector<HTMLButtonElement>('[aria-label="More for Spare"]')!, "Delete role…");
    await click(buttonText("Delete role")!);
    await settle();
    expect(directoryReplies).toHaveLength(1);
    await act(async () => directoryReplies[0]([OWNER_ROLE, DESK]));
    await settle();
    await openTab("Members");
    const offered = await rolesOfferedFor("desk@x.test");
    expect(offered).toEqual(["Owner", "Desk"]);
  });

  it("an older reply that lands after a newer one is ignored", async () => {
    mount();
    await createRole("Night shift");
    await createRole("Late shift");
    expect(directoryReplies).toHaveLength(2);
    await act(async () => directoryReplies[1]([...BASE, NIGHT, LATE]));
    await settle();
    await act(async () => directoryReplies[0]([...BASE, NIGHT]));
    await settle();
    await openTab("Members");
    expect(await rolesOfferedFor("desk@x.test")).toEqual(expect.arrayContaining(["Night shift", "Late shift"]));
  });
});

describe("the role in view on Roles is deleted elsewhere", () => {
  const INVITED: MemberRow = {
    id: "m3",
    email: "new@x.test",
    roleId: "r-desk",
    status: "invited",
    isActive: true,
    createdAt: "2026-06-01T00:00:00Z",
    lastSignInAt: null,
    inviteSentAt: null,
  };
  const workOf = (results: number, roleId: string, roleName: string): StaffWorkSummary => ({
    range: { from: "2026-11-22", to: "2026-12-21" },
    recordedSince: null,
    totals: { results, profilesActive: 1, measuredByStaff: results, measuredByCustomer: 0, built: 0, nobodyChosen: 0 },
    logins: [
      {
        memberId: "m2",
        email: "desk@x.test",
        roleId,
        roleName,
        shared: false,
        deactivated: false,
        profiles: [
          {
            profileId: "p2",
            name: "Dee",
            archived: false,
            results,
            counts: { measured: results, built: 0, payment: 0, other: 0 },
            latestAt: "2026-12-20T00:00:00.000Z",
          },
        ],
      },
    ],
  });
  const rolesPanel = () => document.querySelector('nav[aria-label="Roles"]')!.closest('[role="tabpanel"]')!;

  it("after Members reloads the directory without it, Roles comes back on All roles, loaded for All roles, with no role in the URL", async () => {
    work.loadStaffWorkSummary.mockReset().mockResolvedValue(workOf(9, "r-desk", "Desk"));
    vi.stubGlobal("confirm", () => true);
    window.history.replaceState(null, "", "/en-sg/settings/users?tab=roles&role=r-spare&show=work");
    mount({ scope: "r-spare", staffWork: workOf(2, "r-spare", "Spare"), members: [...MEMBERS, INVITED] });
    expect(rolesPanel().querySelector("h2")!.textContent).toBe("Spare");
    expect(rolesPanel().textContent).toContain("Results worked on2");

    await openTab("Members");
    expect(window.location.search).toBe("?tab=members");
    await click(buttonText("Revoke")!);
    await settle();
    expect(directoryReplies).toHaveLength(1);
    await act(async () => directoryReplies[0]([OWNER_ROLE, DESK]));
    await settle();
    expect(window.location.search).toBe("?tab=members");
    expect(work.loadStaffWorkSummary).toHaveBeenCalledTimes(1);
    expect(work.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-11-22", to: "2026-12-21", scope: "all" });

    await openTab("Roles");
    const url = new URL(window.location.href);
    expect(url.searchParams.get("tab")).toBe("roles");
    expect(url.searchParams.has("role")).toBe(false);
    expect(url.searchParams.get("show")).toBe("work");
    expect(rolesPanel().querySelector("h2")!.textContent).toBe("All roles");
    expect(rolesPanel().textContent).toContain("Results worked on9");
    expect(rolesPanel().textContent).not.toContain("Results worked on2");
  });
});

describe("Telegram reads the server's telegramActions", () => {
  it("an action the role isn't allowed is disabled with its reason; an allowed one is not", () => {
    const actor: Actor = { memberId: "m9", isOwner: false, grantsAll: false, permissions: ["users", "users-edit", ...TELEGRAM_ACTIONS] };
    const roles = [OWNER_ROLE, { ...DESK, permissions: ["telegram.shop-review-reply"] }];
    const link: TelegramLinkRow = {
      id: "l1",
      staff_profile_id: "p2",
      actions: [],
      is_active: true,
      telegram_user_id: 42,
      telegram_username: "dee",
      linked_at: "2026-06-01T00:00:00Z",
      link_code_expires_at: null,
      created_by: null,
      created_at: "2026-06-01T00:00:00Z",
      updated_at: "2026-06-01T00:00:00Z",
    };
    mount({ actor, roles, tab: "telegram", telegram: [link] });
    expect(wire(actor, roles).every((r: object) => !("permissions" in r))).toBe(true);
    const labelOf = (text: string) => [...document.querySelectorAll("label")].find((l) => l.textContent === text)!;
    const denied = labelOf("Reply to Google reviews");
    expect(denied.title).toBe("desk@x.test's role (Desk) doesn't include this. Change it on Roles.");
    expect(denied.querySelector<HTMLButtonElement>('[role="checkbox"]')!.disabled).toBe(true);
    const allowed = labelOf("Reply to shop reviews");
    expect(allowed.title).toBe("");
    expect(allowed.querySelector<HTMLButtonElement>('[role="checkbox"]')!.disabled).toBe(false);
  });
});

describe("Users & permissions without users-edit", () => {
  const VIEWER: Actor = { memberId: "m9", isOwner: false, grantsAll: false, permissions: ["users", ...TELEGRAM_ACTIONS] };
  const EDITOR: Actor = { ...VIEWER, permissions: ["users", "users-edit", ...TELEGRAM_ACTIONS] };
  const WRITES = /^(Invite member|Deactivate|Reactivate|Resend|Revoke|Rename|Archive|Restore|Add profile|Send preview|New code|Unlink|Turn off|Turn on|Remove|Connect webhooks|Reconnect webhooks|Connect TikTok|Reconnect TikTok)$/;
  const writeButtons = () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].map((b) => b.textContent?.trim() ?? "").filter((t) => WRITES.test(t));
  const posts = () =>
    (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method);
  const tickBoxes = () => [...document.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] [role="checkbox"]')];
  const selectTriggers = () => [...document.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] [aria-haspopup="menu"]')];

  it("Members: no Invite, no Deactivate, and role pickers are disabled", async () => {
    mount({ actor: VIEWER, tab: "members" });
    await settle();
    expect(document.body.textContent).toContain("desk@x.test");
    expect(writeButtons()).toEqual([]);
    expect(selectTriggers().length).toBeGreaterThan(0);
    expect(selectTriggers().every((t) => t.disabled)).toBe(true);
  });

  it("Profiles: the profiles show, with nothing to rename, move, archive or add", async () => {
    mount({ actor: VIEWER, tab: "profiles" });
    await settle();
    expect(document.body.textContent).toContain("Dee");
    expect(writeButtons()).toEqual([]);
    expect(document.body.textContent).not.toContain("Move to…");
  });

  it("Telegram: links show, ticks are disabled and there is no linking, preview or Connect", async () => {
    mount({ actor: VIEWER, tab: "telegram", telegram: [LINK] });
    await settle();
    expect(document.body.textContent).toContain("Dee");
    expect(document.body.textContent).toContain("Facebook Messenger");
    expect(document.body.textContent).not.toContain("Link a staff profile");
    expect(writeButtons()).toEqual([]);
    expect(tickBoxes().length).toBe(TELEGRAM_ACTIONS.length);
    expect(tickBoxes().every((b) => b.disabled)).toBe(true);
    for (const box of tickBoxes()) await click(box);
    expect(posts()).toEqual([]);
  });

  it("with users-edit, the same tabs offer every change", async () => {
    mount({ actor: EDITOR, tab: "telegram", telegram: [LINK] });
    await settle();
    expect(document.body.textContent).toContain("Link a staff profile");
    expect(writeButtons()).toEqual(
      expect.arrayContaining(["Send preview", "New code", "Unlink", "Turn off", "Remove", "Reconnect webhooks", "Connect TikTok"]),
    );
    expect(tickBoxes().some((b) => !b.disabled)).toBe(true);
    await openTab("Members");
    expect(writeButtons()).toEqual(expect.arrayContaining(["Invite member", "Deactivate"]));
    await openTab("Staff profiles");
    expect(writeButtons()).toEqual(expect.arrayContaining(["Rename", "Archive", "Add profile"]));
  });
});
