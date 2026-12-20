import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  hasPermission,
  permissionEntry,
  permissionsForRoleRow,
  ROLE_PERMISSIONS,
  type Permission,
} from "@/lib/auth/permissions";

const h = vi.hoisted(() => ({ permissions: new Set<string>(), history: [] as unknown[], consent: null as unknown }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async (permission: string) => {
    if (!h.permissions.has(permission)) throw new Error(`REDIRECT /settings?denied=${permission}`);
    return { permissions: h.permissions };
  }),
  assertAdmin: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: vi.fn() }));
vi.mock("../history", () => ({ loadImportHistory: vi.fn(async () => h.history) }));
vi.mock("../consent-counts", () => ({ loadDefaultConsentCounts: vi.fn(async () => h.consent) }));
vi.mock("@/lib/ecommerce/admin/customers", () => ({
  listAdminCustomers: vi.fn(async () => ({ ok: true, rows: [], total: 0, page: 1, limit: 20 })),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/customers",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const { default: ImportPage } = await import("../page");
const { default: CustomersPage } = await import("../../page");
const { CustomersPageTabs } = await import("../../customers-page-tabs");
const { CustomerImportClient } = await import("../import-client");

const ROLE_ROWS = {
  owner: { grants_all: true, permissions: [] },
  admin: { grants_all: true, permissions: [] },
  manager: { grants_all: false, permissions: ROLE_PERMISSIONS.manager },
  fulfilment: { grants_all: false, permissions: ROLE_PERMISSIONS.staff },
  viewer: { grants_all: false, permissions: ROLE_PERMISSIONS.viewer },
} as const;
type RoleKey = keyof typeof ROLE_ROWS;

const signInAs = (role: RoleKey) => {
  h.permissions = new Set(permissionsForRoleRow(ROLE_ROWS[role]));
};
const params = Promise.resolve({ lang: "en-US" });

beforeEach(() => vi.clearAllMocks());

describe("customer-import in the catalog", () => {
  it("is a tab of the Customers page that requires customers-edit", () => {
    expect(permissionEntry("customer-import" as Permission)).toMatchObject({
      label: "Customer import (Customers page)",
      group: "CRM",
      surface: "admin-panel",
      requires: ["customers", "customers-edit"],
    });
    expect(permissionEntry("customer-import").href).toBeUndefined();
  });

  it("is held by Owner and Admin only", () => {
    for (const role of Object.keys(ROLE_ROWS) as RoleKey[]) {
      const held = permissionsForRoleRow(ROLE_ROWS[role]);
      expect(hasPermission({ permissions: held }, "customer-import"), role).toBe(role === "owner" || role === "admin");
    }
  });
});

describe("/settings/customers/import", () => {
  it.each(["manager", "fulfilment", "viewer"] as const)("sends %s to the denied page", async (role) => {
    signInAs(role);
    await expect(ImportPage({ params })).rejects.toThrow("REDIRECT /settings?denied=customer-import");
  });

  it.each(["owner", "admin"] as const)("opens for %s, with the import history", async (role) => {
    signInAs(role);
    h.history = [{ id: "b1" }];
    h.consent = { imported: 3 };
    const page = (await ImportPage({ params })) as ReactElement<{ history: unknown; consent: unknown }>;
    expect(page.type).toBe(CustomerImportClient);
    expect(page.props.history).toEqual([{ id: "b1" }]);
    expect(page.props.consent).toEqual({ imported: 3 });
  });

  it("asks for Shopify's unsubscribed list before subscribing anyone (ADR 0039)", () => {
    const consent = {
      imported: 1240,
      alreadySubscribed: 312,
      toSubscribe: 905,
      stayUnsubscribed: 23,
      listed: 0,
      listedCustomers: 0,
      toUnsubscribe: 0,
    };
    const html = renderToStaticMarkup(<CustomerImportClient consent={consent} />);
    expect(html).toContain("Subscribe imported customers");
    expect(html).toContain("905</span> of 1,240 imported customers are not subscribed yet");
    expect(html).toContain("Shopify&#x27;s unsubscribed list");
    expect(html).toContain("Nobody has unsubscribed in Shopify");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Subscribe 905 customers<\/button>/);
  });

  it("shows no subscribe card before anyone is imported, and says so when it cannot read", () => {
    const none = { imported: 0, alreadySubscribed: 0, toSubscribe: 0, stayUnsubscribed: 0, listed: 0, listedCustomers: 0, toUnsubscribe: 0 };
    expect(renderToStaticMarkup(<CustomerImportClient consent={none} />)).not.toContain("Subscribe imported customers");
    expect(renderToStaticMarkup(<CustomerImportClient consent={null} />)).toContain(
      "Could not read the imported customers&#x27; marketing choices",
    );
  });

  it("says the file stays in the tab, and offers only a .csv pick", () => {
    const html = renderToStaticMarkup(<CustomerImportClient />);
    expect(html).toContain("The file stays in this tab. It is never uploaded or stored");
    expect(html).toMatch(/type="file"[^>]*accept=".csv"|accept=".csv"[^>]*type="file"/);
  });
});

describe("Import from Shopify on Customers", () => {
  const searchParams = Promise.resolve({});

  it.each(Object.keys(ROLE_ROWS) as RoleKey[])("is offered to %s only when the role holds customer-import", async (role) => {
    signInAs(role);
    if (!h.permissions.has("customers")) {
      await expect(CustomersPage({ params, searchParams })).rejects.toThrow("denied=customers");
      return;
    }
    const page = (await CustomersPage({ params, searchParams })) as ReactElement<{ importHref?: string }>;
    expect(page.props.importHref !== undefined).toBe(role === "owner" || role === "admin");
  });

  it("renders the Import menu only with an importHref (its items: customers-list-top-mount.test.tsx)", () => {
    const tabs = (importHref?: string) =>
      renderToStaticMarkup(
        <CustomersPageTabs initialView="list" canEdit={false} canEditOnlineResult={false} importHref={importHref}>
          <div />
        </CustomersPageTabs>,
      );
    const importMenu = /<button[^>]*aria-haspopup="menu"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Import</;
    expect(tabs("/en/settings/customers/import")).toMatch(importMenu);
    expect(tabs()).not.toMatch(importMenu);
  });
});

describe("Lifecycle and retention link on Customers (PRD-crm-retention-loop 13)", () => {
  const searchParams = Promise.resolve({});
  type ListProps = { retentionHref?: string; returning?: unknown };

  it.each(["owner", "manager", "fulfilment"] as const)("points %s at Analytics' Retention tab only with analytics", async (role) => {
    signInAs(role);
    const page = (await CustomersPage({ params, searchParams })) as ReactElement<{ children: ReactElement<ListProps> }>;
    const list = page.props.children.props;
    expect(list.retentionHref).toBe(role === "fulfilment" ? undefined : "/en-sg/settings/analytics?tab=retention");
    expect("returning" in list).toBe(false);
  });
});
