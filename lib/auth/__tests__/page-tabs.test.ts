import { describe, expect, it } from "vitest";
import {
  ADMIN_PERMISSIONS,
  PERMISSION_CATALOG,
  applyRequires,
  catalogForSurface,
  isPermission,
  permissionEntry,
  permissionsForRoleRow,
  type Permission,
} from "@/lib/auth/permissions";
import {
  PAGE_TABS,
  canEditTab,
  editKeyOf,
  isTabbedPage,
  pageOf,
  permissionRows,
  registryTabFor,
  resolveTab,
  tabsOfPage,
  visibleTabs,
  type PermissionRow,
  type TabDef,
  type TabbedPage,
} from "@/lib/auth/page-tabs";

const PAGES = Object.keys(PAGE_TABS) as TabbedPage[];
const tabsOf = (page: TabbedPage) => PAGE_TABS[page] as readonly TabDef[];
const ALL = permissionsForRoleRow({ grants_all: true, permissions: null });
const ids = (tabs: readonly TabDef[]) => tabs.map((t) => t.id);

const NOT_A_TAB: Partial<Record<Permission, string>> = {
  "users-staff-work": "a panel inside the Roles tab, not a tab of its own (PRD staff-work-on-results, owner decision 4)",
};

describe("in-page tab registry", () => {
  it("covers the pages with a tab row", () => {
    expect(PAGES.sort()).toEqual(["campaigns", "products", "shipping", "users"]);
    expect(ids(tabsOf("users"))).toEqual(["members", "profiles", "roles", "telegram"]);
  });

  it("every registry key and editKey is a catalog tab key whose requires reach the page", () => {
    for (const page of PAGES) {
      expect(permissionEntry(page).href, page).toBeDefined();
      for (const tab of tabsOf(page)) {
        for (const key of [tab.key, tab.editKey].filter((k): k is Permission => !!k)) {
          expect(isPermission(key), key).toBe(true);
          expect(permissionEntry(key).surface, key).toBe("admin-panel");
          expect(permissionEntry(key).href, key).toBeUndefined();
          expect(applyRequires([key]).has(page), `${key} → ${page}`).toBe(true);
        }
        if (tab.key && tab.editKey) expect(applyRequires([tab.editKey]).has(tab.key), tab.editKey).toBe(true);
      }
    }
  });

  it("a catalog key named for a registry tab is that tab's key or editKey", () => {
    for (const page of PAGES) {
      for (const tab of tabsOf(page)) {
        const view = `${page}-${tab.id}`;
        const edit = `${view}-edit`;
        if (isPermission(view)) expect([tab.key, tab.editKey], view).toContain(view);
        if (isPermission(edit)) expect(tab.editKey, edit).toBe(edit);
        if (tab.key && editKeyOf(tab.key)) expect(tab.editKey, tab.key).toBe(editKeyOf(tab.key));
      }
    }
  });

  it("every catalog tab key of a registry page appears in the registry", () => {
    for (const entry of catalogForSurface("admin-panel")) {
      if (entry.href) continue;
      const page = pageOf(entry.key);
      if (!page || !isTabbedPage(page)) continue;
      if (entry.key === editKeyOf(page) || NOT_A_TAB[entry.key]) continue;
      const registered = tabsOf(page).flatMap((t) => [t.key, t.editKey]);
      expect(registered, `${entry.key} is a key of ${page} missing from PAGE_TABS.${page}`).toContain(entry.key);
    }
  });

  it("tab ids are unique per page, URL-safe, and each page has a tab anyone holding it sees", () => {
    for (const page of PAGES) {
      const list = ids(tabsOf(page));
      expect(new Set(list).size, page).toBe(list.length);
      for (const id of list) expect(id).toMatch(/^[a-z][a-z-]*$/);
      expect(tabsOf(page).some((t) => !t.key), page).toBe(true);
    }
  });

  it("visibleTabs for a grants_all role is every tab", () => {
    for (const page of PAGES) {
      expect(ids(visibleTabs(page, ALL)), page).toEqual(ids(tabsOf(page)));
      expect(visibleTabs(page, ALL)).toEqual(tabsOfPage(page));
    }
  });

  it("visibleTabs drops a tab whose key the role lacks, and every tab without the page", () => {
    expect(ids(visibleTabs("users", ["users"]))).toEqual(["members", "profiles", "telegram"]);
    expect(ids(visibleTabs("users", ["users", "users-roles"]))).toEqual(["members", "profiles", "roles", "telegram"]);
    expect(ids(visibleTabs("shipping", ["shipping"]))).toEqual(["methods"]);
    expect(ids(visibleTabs("campaigns", ["campaigns", "media"]))).toEqual(["write", "send", "results"]);
    expect(visibleTabs("users", ["users-roles"])).toEqual([]);
    expect(visibleTabs("users", [])).toEqual([]);
  });

  it("resolveTab keeps a visible tab and falls back to the first visible one", () => {
    expect(resolveTab("users", "roles", ALL)).toBe("roles");
    expect(resolveTab("users", ["telegram", "roles"], ["users"])).toBe("telegram");
    expect(resolveTab("users", "roles", ["users"])).toBe("members");
    expect(resolveTab("users", "nope", ALL)).toBe("members");
    expect(resolveTab("users", undefined, ALL)).toBe("members");
    expect(resolveTab("users", null, ["users"])).toBe("members");
    expect(resolveTab("users", "__proto__", ["users"])).toBe("members");
    expect(resolveTab("shipping", "couriers", ["shipping"])).toBe("methods");
    expect(resolveTab("shipping", "couriers", ["shipping", "shipping-couriers"])).toBe("couriers");
    expect(resolveTab("users", "members", [])).toBeNull();
  });

  it("canEditTab: a keyed tab follows its editKey, any other tab its page's Edit", () => {
    expect(canEditTab("users", "roles", ["users", "users-edit", "users-roles"])).toBe(false);
    expect(canEditTab("users", "roles", ["users", "users-roles", "users-roles-edit"])).toBe(true);
    expect(canEditTab("users", "roles", ["users", "users-edit", "users-roles-edit"])).toBe(false);
    expect(canEditTab("users", "members", ["users", "users-roles", "users-roles-edit"])).toBe(false);
    expect(canEditTab("users", "members", ["users", "users-edit"])).toBe(true);
    expect(canEditTab("campaigns", "send", ["media", "campaigns", "campaigns-edit"])).toBe(false);
    expect(canEditTab("campaigns", "send", ["media", "campaigns", "campaigns-edit", "campaigns-send"])).toBe(true);
    expect(canEditTab("campaigns", "write", ["media", "campaigns", "campaigns-edit"])).toBe(true);
    expect(canEditTab("products", "categories", ["media", "products", "categories"])).toBe(true);
    expect(canEditTab("products", "categories", ["media", "products", "products-edit"])).toBe(false);
    expect(canEditTab("shipping", "couriers", ["shipping", "shipping-edit"])).toBe(false);
    for (const page of PAGES) for (const tab of tabsOfPage(page)) expect(canEditTab(page, tab.id, ALL), `${page}/${tab.id}`).toBe(true);
  });

  it("registryTabFor finds a tab by its key or editKey, and nothing else", () => {
    expect(registryTabFor("users-roles")).toMatchObject({ page: "users", tab: { id: "roles" } });
    expect(registryTabFor("users-roles-edit")).toMatchObject({ page: "users", tab: { id: "roles" } });
    expect(registryTabFor("categories")).toMatchObject({ page: "products", tab: { id: "categories" } });
    expect(registryTabFor("users")).toBeUndefined();
    expect(registryTabFor("users-staff-work")).toBeUndefined();
  });

  it("pageOf names the page every Admin Panel key belongs to, and none for Telegram", () => {
    expect(pageOf("orders")).toBe("orders");
    expect(pageOf("orders-edit")).toBe("orders");
    expect(pageOf("orders-refund")).toBe("orders");
    expect(pageOf("users-roles-edit")).toBe("users");
    expect(pageOf("users-staff-work")).toBe("users");
    expect(pageOf("customer-import")).toBe("customers");
    expect(pageOf("categories")).toBe("products");
    expect(pageOf("telegram.google-review-reply")).toBeUndefined();
    for (const entry of catalogForSurface("admin-panel")) expect(pageOf(entry.key), entry.key).toBeDefined();
  });
});

