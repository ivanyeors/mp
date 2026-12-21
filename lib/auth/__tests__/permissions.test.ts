import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  ADMIN_PERMISSIONS,
  PERMISSION_CATALOG,
  ROLE_PERMISSIONS,
  applyRequires,
  catalogForSurface,
  isPermission,
  isSubset,
  permissionEntry,
  deniedPageLabel,
  permissionForHref,
  roleHasPermission,
  permissionsForRole,
  permissionsForRoleRow,
  parseBootstrapEmails,
  isBootstrapEmail,
  type AdminRole,
  type Permission,
} from "@/lib/auth/permissions";
import { pageOf } from "@/lib/auth/page-tabs";

const ROLES = Object.keys(ROLE_PERMISSIONS) as AdminRole[];

const DAY_ONE_TAB_ROWS: Partial<Record<Permission, Permission[]>> = {
  users: ["users-roles", "users-roles-edit"],
  shipping: ["shipping-couriers", "shipping-couriers-edit"],
  campaigns: ["campaigns-send"],
  orders: ["orders-refund"],
  returns: ["returns-refund"],
};

const withDayOneKeys = (keys: Iterable<Permission>): Set<Permission> =>
  applyRequires(
    [...keys].flatMap((k) => {
      const edit = `${k}-edit`;
      return [k, ...(permissionEntry(k).href && isPermission(edit) ? [edit] : []), ...(DAY_ONE_TAB_ROWS[k] ?? [])];
    }),
  );

const HELD_ONLY_AS_A_REQUIREMENT: Partial<Record<AdminRole, Permission[]>> = { staff: ["media"] };

