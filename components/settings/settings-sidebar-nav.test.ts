import { describe, expect, it } from "vitest";
import { NAV_GROUPS, canOpen, visibleItems } from "@/components/settings/settings-sidebar-nav";
import { buildSettingsBreadcrumbs } from "@/components/settings/settings-breadcrumbs";
import { permissionEntry, permissionForHref, type Permission } from "@/lib/auth/permissions";

const group = (label: string) => NAV_GROUPS.find((g) => g.label === label)!;
const hrefs = (label: string) =>
  group(label).items.flatMap((i) => [i.href, ...(i.items ?? []).map((s) => s.href)]);

describe("the CRM group", () => {
  it("lists the customer loop in the order a customer goes round it", () => {
    expect(group("CRM").items.map((i) => i.href)).toEqual([
      "/settings/customers",
      "/settings/results",
      "/settings/orders",
      "/settings/rma",
      "/settings/campaigns",
    ]);
  });

  it("nests Funnel, then Email templates, under Email campaigns", () => {
    const campaigns = group("CRM").items.find((i) => i.href === "/settings/campaigns")!;
    expect(campaigns.items?.map((s) => s.href)).toEqual(["/settings/campaigns/funnel", "/settings/email-templates"]);
    expect(campaigns.items?.[0].label).toBe("Funnel");
    expect(permissionForHref("/settings/campaigns/funnel")).toBe("campaigns");
    expect(
      buildSettingsBreadcrumbs("/settings/campaigns/funnel", NAV_GROUPS, "Funnel").map((c) => c.label),
    ).toEqual(["Admin Panel", "Email campaigns", "Funnel"]);
    expect(
      buildSettingsBreadcrumbs("/settings/email-templates/order.refund", NAV_GROUPS, "Refund").map((c) => c.label),
    ).toEqual(["Admin Panel", "Email campaigns", "Email templates", "Refund"]);
  });

  it("leaves Store with what is sold and how", () => {
    for (const href of hrefs("CRM")) expect(hrefs("Store"), href).not.toContain(href);
  });

  it("is the same group on Users & permissions → Roles", () => {
    for (const href of hrefs("CRM")) {
      expect(permissionEntry(permissionForHref(href)!).group, href).toBe("CRM");
    }
  });
});

describe("the Company group", () => {
  it("holds Agents, then Assets, as pages of their own", () => {
    expect(group("Company").items.map((i) => [i.href, i.label, i.items])).toEqual([
      ["/settings/company/agents", "Agents", undefined],
      ["/settings/company/assets", "Assets", undefined],
    ]);
  });

  it("took the agents page out of Analytics", () => {
    expect(hrefs("Insights")).toEqual(["/settings/analytics", "/settings/audit-log"]);
    expect(
      buildSettingsBreadcrumbs("/settings/company/agents", NAV_GROUPS).map((c) => c.label),
    ).toEqual(["Admin Panel", "Agents"]);
  });

  it("is the same group on Users & permissions → Roles", () => {
    for (const href of hrefs("Company")) {
      expect(permissionEntry(permissionForHref(href)!).group, href).toBe("Company");
    }
  });

  it("shows a role only the Company page it holds", () => {
    const shown = (permissions: Permission[]) => visibleItems(group("Company").items, permissions).map((i) => i.href);
    expect(shown(["company-assets"])).toEqual(["/settings/company/assets"]);
    expect(shown(["company"])).toEqual(["/settings/company/agents"]);
  });
});

describe("visibleItems", () => {
  const crm = group("CRM").items;
  const shown = (permissions: Permission[]) =>
    visibleItems(crm, permissions).map((i) => [i.href, (i.items ?? []).map((s) => s.href)]);

  it("shows a parent with the children the role holds", () => {
    expect(shown(["campaigns", "email-templates"])).toEqual([
      ["/settings/campaigns", ["/settings/campaigns/funnel", "/settings/email-templates"]],
    ]);
    expect(shown(["campaigns"])).toEqual([["/settings/campaigns", ["/settings/campaigns/funnel"]]]);
  });

  it("lifts a child up when the role cannot open its parent", () => {
    expect(shown(["email-templates"])).toEqual([["/settings/email-templates", []]]);
  });

  it("hides what the role does not hold", () => {
    expect(shown(["orders"])).toEqual([["/settings/orders", []]]);
    expect(shown([])).toEqual([]);
  });
});

describe("breadcrumb links", () => {
  it("leaves Email campaigns a label for a role holding Email templates alone", () => {
    const crumbs = buildSettingsBreadcrumbs("/settings/email-templates", NAV_GROUPS);
    const linked = (permissions: Permission[]) =>
      crumbs.slice(0, -1).map((c) => [c.label, Boolean(c.href && canOpen(c.href, permissions))]);
    expect(linked(["email-templates"])).toEqual([
      ["Admin Panel", true],
      ["Email campaigns", false],
    ]);
    expect(linked(["email-templates", "campaigns"])).toEqual([
      ["Admin Panel", true],
      ["Email campaigns", true],
    ]);
  });
});