describe("permissionRows", () => {
  const rows = permissionRows();
  const rowOf = (key: Permission) => rows.find((r) => r.key === key);
  const under = (page: Permission): PermissionRow[] => {
    const at = rows.findIndex((r) => r.key === page && r.depth === 0);
    expect(at, page).toBeGreaterThanOrEqual(0);
    const next = rows.findIndex((r, i) => i > at && r.depth === 0);
    return rows.slice(at + 1, next === -1 ? undefined : next);
  };

  it("holds every catalog key exactly once, as a row's View or Edit tick", () => {
    const ticks = rows.flatMap((r) => [r.view, r.edit].filter(Boolean));
    expect([...ticks].sort()).toEqual([...ADMIN_PERMISSIONS].sort());
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it("every -edit key is the Edit tick of its page's row, never a row of its own", () => {
    for (const entry of PERMISSION_CATALOG) {
      if (!entry.key.endsWith("-edit")) continue;
      expect(rowOf(entry.key), entry.key).toBeUndefined();
      const owner = rows.filter((r) => r.edit === entry.key);
      expect(owner.length, entry.key).toBe(1);
      expect(owner[0].view, entry.key).toBe(entry.key.slice(0, -"-edit".length));
      expect(owner[0].editOnly || owner[0].viewOnly, entry.key).toBe(false);
    }
  });

  it("each page is a depth-0 row with its View key and, where it has one, its Edit key", () => {
    for (const entry of catalogForSurface("admin-panel").filter((e) => e.href)) {
      const row = rowOf(entry.key);
      expect(row, entry.key).toMatchObject({ depth: 0, label: entry.label, unlocks: entry.unlocks, group: entry.group, view: entry.key });
      expect(row?.edit, entry.key).toBe(editKeyOf(entry.key));
      expect(row?.viewOnly, entry.key).toBe(!editKeyOf(entry.key));
    }
    expect(rowOf("orders")).toMatchObject({ edit: "orders-edit", editOnly: false, viewOnly: false });
  });

  it("tab keys are indented under their page, labelled from the registry", () => {
    expect(under("users").map((r) => [r.key, r.depth, r.parent, r.label, r.view, r.edit])).toEqual([
      ["users-roles", 1, "users", "Roles", "users-roles", "users-roles-edit"],
      ["users-staff-work", 2, "users-roles", "Staff work on Results", "users-staff-work", undefined],
    ]);
    expect(under("shipping")).toEqual([
      expect.objectContaining({ key: "shipping-couriers", depth: 1, label: "Couriers", view: "shipping-couriers", edit: "shipping-couriers-edit" }),
    ]);
    expect(under("campaigns")).toEqual([
      expect.objectContaining({ key: "campaigns-send", depth: 1, label: "Send", edit: "campaigns-send", editOnly: true }),
    ]);
    expect(under("products")).toEqual([
      expect.objectContaining({ key: "categories", depth: 1, label: "Categories", edit: "categories", editOnly: true }),
    ]);
    for (const row of rows.filter((r) => r.depth > 0)) {
      const page = pageOf(row.key)!;
      expect(under(page), row.key).toContainEqual(row);
      expect(row.group, row.key).toBe(permissionEntry(page).group);
      if (row.depth === 1) expect(row.parent, row.key).toBe(page);
    }
  });

  it("the rows are a tree in order: each indented row's parent is the nearest row one level up", () => {
    rows.forEach((row, i) => {
      if (row.depth === 0) {
        expect(row.parent, row.key).toBeUndefined();
        return;
      }
      const above = rows.slice(0, i).findLast((r) => r.depth === row.depth - 1);
      expect(above?.key, row.key).toBe(row.parent);
      expect(rows[i - 1].depth, row.key).toBeGreaterThanOrEqual(row.depth - 1);
    });
  });

  it("Refund money is an edit-only row under Orders and under Returns", () => {
    for (const page of ["orders", "returns"] as const) {
      expect(under(page)).toEqual([
        {
          key: `${page}-refund`,
          label: "Refund money",
          unlocks: permissionEntry(`${page}-refund`).unlocks,
          group: "CRM",
          depth: 1,
          parent: page,
          edit: `${page}-refund`,
          editOnly: true,
          viewOnly: false,
        },
      ]);
    }
  });

  it("Customer import and fittings are edit-only rows under Customers, without the page suffix", () => {
    expect(under("customers").map((r) => [r.key, r.label, r.editOnly, r.view])).toEqual([
      ["customer-fittings", "Customers: fittings, pillow and Mbolster on record", true, undefined],
      ["customer-import", "Customer import", true, undefined],
    ]);
    expect(rowOf("customers")).toMatchObject({ edit: "customers-edit" });
  });

  it("Audit log and Docs are view-only rows", () => {
    for (const key of ["audit-log", "docs"] as const) {
      expect(rowOf(key)).toMatchObject({ depth: 0, view: key, editOnly: false, viewOnly: true });
      expect(rowOf(key)!.edit).toBeUndefined();
      expect(under(key)).toEqual([]);
    }
  });

  it("Staff work is a View-only row at depth 2 under Users & permissions › Roles, right after Roles", () => {
    const users = under("users");
    expect(users.map((r) => r.key)).toEqual(["users-roles", "users-staff-work"]);
    expect(rowOf("users-roles")).toMatchObject({ depth: 1, parent: "users" });
    expect(rowOf("users-staff-work")).toEqual({
      key: "users-staff-work",
      label: "Staff work on Results",
      unlocks: "See which Staff profile measured, built, took payment for or changed each Result",
      group: "General",
      depth: 2,
      parent: "users-roles",
      view: "users-staff-work",
      editOnly: false,
      viewOnly: true,
    });
  });

  it("Telegram actions are single-tick rows of their own group", () => {
    const telegram = rows.filter((r) => r.group === "Telegram");
    expect(telegram.map((r) => r.key)).toEqual(catalogForSurface("telegram").map((e) => e.key));
    for (const r of telegram) expect(r).toMatchObject({ depth: 0, view: r.key, viewOnly: true, editOnly: false });
  });

  it("rows keep the catalog's group order, so each group is one block", () => {
    const groups = rows.map((r) => r.group).filter((g, i, all) => g !== all[i - 1]);
    expect(groups).toEqual(["General", "CRM", "Inventory", "Store", "Landing site", "Insights", "Company", "Telegram"]);
  });
});