describe("role → permission matrix", () => {
  it("grants owners and admins every permission, Telegram actions included", () => {
    for (const perm of ADMIN_PERMISSIONS) {
      expect(roleHasPermission("owner", perm)).toBe(true);
      expect(roleHasPermission("admin", perm)).toBe(true);
    }
  });

  it("denies managers the privileged areas (users, api-configs, audit-log)", () => {
    expect(roleHasPermission("manager", "users")).toBe(false);
    expect(roleHasPermission("manager", "api-configs")).toBe(false);
    expect(roleHasPermission("manager", "audit-log")).toBe(false);
    expect(roleHasPermission("manager", "orders")).toBe(true);
    expect(roleHasPermission("manager", "products")).toBe(true);
  });

  it("limits staff to fulfilment-adjacent areas", () => {
    expect(roleHasPermission("staff", "orders")).toBe(true);
    expect(roleHasPermission("staff", "inventory")).toBe(true);
    expect(roleHasPermission("staff", "discounts")).toBe(false);
    expect(roleHasPermission("staff", "users")).toBe(false);
  });

  it("limits viewers to read-oriented insight areas", () => {
    expect(roleHasPermission("viewer", "analytics")).toBe(true);
    expect(roleHasPermission("viewer", "orders")).toBe(true);
    expect(roleHasPermission("viewer", "products")).toBe(false);
  });

  it("the removed Showroom model and Shopify link pages have no key", () => {
    expect(isPermission("showroom")).toBe(false);
    expect(isPermission("shopify-link")).toBe(false);
  });

  it("every permission in the matrix is a known permission", () => {
    for (const role of ROLES) {
      for (const perm of permissionsForRole(role)) {
        expect(isPermission(perm)).toBe(true);
      }
    }
  });

  it("grants nothing to a role that is not in the matrix", () => {
    const unknownRole = "intruder" as AdminRole;
    expect(permissionsForRole(unknownRole)).toEqual([]);
    for (const perm of ADMIN_PERMISSIONS) {
      expect(roleHasPermission(unknownRole, perm)).toBe(false);
    }
  });

  it("only owner and admin hold the privileged permissions and the Telegram actions", () => {
    const privileged: Permission[] = [
      "users",
      "users-edit",
      "users-roles",
      "users-roles-edit",
      "users-staff-work",
      "audit-log",
      "api-configs",
      "api-configs-edit",
      "company",
      "company-edit",
      "company-assets",
      "company-assets-edit",
      "telegram.google-review-reply",
      "telegram.shop-review-moderate",
      "telegram.shop-review-reply",
      "telegram.social-inbox-reply",
    ];
    for (const perm of privileged) {
      const granted = ROLES.filter((role) => roleHasPermission(role, perm));
      expect(granted.sort()).toEqual(["admin", "owner"]);
    }
  });

  it("every role already holds what its pages require", () => {
    for (const role of ROLES) {
      const held = permissionsForRole(role);
      expect([...applyRequires(held)].sort()).toEqual([...new Set(held)].sort());
    }
  });

  it("each Company page has its own key, and neither is the Analytics one", () => {
    expect(permissionForHref("/settings/company/agents")).toBe("company");
    expect(permissionForHref("/settings/company/assets")).toBe("company-assets");
    expect(permissionForHref("/settings/analytics")).toBe("analytics");
    expect(permissionForHref("/settings/analytics/company")).toBe("analytics");
    expect(roleHasPermission("viewer", "company")).toBe(false);
    expect(roleHasPermission("viewer", "company-assets")).toBe(false);
  });

  it("customers-edit is a Customers tab that requires customers", () => {
    expect(permissionEntry("customers-edit")).toMatchObject({ surface: "admin-panel", requires: ["customers"] });
    expect(permissionEntry("customers-edit").href).toBeUndefined();
    expect(permissionForHref("/settings/customers")).toBe("customers");
  });

  it("every seeded role that sees Customers can change them; viewer gains neither", () => {
    for (const role of ROLES) {
      if (roleHasPermission(role, "customers")) expect(roleHasPermission(role, "customers-edit"), role).toBe(true);
    }
    expect(roleHasPermission("manager", "customers-edit")).toBe(true);
    expect(roleHasPermission("staff", "customers-edit")).toBe(true);
    expect(roleHasPermission("viewer", "customers")).toBe(false);
    expect(roleHasPermission("viewer", "customers-edit")).toBe(false);
  });

  it("every seeded role keeps Edit, its tab rows and Refund money on each page it holds (day one, ADR 0055)", () => {
    for (const role of ["manager", "staff", "viewer"] as const) {
      const pages = permissionsForRole(role).filter(
        (k) => permissionEntry(k).href && !HELD_ONLY_AS_A_REQUIREMENT[role]?.includes(k),
      );
      for (const page of pages) {
        const edit = `${page}-edit`;
        if (isPermission(edit)) expect(roleHasPermission(role, edit), `${role} ${edit}`).toBe(true);
        for (const tab of DAY_ONE_TAB_ROWS[page] ?? []) expect(roleHasPermission(role, tab), `${role} ${tab}`).toBe(true);
      }
    }
    expect([...permissionsForRole("viewer")].sort()).toEqual(
      ["analytics", "analytics-edit", "orders", "orders-edit", "orders-refund", "returns", "returns-edit", "returns-refund"].sort(),
    );
    expect(roleHasPermission("manager", "shipping-couriers-edit")).toBe(true);
  });

  it("fulfilment holds Media only because Inventory and Configure pick images: View, never its Edit", () => {
    expect(roleHasPermission("staff", "media")).toBe(true);
    expect(roleHasPermission("staff", "media-edit")).toBe(false);
  });

  it("no seeded custom role holds Staff work or Customer import", () => {
    for (const role of ["manager", "staff", "viewer"] as const) {
      expect(roleHasPermission(role, "users-staff-work"), role).toBe(false);
      expect(roleHasPermission(role, "customer-import"), role).toBe(false);
    }
  });
});

describe("one key per page: the split changed no one's access", () => {
  const LEGACY_ROLE_PERMISSIONS: Record<AdminRole, string[] | "all"> = {
    owner: "all",
    admin: "all",
    manager: [
      "products", "categories", "orders", "results", "customers", "discounts", "shipping",
      "inventory", "costings", "analytics", "page-builder", "blogs", "media",
    ],
    staff: ["orders", "results", "customers", "inventory"],
    viewer: ["orders", "analytics"],
  };

  const SPLIT: Record<string, Permission[]> = {
    staff: ["users"],
    customers: ["customers", "customers-edit", "customer-fittings"],
    results: ["results", "appointments"],
    inventory: ["inventory", "configure"],
    orders: ["orders", "returns"],
    "page-builder": [
      "page-builder", "partners", "partner-applications", "partner-commissions", "faq", "forms", "rules-engine",
    ],
  };

  const expand = (keys: string[]) =>
    new Set(keys.flatMap((k) => SPLIT[k] ?? [k as Permission]));

  it.each(ROLES)("%s holds exactly the expansion of its old keys, plus the View/Edit day-one keys", (role) => {
    const legacy = LEGACY_ROLE_PERMISSIONS[role];
    const now = new Set(permissionsForRole(role));
    if (legacy === "all") {
      expect([...now].sort()).toEqual([...ADMIN_PERMISSIONS].sort());
      return;
    }
    expect([...now].sort()).toEqual([...withDayOneKeys(expand(legacy))].sort());
  });

  it("no key is named for more than one page", () => {
    expect(new Set(ADMIN_PERMISSIONS).size).toBe(ADMIN_PERMISSIONS.length);
  });

  it("the coarse 'staff' key is gone", () => {
    expect(isPermission("staff")).toBe(false);
  });
});

