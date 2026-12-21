import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ permissions: [] as string[] }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: async () => ({ permissions: new Set(h.permissions), userId: "u1", memberId: "m1", grantsAll: false }),
}));
vi.mock("@/lib/ecommerce/admin/customers", () => ({ listAdminCustomers: async () => ({ ok: false, error: "not in this test" }) }));
vi.mock("@/lib/crm/lifecycle-summary-server", () => ({ getLifecycleSummary: async () => null }));
vi.mock("@/lib/crm/segments", () => ({ listSegments: async () => [] }));
vi.mock("@/lib/email-campaigns/store", () => ({ listCampaignFilterOptions: async () => [] }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/crm/telegram-updates-server", () => ({
  readTelegramUpdates: async () => ({
    online_result_held: { enabled: true },
    google_reviews_to_match: { enabled: true },
    new_sign_ups: { enabled: true },
    weekly_summary: { enabled: true, day: "mon" },
  }),
}));
vi.mock("@/lib/site-settings", () => ({ getSiteSettings: async () => ({}) }));
vi.mock("@/lib/aftercare/card-server", () => ({ readAftercareCard: async () => undefined }));

const { default: SettingsCustomersPage } = await import("../page");
const { CustomersPageTabs } = await import("../customers-page-tabs");
const { CustomersClient } = await import("../customers-client");

type Tabs = { canEditOnlineResult: boolean; children: ReactElement<{ canEmail: boolean }> };

async function page(view: "list" | "settings") {
  const element = (await SettingsCustomersPage({
    params: Promise.resolve({ lang: "en-sg" }),
    searchParams: Promise.resolve({ view }),
  })) as ReactElement<Tabs>;
  expect(element.type).toBe(CustomersPageTabs);
  expect(element.props.children.type).toBe(CustomersClient);
  return { onlineResult: element.props.canEditOnlineResult, canEmail: element.props.children.props.canEmail };
}

beforeEach(() => {
  h.permissions = [];
});

describe("the Customers page offers writes on other pages only with their Edit key", () => {
  it.each([
    [["customers", "customers-edit"], false],
    [["customers", "customers-edit", "results"], false],
    [["customers", "results", "results-edit"], false],
    [["customers", "customers-edit", "results", "results-edit"], true],
  ])("with %j, the online Result Telegram switch is enabled: %s", async (permissions, enabled) => {
    h.permissions = permissions;
    expect((await page("settings")).onlineResult).toBe(enabled);
  });

  it.each([
    [["customers"], false],
    [["customers", "campaigns"], false],
    [["customers", "campaigns", "campaigns-edit"], true],
  ])("with %j, a segment links to a new campaign: %s", async (permissions, linked) => {
    h.permissions = permissions;
    expect((await page("list")).canEmail).toBe(linked);
  });
});
