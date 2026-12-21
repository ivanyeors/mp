// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { choose, click, settle } from "@/components/block-editor/__tests__/dom";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import { permissionRows } from "@/lib/auth/page-tabs";
import { ADMIN_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import { togglePermission } from "@/lib/auth/permission-matrix";
import type { PolicyActor } from "@/lib/auth/role-policy";
import type { RolesView } from "../tabs";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { RolesTab } = await import("../roles-tab");

const role = (id: string, name: string, permissions: Permission[], system = false): RoleRow => ({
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
const ADMIN_ROLE = role("r-admin", "Admin", [], true);
const DESK = role("r-desk", "Desk", ["orders"]);
const LEAD = role("r-lead", "Lead", ["users", "users-edit", "users-roles", "users-roles-edit"]);
const PRICED = role("r-priced", "Priced", ["orders", "costings"]);
const ROLES = [OWNER_ROLE, ADMIN_ROLE, DESK, LEAD, PRICED];
const MEMBERS: MemberRow[] = [
  { id: "m1", email: "owner@x.test", roleId: "r-owner", status: "active", isActive: true, createdAt: "2026-06-01T00:00:00Z", lastSignInAt: null, inviteSentAt: null },
];

const OWNER: PolicyActor = { memberId: "m1", isOwner: true, grantsAll: true, permissions: new Set(ADMIN_PERMISSIONS) };
const EDITOR: PolicyActor = {
  memberId: "m2",
  isOwner: false,
  grantsAll: false,
  permissions: new Set<Permission>(["users", "users-edit", "users-roles", "users-roles-edit", "orders", "orders-edit"]),
};

let root: Root | null = null;
let fetches: { url: string; method: string; body: { permissions?: string[] } | null }[];
let answer: (url: string, body: { permissions?: string[] } | null) => { status: number; body: unknown };

function mount({
  actor = OWNER,
  scope = "all",
  canEditRoles = true,
  canSeeStaffWork = false,
  staffWork,
}: {
  actor?: PolicyActor;
  scope?: string;
  canEditRoles?: boolean;
  canSeeStaffWork?: boolean;
  staffWork?: (scope: string) => React.ReactNode;
} = {}) {
  const view: RolesView = { scope, lens: "access", profile: null };
  function Harness() {
    const [roles, setRoles] = useState(ROLES);
    return (
      <RolesTab
        actor={actor}
        roles={roles}
        members={MEMBERS}
        profiles={[]}
        canEditRoles={canEditRoles}
        canSeeStaffWork={canSeeStaffWork}
        initialView={view}
        staffWork={staffWork}
        setRoles={setRoles}
        onShowMembers={() => {}}
      />
    );
  }
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));
}

beforeEach(() => {
  toast.success.mockReset();
  toast.error.mockReset();
  toast.info.mockReset();
  fetches = [];
  answer = (url, body) => {
    const id = url.split("/").pop();
    const r = ROLES.find((x) => x.id === id)!;
    return { status: 200, body: { ok: true, role: { ...r, permissions: body?.permissions ?? r.permissions } } };
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      fetches.push({ url, method: init?.method ?? "GET", body });
      const a = answer(url, body);
      return { ok: a.status < 400, status: a.status, json: async () => a.body };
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

const editorRow = (key: string) => document.querySelector<HTMLTableRowElement>(`table tr[data-row="${key}"]`);
const box = (label: string) => document.querySelector<HTMLButtonElement>(`[role="checkbox"][aria-label="${label}"]`);
const checked = (label: string) => box(label)?.getAttribute("aria-checked");
const buttonText = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text) ?? null;
const text = () => document.body.textContent ?? "";

describe("one role's access, rendered from permissionRows()", () => {
  it("View and Edit ticks on rows with an Edit key, one tick on view-only rows, edit-only rows indented with only Edit", () => {
    mount({ scope: "r-desk" });
    for (const row of permissionRows()) {
      const tr = editorRow(row.key);
      expect(tr, row.key).not.toBeNull();
      const ticks = [...tr!.querySelectorAll('[role="checkbox"]')].map((b) => b.getAttribute("aria-label"));
      const path = tr!.querySelector("th")!;
      if (row.group === "Telegram") {
        expect(ticks, row.key).toEqual([expect.stringMatching(/, Allowed$/)]);
      } else if (row.viewOnly) {
        expect(ticks, row.key).toEqual([expect.stringMatching(/, View$/)]);
        expect(tr!.querySelectorAll("td")[1]?.textContent, row.key).toBe("");
      } else if (row.editOnly) {
        expect(ticks, row.key).toEqual([expect.stringMatching(/, Edit$/)]);
        expect(path.querySelector(".border-l"), `${row.key} is indented`).not.toBeNull();
      } else {
        expect(ticks, row.key).toEqual([expect.stringMatching(/, View$/), expect.stringMatching(/, Edit$/)]);
      }
      if (row.depth > 0) expect(path.querySelector(".border-l"), `${row.key} is indented`).not.toBeNull();
      else expect(path.querySelector(".border-l"), `${row.key} is not indented`).toBeNull();
      expect(path.textContent, row.key).toContain(row.unlocks);
    }
    expect(box("Desk: Orders › Refund money, Edit")).not.toBeNull();
    expect(box("Desk: Users & permissions › Roles › Staff work on Results, View")).not.toBeNull();
    expect(editorRow("users-staff-work")!.textContent).toContain("New");
  });

  it.each([
    ["r-owner", "Owner"],
    ["r-admin", "Admin"],
  ])("%s is locked with every tick on", (id, name) => {
    mount({ scope: id });
    expect(text()).toContain(`${name} is built in and always has every page, including ones added later. Nothing here can be changed.`);
    expect(document.querySelectorAll('table [role="checkbox"]')).toHaveLength(0);
    for (const row of permissionRows()) {
      const marks = editorRow(row.key)!.textContent!.match(/: yes\. Built in: always every page/g) ?? [];
      expect(marks.length, row.key).toBe([row.view, row.edit].filter(Boolean).length);
    }
    expect(buttonText("Edit details")).toBeNull();
    expect(document.querySelector(`[aria-label="More for ${name}"]`)).toBeNull();
  });
});

describe("ticking", () => {
  it("ticking Edit ticks View, with the note", async () => {
    mount({ scope: "r-desk" });
    expect(checked("Desk: Results, View")).toBe("false");
    await click(box("Desk: Results, Edit")!);
    expect(toast.info).toHaveBeenCalledWith("Also turned on Results — Results: make changes uses it.");
    expect(checked("Desk: Results, View")).toBe("true");
    expect(checked("Desk: Results, Edit")).toBe("true");
    expect(editorRow("results")!.textContent).toContain("Changed");
  });

  it("unticking View unticks Edit and the page's tab rows, with the note", async () => {
    mount({ scope: "r-lead" });
    const expected = togglePermission(new Set(LEAD.permissions as Permission[]), "users", false);
    await click(box("Lead: Users & permissions, View")!);
    expect(expected.ok && expected.note).toMatch(/^Also turned off .*Users & permissions: make changes.*Roles \(Users & permissions tab\)/);
    expect(toast.info).toHaveBeenCalledWith(expected.ok ? expected.note : "");
    for (const label of [
      "Lead: Users & permissions, View",
      "Lead: Users & permissions, Edit",
      "Lead: Users & permissions › Roles, View",
      "Lead: Users & permissions › Roles, Edit",
    ]) {
      expect(checked(label), label).toBe("false");
    }
  });

  it("a tick for a key the actor lacks is disabled, with the reason reachable", () => {
    mount({ actor: EDITOR, scope: "r-desk" });
    const costings = box("Desk: Costings, View")!;
    expect(costings.disabled).toBe(true);
    const reason = document.getElementById(costings.getAttribute("aria-describedby")!);
    expect(reason?.textContent).toBe("Your role doesn't have this page.");
    expect(document.querySelector('[aria-label="Why Costings is locked"]')).not.toBeNull();
    expect(box("Desk: Orders › Refund money, Edit")!.disabled).toBe(true);
    expect(box("Desk: Orders, Edit")!.disabled).toBe(false);
    expect(text()).toMatch(/You can only give what your own role has\. \d+ rows are locked\./);
    const ids = [...document.querySelectorAll("[id^='denied-']")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of document.querySelectorAll('[role="switch"][disabled]')) {
      expect(document.getElementById(s.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Your role doesn't have this page.");
    }
  });

  it("a role holding pages the actor lacks is all marks, with the policy's words", () => {
    mount({ actor: EDITOR, scope: "r-priced" });
    expect(text()).toContain("You can't edit a role with pages you don't have: Costings.");
    expect(document.querySelectorAll('[role="checkbox"]')).toHaveLength(0);
    expect(buttonText("Edit details")).toBeNull();
  });

  it("without users-roles-edit: marks, no New role, no save bar", () => {
    mount({ scope: "r-desk", canEditRoles: false });
    expect(text()).toContain("You can see what each role can do, but not change it.");
    expect(document.querySelectorAll('[role="checkbox"], [role="switch"]')).toHaveLength(0);
    expect(buttonText("New role")).toBeNull();
    expect(editorRow("orders")!.textContent).toContain("View: yes");
    expect(editorRow("orders")!.textContent).toContain("Edit: no");
  });

  it("without users-roles-edit, All roles is marks too, with no Save anywhere", () => {
    mount({ scope: "all", canEditRoles: false });
    expect(text()).toContain("Desk");
    expect(document.querySelectorAll('[role="checkbox"]')).toHaveLength(0);
    expect([...document.querySelectorAll('[role="switch"]')].map((s) => s.id)).toEqual(["compare-only-differences"]);
    expect([...document.querySelectorAll("button")].filter((b) => /^Save\b/.test(b.textContent?.trim() ?? ""))).toEqual([]);
    expect(buttonText("New role")).toBeNull();
  });

  it("a roles editor without orders-edit can tick Orders View for another role but not Orders Edit", () => {
    mount({
      actor: { ...EDITOR, permissions: new Set<Permission>(["users", "users-edit", "users-roles", "users-roles-edit", "orders"]) },
      scope: "r-desk",
    });
    expect(box("Desk: Orders, View")!.disabled).toBe(false);
    const edit = box("Desk: Orders, Edit")!;
    expect(edit.disabled).toBe(true);
    expect(document.getElementById(edit.getAttribute("aria-describedby")!)?.textContent).toBe("Your role doesn't have this page.");
    click(edit);
    expect(checked("Desk: Orders, Edit")).toBe("false");
  });
});

describe("saving", () => {
  it("Save sends the full set to PATCH /api/admin/roles/:id, then clears the draft", async () => {
    mount({ scope: "r-desk" });
    await click(box("Desk: Results, Edit")!);
    await click(box("Desk: Orders › Refund money, Edit")!);
    expect(text()).toContain("4 changes to Desk");
    await click(buttonText("Review")!);
    expect(text()).toContain("Adds Orders: make changes");
    expect(text()).toContain("Adds Orders › Refund money");
    await click(buttonText("Save Desk")!);
    await settle();
    expect(fetches).toHaveLength(1);
    expect(fetches[0].url).toBe("/api/admin/roles/r-desk");
    expect(fetches[0].method).toBe("PATCH");
    expect([...(fetches[0].body?.permissions ?? [])].sort()).toEqual(["orders", "orders-edit", "orders-refund", "results", "results-edit"]);
    expect(toast.success).toHaveBeenCalledWith("Desk saved");
    expect(document.querySelector('[role="region"][aria-label="Unsaved changes"]')).toBeNull();
    expect(checked("Desk: Orders › Refund money, Edit")).toBe("true");
  });

  it("a refused save keeps the draft and shows the server's reason", async () => {
    answer = () => ({ status: 403, body: { error: "You can't give a role with pages you don't have: Costings." } });
    mount({ scope: "r-desk" });
    await click(box("Desk: Results, View")!);
    await click(buttonText("Save Desk")!);
    await settle();
    expect(toast.error).toHaveBeenCalledWith("You can't give a role with pages you don't have: Costings.");
    expect(checked("Desk: Results, View")).toBe("true");
    expect(buttonText("Save Desk")).not.toBeNull();
  });

  it("Discard restores the saved ticks without a request", async () => {
    mount({ scope: "r-desk" });
    await click(box("Desk: Orders, View")!);
    expect(checked("Desk: Orders, View")).toBe("false");
    await click(buttonText("Discard")!);
    expect(checked("Desk: Orders, View")).toBe("true");
    expect(fetches).toHaveLength(0);
    expect(document.querySelector('[role="region"][aria-label="Unsaved changes"]')).toBeNull();
  });

  it("ticking back to the saved set leaves nothing unsaved", async () => {
    mount({ scope: "r-desk" });
    await click(box("Desk: Analytics, View")!);
    await click(box("Desk: Analytics, View")!);
    expect(document.querySelector('[role="region"][aria-label="Unsaved changes"]')).toBeNull();
  });
});

describe("All roles: Compare", () => {
  it("lands on Compare with custom roles as columns; drafts are shared with the editor; Save N roles patches each", async () => {
    mount();
    expect(text()).toContain("Compare what each role can open and change.");
    expect(box("Owner: Orders, View")).toBeNull();
    await click(box("Desk: Analytics, View")!);
    await click(box("Lead: Orders, View")!);
    expect(text()).toContain("Unsaved: Desk (1), Lead (1)");
    await click(buttonText("Lead")!);
    expect(checked("Lead: Orders, View")).toBe("true");
    expect(editorRow("orders")!.textContent).toContain("Changed");
    await click(buttonText("All roles")!);
    await click(buttonText("Save 2 roles")!);
    await settle();
    const sent = fetches.map((f) => ({ ...f, body: { permissions: [...(f.body?.permissions ?? [])].sort() } }));
    expect(sent).toEqual([
      { url: "/api/admin/roles/r-desk", method: "PATCH", body: { permissions: ["analytics", "orders"] } },
      {
        url: "/api/admin/roles/r-lead",
        method: "PATCH",
        body: { permissions: ["orders", "users", "users-edit", "users-roles", "users-roles-edit"] },
      },
    ]);
    expect(toast.success).toHaveBeenCalledWith("Desk and Lead saved");
  });

  it("says Edit takes effect page by page", () => {
    mount();
    expect(text()).toContain("Compare what each role can open and change. Edit takes effect page by page.");
  });

  it("a tick the actor can't give carries its reason in Compare too, and the locked-rows line shows", async () => {
    mount({ actor: EDITOR });
    const desk = box("Desk: Costings, View")!;
    expect(desk.disabled).toBe(true);
    const reason = document.getElementById(desk.getAttribute("aria-describedby")!);
    expect(reason?.textContent).toBe("Your role doesn't have this page.");
    expect(document.getElementById(box("Lead: Costings, View")!.getAttribute("aria-describedby")!)).toBe(reason);
    for (const b of document.querySelectorAll('table [role="checkbox"][disabled]')) {
      expect(document.getElementById(b.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Your role doesn't have this page.");
    }
    const lock = document.querySelector<HTMLButtonElement>('tr[data-row="costings"] [aria-label="Why Costings is locked"]')!;
    await click(lock);
    expect(document.querySelector('[role="dialog"]')?.textContent).toBe("Your role doesn't have this page.");
    expect(document.querySelector('tr[data-row="orders"] [aria-label="Why Orders is locked"]')).toBeNull();
    expect(text()).toMatch(/You can only give what your own role has\. \d+ rows are locked\./);
  });

  it("Show them adds Owner and Admin as locked columns", async () => {
    mount();
    await click(buttonText("Show them")!);
    const head = document.querySelector("thead")!.textContent!;
    expect(head).toContain("Owner");
    expect(head).toContain("Admin");
    expect(box("Owner: Orders, View")).toBeNull();
  });

  it("Only differences hides rows every shown role has alike", async () => {
    mount();
    const rowsBefore = document.querySelectorAll("table tbody tr[data-row]").length;
    await click(document.querySelector<HTMLButtonElement>("#compare-only-differences")!);
    const keys = [...document.querySelectorAll("table tbody tr[data-row]")].map((r) => r.getAttribute("data-row"));
    expect(keys.length).toBeLessThan(rowsBefore);
    expect(keys).toEqual(expect.arrayContaining(["orders", "users", "costings"]));
    expect(keys).not.toContain("analytics");
  });

  it("Compare two roles on phones labels View and Edit under each role, and offers each role's editor", async () => {
    mount();
    await click(buttonText("Compare two roles")!);
    const crm = document.querySelector<HTMLElement>('section[aria-label="CRM"]')!;
    expect(crm.querySelector("h3")!.parentElement!.textContent).toBe("CRMDeskViewEditLeadViewEdit");
    const telegram = document.querySelector<HTMLElement>('section[aria-label="Telegram"]')!;
    expect(telegram.querySelector("h3")!.parentElement!.textContent).toBe("TelegramDeskAllowedLeadAllowed");
    expect(crm.textContent).toContain("Desk View: yes");
    expect(crm.textContent).toContain("Lead View: no");
    expect(buttonText("Edit Desk")).not.toBeNull();
    expect(buttonText("Edit Lead")).not.toBeNull();
  });

  it("the URL follows the scope", async () => {
    mount();
    await click(buttonText("Desk")!);
    expect(new URL(window.location.href).searchParams.get("role")).toBe("r-desk");
    await click(buttonText("All roles")!);
    expect(new URL(window.location.href).searchParams.has("role")).toBe(false);
  });
});

describe("role admin", () => {
  it("Delete role… asks, deletes and returns to All roles", async () => {
    mount({ scope: "r-lead" });
    await choose(document.querySelector<HTMLButtonElement>('[aria-label="More for Lead"]')!, "Delete role…");
    expect(text()).toContain("Delete Lead?");
    await click(buttonText("Delete role")!);
    await settle();
    expect(fetches).toEqual([{ url: "/api/admin/roles/r-lead", method: "DELETE", body: null }]);
    expect(toast.success).toHaveBeenCalledWith("Lead deleted");
    expect(text()).toContain("Compare what each role can open and change.");
    expect(buttonText("Lead")).toBeNull();
  });
});

describe("the Staff work slot", () => {
  it("shows no lens strip without Staff work content, or without users-staff-work", () => {
    mount({ canSeeStaffWork: true });
    expect(document.querySelector('[role="tablist"]')).toBeNull();
    act(() => root?.unmount());
    document.body.innerHTML = "";
    mount({ canSeeStaffWork: false, staffWork: () => <p>Work panel</p> });
    expect(document.querySelector('[role="tablist"]')).toBeNull();
    expect(text()).not.toContain("Work panel");
  });

  it("with both, the lens strip is Access and Staff work, and Staff work gets the scope", async () => {
    mount({ canSeeStaffWork: true, scope: "r-desk", staffWork: (scope) => <p>Work for {scope}</p> });
    const tabs = [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent);
    expect(tabs).toEqual(["Access", "Staff work"]);
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe("Access");
    const work = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "Staff work")!;
    await act(async () => {
      work.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });
    expect(text()).toContain("Work for r-desk");
    expect(new URL(window.location.href).searchParams.get("show")).toBe("work");
  });
});