describe("permission catalog", () => {
  const NAV_SOURCE = readFileSync(
    join(process.cwd(), "components", "settings", "settings-sidebar-nav.tsx"),
    "utf8",
  );
  const navHrefs = [...NAV_SOURCE.matchAll(/href: "(\/settings[^"]*)"/g)].map((m) => m[1]);

  it("finds the sidebar entries", () => {
    expect(navHrefs.length).toBeGreaterThan(20);
  });

  it("every sidebar page except General resolves to a catalog key", () => {
    for (const href of navHrefs) {
      if (href === "/settings") continue;
      expect(permissionForHref(href), href).toBeDefined();
    }
  });

  it("a page's own sub-route inherits that page's key; an exact entry beats its parent", () => {
    expect(permissionForHref("/settings/costings/services")).toBe("costings");
    expect(permissionForHref("/settings/inventory/configure")).toBe("configure");
    expect(permissionForHref("/settings/inventory/configure/premium-m")).toBe("configure");
    expect(permissionForHref("/settings/inventory/other")).toBe("inventory");
    expect(permissionForHref("/settings/costingsx")).toBeUndefined();
    expect(permissionForHref("/settings")).toBeUndefined();
  });

  it("every Admin Panel page key is in the sidebar", () => {
    for (const entry of catalogForSurface("admin-panel")) {
      if (entry.href) expect(navHrefs, entry.key).toContain(entry.href);
    }
  });

  it("an Admin Panel key without a page of its own is a tab reached through one that has", () => {
    for (const entry of catalogForSurface("admin-panel")) {
      if (entry.href) continue;
      const parents = entry.requires ?? [];
      expect(parents.some((p) => permissionEntry(p).href), entry.key).toBe(true);
    }
  });

  it("no two keys claim the same page", () => {
    const hrefs = PERMISSION_CATALOG.flatMap((e) => ("href" in e ? [e.href] : []));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("every requires target is a catalog key", () => {
    for (const entry of PERMISSION_CATALOG) {
      for (const r of ("requires" in entry ? entry.requires : []) as readonly string[]) {
        expect(isPermission(r), `${entry.key} → ${r}`).toBe(true);
      }
    }
  });

  it("pages that pick images require Media", () => {
    for (const key of ["page-builder", "blogs", "partners", "products", "campaigns", "inventory", "configure"] as Permission[]) {
      expect(applyRequires([key]).has("media"), key).toBe(true);
    }
  });

  it("Telegram actions are their own surface with no sidebar page", () => {
    const telegram = catalogForSurface("telegram");
    expect(telegram.map((e) => e.key).sort()).toEqual([
      "telegram.google-review-reply",
      "telegram.shop-review-moderate",
      "telegram.shop-review-reply",
      "telegram.social-inbox-reply",
    ]);
    for (const e of telegram) expect(e.href).toBeUndefined();
  });

  it("each group's keys sit together, so the Roles screen shows one block per group", () => {
    const blocks = PERMISSION_CATALOG.map((e) => e.group).filter((g, i, all) => g !== all[i - 1]);
    expect(blocks).toEqual(["General", "CRM", "Inventory", "Store", "Landing site", "Insights", "Company", "Telegram"]);
  });

  it("every Admin Panel key says what it unlocks", () => {
    for (const entry of catalogForSurface("admin-panel")) {
      expect(entry.unlocks.trim().length, entry.key).toBeGreaterThan(10);
      expect(entry.unlocks, entry.key).not.toMatch(/\.$/);
    }
  });

  const VIEW_ONLY_PAGES: Permission[] = ["docs", "audit-log"];
  const PAGE_EDIT_KEYS = [
    "api-configs-edit", "appointments-edit", "users-edit", "customers-edit", "results-edit", "orders-edit",
    "returns-edit", "campaigns-edit", "email-templates-edit", "inventory-edit", "costings-edit", "products-edit",
    "configure-edit", "rules-engine-edit", "discounts-edit", "shipping-edit", "page-builder-edit", "partners-edit",
    "partner-applications-edit", "partner-commissions-edit", "blogs-edit", "faq-edit", "forms-edit", "media-edit",
    "analytics-edit", "company-edit", "company-assets-edit",
  ];

  it("every page has an Edit key except the read-only ones (Docs, Audit log), and no other page Edit key exists", () => {
    const pages = catalogForSurface("admin-panel").filter((e) => e.href);
    for (const page of pages) {
      expect(isPermission(`${page.key}-edit`), page.key).toBe(!VIEW_ONLY_PAGES.includes(page.key));
    }
    const pageEdits = pages.map((p) => `${p.key}-edit`).filter(isPermission);
    expect(pageEdits.sort()).toEqual([...PAGE_EDIT_KEYS].sort());
  });

  it("every -edit key has no page of its own, requires its View key and is reached through a page that has one", () => {
    const editKeys = catalogForSurface("admin-panel").filter((e) => e.key.endsWith("-edit"));
    expect(editKeys.length).toBe(PAGE_EDIT_KEYS.length + 2);
    for (const entry of editKeys) {
      const view = entry.key.slice(0, -"-edit".length);
      expect(isPermission(view), entry.key).toBe(true);
      expect(entry.href, entry.key).toBeUndefined();
      expect(entry.requires, entry.key).toContain(view);
      const page = pageOf(entry.key);
      expect(page && permissionEntry(page).href, entry.key).toBeTruthy();
      expect(applyRequires([entry.key]).has(page!), entry.key).toBe(true);
      expect(entry.label, entry.key).toMatch(/: make changes( \(.+\))?$/);
    }
  });

  it("the tab rows and Refund money rows hang off their page", () => {
    expect(permissionEntry("users-roles").requires).toEqual(["users"]);
    expect(permissionEntry("users-roles-edit").requires).toEqual(["users", "users-roles"]);
    expect(permissionEntry("shipping-couriers").requires).toEqual(["shipping"]);
    expect(permissionEntry("shipping-couriers-edit").requires).toEqual(["shipping", "shipping-couriers"]);
    expect(permissionEntry("campaigns-send").requires).toEqual(["campaigns", "campaigns-edit"]);
    expect(permissionEntry("orders-refund")).toMatchObject({ label: "Refund money (Orders page)", requires: ["orders", "orders-edit"] });
    expect(permissionEntry("returns-refund")).toMatchObject({ label: "Refund money (Returns page)", requires: ["returns", "returns-edit"] });
    expect(isPermission("campaigns-send-edit")).toBe(false);
    expect(isPermission("orders-refund-edit")).toBe(false);
  });

  it("customers-edit, customer-import and categories are as they were", () => {
    expect(permissionEntry("customers-edit")).toMatchObject({ label: "Customers: make changes (Customers page)", requires: ["customers"] });
    expect(permissionEntry("customer-import")).toMatchObject({ label: "Customer import (Customers page)", requires: ["customers", "customers-edit"] });
    expect(permissionEntry("categories")).toMatchObject({ label: "Categories (Products tab)", requires: ["products"] });
    expect(permissionEntry("customer-fittings").requires).toEqual(["customers", "customers-edit"]);
  });

  it("Staff work is a View-only key under Roles that also needs Results", () => {
    expect(permissionEntry("users-staff-work")).toMatchObject({
      surface: "admin-panel",
      label: "Staff work on Results",
      requires: ["users-roles", "results"],
      unlocks: "See which Staff profile measured, built, took payment for or changed each Result",
    });
    expect(permissionEntry("users-staff-work").href).toBeUndefined();
    expect(isPermission("users-staff-work-edit")).toBe(false);
    expect([...applyRequires(["users-staff-work"])].sort()).toEqual(["results", "users", "users-roles", "users-staff-work"]);
  });

  it("a grants_all role holds every new key; a stored custom role holds only what it lists", () => {
    const NEW_KEYS = [
      ...PAGE_EDIT_KEYS.filter((k) => k !== "customers-edit"),
      "users-roles", "users-roles-edit", "users-staff-work", "shipping-couriers", "shipping-couriers-edit",
      "campaigns-send", "orders-refund", "returns-refund",
    ];
    const all = permissionsForRoleRow({ grants_all: true, permissions: null });
    for (const key of NEW_KEYS) {
      expect(isPermission(key), key).toBe(true);
      expect(all.has(key as Permission), key).toBe(true);
    }
    expect([...permissionsForRoleRow({ grants_all: false, permissions: ["orders", "not-a-key"] })]).toEqual(["orders"]);
  });

  it("applyRequires closes over chains and isSubset compares sets", () => {
    expect([...applyRequires(["categories"])].sort()).toEqual(["categories", "media", "products"]);
    expect(isSubset(["faq"], ["faq", "forms"])).toBe(true);
    expect(isSubset(["faq", "media"], ["faq"])).toBe(false);
  });
});

describe("deniedPageLabel", () => {
  it("labels an Admin Panel page key and ignores anything else", () => {
    expect(deniedPageLabel("faq")).toBe("FAQ");
    expect(deniedPageLabel("users")).toBe("Users & permissions");
    expect(deniedPageLabel("telegram.google-review-reply")).toBeNull();
    expect(deniedPageLabel("<script>")).toBeNull();
    expect(deniedPageLabel(null)).toBeNull();
  });
});

describe("first-admin bootstrap allowlist", () => {
  it("parses and normalizes a comma-separated list", () => {
    expect(parseBootstrapEmails(" Owner@Example.com , staff@x.io ")).toEqual([
      "owner@example.com",
      "staff@x.io",
    ]);
    expect(parseBootstrapEmails("")).toEqual([]);
    expect(parseBootstrapEmails(undefined)).toEqual([]);
  });

  it("matches emails case-insensitively", () => {
    const allow = parseBootstrapEmails("owner@example.com");
    expect(isBootstrapEmail("OWNER@example.com", allow)).toBe(true);
    expect(isBootstrapEmail("intruder@example.com", allow)).toBe(false);
  });
});

describe("admin_roles seed (slice 03)", () => {
  const migration = (name: string) => readFileSync(join(process.cwd(), "supabase", "migrations", name), "utf8");
  const SQL = migration("20261004100000_admin_roles.sql");
  const seeded = (key: string) => {
    const m = SQL.match(new RegExp(`\\('${key}',[^]*?array\\[([^\\]]*)\\]`));
    return m ? [...m[1].matchAll(/'([a-z.-]+)'/g)].map((k) => k[1]) : null;
  };

  const CUSTOMERS_EDIT = migration("20261020102000_customers_edit_permission.sql");
  const RETIRED_PAGES = migration("20261202100000_retire_showroom_and_shopify_link_keys.sql");
  const RETIRED_KEYS = ["showroom", "shopify-link"];
  const STAFF_FITTINGS = migration("20261215100000_staff_fitting_records.sql");
  const withKey = (keys: string[], holding: string, gains: string) =>
    keys.includes(holding) && !keys.includes(gains) ? [...keys, gains] : keys;
  const afterDataMigrations = (keys: string[]) =>
    withKey(withKey(keys, "customers", "customers-edit"), "customers-edit", "customer-fittings").filter(
      (k) => !RETIRED_KEYS.includes(k),
    );

  it.each([
    ["manager", "manager"],
    ["fulfilment", "staff"],
    ["viewer", "viewer"],
  ] as const)("seeds %s with the code matrix's %s list, after the data migrations and the View/Edit day-one keys", (key, legacy) => {
    const stored = afterDataMigrations(seeded(key) ?? []).filter(isPermission);
    expect([...withDayOneKeys(stored)].sort()).toEqual([...ROLE_PERMISSIONS[legacy]].sort());
  });

  it("the customers-edit migration adds the key to every custom role holding customers, once", () => {
    const sql = CUSTOMERS_EDIT.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
    expect(sql).toBe(
      "update admin_roles set permissions = array_append(permissions, 'customers-edit') " +
        "where not grants_all and 'customers' = any(permissions) and not 'customers-edit' = any(permissions);",
    );
  });

  it("the customer-fittings migration gives the key to every role holding customers-edit, once", () => {
    const sql = STAFF_FITTINGS.replace(/--.*$/gm, "").replace(/\s+/g, " ");
    expect(sql).toContain(
      "update admin_roles set permissions = array_append(permissions, 'customer-fittings') " +
        "where 'customers-edit' = any (permissions) and not ('customer-fittings' = any (permissions));",
    );
  });

  it("the retired-pages migration takes showroom and shopify-link out of every role holding one", () => {
    const sql = RETIRED_PAGES.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
    expect(sql).toBe(
      "update admin_roles set permissions = array_remove(array_remove(permissions, 'showroom'), 'shopify-link') " +
        "where permissions && array['showroom', 'shopify-link'];",
    );
  });

  it("seeds owner and admin as grants_all system roles", () => {
    expect(SQL).toMatch(/\('owner', 'Owner', '[^']*', true, true, '\{\}'\)/);
    expect(SQL).toMatch(/\('admin', 'Admin', '[^']*', true, true, '\{\}'\)/);
  });

  it("every seeded key is a catalog key", () => {
    for (const key of ["manager", "fulfilment", "viewer"]) {
      for (const k of afterDataMigrations(seeded(key) ?? [])) expect(isPermission(k), `${key} → ${k}`).toBe(true);
    }
  });
});
