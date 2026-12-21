import { describe, expect, it } from "vitest";
import type { RoleRow } from "@/lib/auth/members";
import { permissionRows } from "@/lib/auth/page-tabs";
import { ADMIN_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import type { PolicyActor } from "@/lib/auth/role-policy";
import {
  ACCESS_GROUPS,
  ACCESS_ROWS,
  cellOf,
  heldBy,
  keyLabel,
  lockedRows,
  pageCounts,
  roleMode,
  rowChanges,
  rowDiffers,
  rowOf,
} from "../roles-access";
import { parseRolesView, rolesViewQuery } from "../tabs";

const OWNER: PolicyActor = { memberId: "m1", isOwner: true, grantsAll: true, permissions: new Set(ADMIN_PERMISSIONS) };
const actorWith = (keys: Permission[]): PolicyActor => ({ memberId: "m2", isOwner: false, grantsAll: false, permissions: new Set(keys) });
const role = (permissions: string[], more: Partial<RoleRow> = {}): RoleRow => ({
  id: "r1",
  key: "desk",
  name: "Desk",
  description: null,
  is_system: false,
  grants_all: false,
  permissions,
  memberCount: 0,
  ...more,
});

describe("the Roles screen's rows are permissionRows(), with a path, a New badge and follows", () => {
  it("keeps permissionRows() order and fields", () => {
    expect(ACCESS_ROWS).toEqual(permissionRows().map((r) => expect.objectContaining(r)));
    expect(ACCESS_ROWS).toHaveLength(permissionRows().length);
  });

  it("paths name every level", () => {
    expect(rowOf("orders-refund")?.path).toBe("Orders › Refund money");
    expect(rowOf("users-staff-work")?.path).toBe("Users & permissions › Roles › Staff work on Results");
    expect(rowOf("orders")?.path).toBe("Orders");
  });

  it("only Staff work is New", () => {
    expect(ACCESS_ROWS.filter((r) => r.isNew).map((r) => r.key)).toEqual(["users-staff-work"]);
  });

  it("a tab row with only an Edit key follows its page's View (Categories, Send), Refund money does not", () => {
    expect(ACCESS_ROWS.filter((r) => r.follows).map((r) => [r.key, r.follows])).toEqual([
      ["campaigns-send", "campaigns"],
      ["categories", "products"],
    ]);
  });

  it("groups are the catalog groups in order, and only Telegram is single-tick", () => {
    expect(ACCESS_GROUPS.map((g) => g.group)).toEqual(["General", "CRM", "Inventory", "Store", "Landing site", "Insights", "Company", "Telegram"]);
    expect(ACCESS_GROUPS.filter((g) => g.single).map((g) => g.group)).toEqual(["Telegram"]);
  });

  it("keyLabel reads a View or edit-only key as its path and a page Edit key as '<path>: make changes'", () => {
    expect(keyLabel("orders")).toBe("Orders");
    expect(keyLabel("orders-edit")).toBe("Orders: make changes");
    expect(keyLabel("orders-refund")).toBe("Orders › Refund money");
    expect(keyLabel("users-roles-edit")).toBe("Users & permissions › Roles: make changes");
    expect(keyLabel("telegram.google-review-reply")).toBe("Reply to Google reviews");
  });

  it("rowChanges lists added and removed keys in row order", () => {
    const before = new Set<Permission>(["analytics", "orders"]);
    const after = new Set<Permission>(["orders", "orders-edit", "orders-refund"]);
    expect(rowChanges(before, after)).toEqual({ added: ["orders-edit", "orders-refund"], removed: ["analytics"] });
    expect(rowChanges(after, after)).toEqual({ added: [], removed: [] });
  });
});

describe("cells", () => {
  const orders = rowOf("orders")!;
  const refund = rowOf("orders-refund")!;
  const audit = rowOf("audit-log")!;
  const categories = rowOf("categories")!;

  it("a built-in role is locked with every tick on", () => {
    const owner = role([], { is_system: true, grants_all: true, key: "owner", name: "Owner" });
    const mode = roleMode(OWNER, owner, true);
    expect(mode.kind).toBe("built-in");
    for (const row of ACCESS_ROWS) {
      for (const side of ["view", "edit"] as const) {
        const cell = cellOf(mode, OWNER, heldBy(owner), row, side);
        if (row[side]) expect(cell, `${row.key} ${side}`).toEqual({ kind: "locked", key: row[side], on: true });
      }
    }
  });

  it("an editable role: a checkbox per key, nothing where a row has no key, follows for Categories View", () => {
    const desk = role(["products", "media"]);
    const mode = roleMode(OWNER, desk, true);
    const held = heldBy(desk);
    expect(cellOf(mode, OWNER, held, orders, "view")).toEqual({ kind: "checkbox", key: "orders", on: false });
    expect(cellOf(mode, OWNER, held, orders, "edit")).toEqual({ kind: "checkbox", key: "orders-edit", on: false });
    expect(cellOf(mode, OWNER, held, refund, "view").kind).toBe("none");
    expect(cellOf(mode, OWNER, held, refund, "edit")).toEqual({ kind: "checkbox", key: "orders-refund", on: false });
    expect(cellOf(mode, OWNER, held, audit, "edit").kind).toBe("none");
    expect(cellOf(mode, OWNER, held, categories, "view")).toEqual({ kind: "follows", key: "products", on: true });
  });

  it("without users-roles-edit every cell is a mark", () => {
    const desk = role(["orders"]);
    const mode = roleMode(OWNER, desk, false);
    expect(mode.kind).toBe("read-only");
    expect(cellOf(mode, OWNER, heldBy(desk), orders, "view")).toEqual({ kind: "mark", key: "orders", on: true });
  });

  it("a role holding pages the actor lacks is read-only with the policy's words", () => {
    const actor = actorWith(["users", "users-roles", "users-roles-edit", "orders"]);
    const mode = roleMode(actor, role(["orders", "costings"]), true);
    expect(mode).toEqual({ kind: "beyond", reason: "You can't edit a role with pages you don't have: Costings." });
  });

  it("an editable role: keys the actor lacks are denied, and counted as locked rows", () => {
    const actor = actorWith(["users", "users-roles", "users-roles-edit", "orders", "orders-edit"]);
    const desk = role(["orders"]);
    const mode = roleMode(actor, desk, true);
    const held = heldBy(desk);
    expect(mode.kind).toBe("editable");
    expect(cellOf(mode, actor, held, orders, "edit").kind).toBe("checkbox");
    expect(cellOf(mode, actor, held, refund, "edit").kind).toBe("denied");
    expect(cellOf(mode, actor, held, rowOf("costings")!, "view").kind).toBe("denied");
    expect(cellOf(mode, actor, held, rowOf("users")!, "edit").kind).toBe("denied");
    const free = new Set(["users-roles", "orders"]);
    expect(lockedRows(actor, [{ mode, current: held }])).toBe(ACCESS_ROWS.filter((r) => !free.has(r.key)).length);
  });

  it("pageCounts counts pages opened and changed, not tab rows or Telegram", () => {
    expect(pageCounts(new Set(["orders", "orders-edit", "orders-refund", "users", "users-roles", "telegram.google-review-reply"]))).toEqual({
      opens: 2,
      changes: 1,
    });
  });

  it("rowDiffers compares View and Edit across roles", () => {
    expect(rowDiffers(orders, [new Set(["orders"]), new Set(["orders"])])).toBe(false);
    expect(rowDiffers(orders, [new Set(["orders"]), new Set(["orders", "orders-edit"])])).toBe(true);
  });
});

describe("parseRolesView", () => {
  const roleIds = ["r1", "r2"];

  it("opens on All roles × Access", () => {
    expect(parseRolesView({}, { canSeeStaffWork: true, roleIds, tab: "roles" })).toEqual({ scope: "all", lens: "access", profile: null });
  });

  it("keeps a known role and drops an unknown one", () => {
    expect(parseRolesView({ role: "r2" }, { canSeeStaffWork: false, roleIds, tab: "roles" }).scope).toBe("r2");
    expect(parseRolesView({ role: ["r1", "r2"] }, { canSeeStaffWork: false, roleIds, tab: "roles" }).scope).toBe("r1");
    expect(parseRolesView({ role: "nope" }, { canSeeStaffWork: false, roleIds, tab: "roles" }).scope).toBe("all");
  });

  it("show=work only with users-staff-work, else Access", () => {
    expect(parseRolesView({ show: "work" }, { canSeeStaffWork: false, roleIds, tab: "roles" }).lens).toBe("access");
    expect(parseRolesView({ show: "work" }, { canSeeStaffWork: true, roleIds, tab: "roles" }).lens).toBe("work");
    expect(parseRolesView({ show: "other" }, { canSeeStaffWork: true, roleIds, tab: "roles" }).lens).toBe("access");
  });

  it("show=work only when the page opens on Roles: another first tab keeps Access, as nothing was loaded for it", () => {
    expect(parseRolesView({ show: "work" }, { canSeeStaffWork: true, roleIds, tab: "members" }).lens).toBe("access");
    expect(parseRolesView({ show: "work", profile: "m1.p1" }, { canSeeStaffWork: true, roleIds, tab: "telegram" })).toEqual({
      scope: "all",
      lens: "access",
      profile: null,
    });
  });

  it("reads a profile only on Staff work", () => {
    const allowed = { canSeeStaffWork: true, roleIds, tab: "roles" as const };
    expect(parseRolesView({ show: "work", profile: "m1.p1" }, allowed).profile).toEqual({ memberId: "m1", profileId: "p1" });
    expect(parseRolesView({ show: "work", profile: "m1.none" }, allowed).profile).toEqual({ memberId: "m1", profileId: null });
    expect(parseRolesView({ show: "work", profile: "junk" }, allowed).profile).toBeNull();
    expect(parseRolesView({ profile: "m1.p1" }, allowed).profile).toBeNull();
    expect(parseRolesView({ show: "work", profile: "m1.p1" }, { canSeeStaffWork: false, roleIds, tab: "roles" }).profile).toBeNull();
  });

  it("rolesViewQuery omits role for All roles and show for Access", () => {
    expect(rolesViewQuery({ scope: "all", lens: "access" })).toEqual({ role: null, show: null, profile: null });
    expect(rolesViewQuery({ scope: "r1", lens: "work" })).toEqual({ role: "r1", show: "work", profile: null });
  });
});
