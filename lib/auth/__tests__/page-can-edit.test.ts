import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Permission } from "@/lib/auth/permissions";

const h = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async () => ({
    memberId: "m1",
    isOwner: false,
    grantsAll: false,
    permissions: h.permissions,
  })),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/settings/api-configs", () => ({ readApiConfigs: async () => [], toClientApiConfig: (r: unknown) => r }));
vi.mock("@/lib/ai/claude", () => ({ claudeCredentialSource: async () => null }));
vi.mock("@/lib/ai/usage", () => ({ readAiUsageThisMonth: async () => null }));
vi.mock("@/lib/ai/settings", () => ({
  readAiWritingSettings: async () => ({ ok: false, error: "not read" }),
  readChatAiSettings: async () => ({ ok: false, error: "not read" }),
}));
vi.mock("@/lib/auth/members", () => ({ listMembers: async () => [], listRoles: async () => [] }));
vi.mock("@/lib/staff/admin", () => ({ listStaffProfiles: async () => [] }));
vi.mock("@/lib/telegram/operators", () => ({ listTelegramLinks: async () => [] }));
vi.mock("@/lib/appointments/settings-store", () => ({ getAppointmentSettings: async () => null }));
vi.mock("@/lib/locations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/locations")>()),
  getLocations: async () => [],
}));

type Page = (props: { params: Promise<{ lang: string }>; searchParams: Promise<object> }) => Promise<unknown>;
const PAGES: [string, Permission, Permission, () => Promise<{ default: unknown }>][] = [
  ["General", "api-configs", "api-configs-edit", () => import("@/app/[lang]/settings/general/page")],
  ["Users & permissions", "users", "users-edit", () => import("@/app/[lang]/settings/users/page")],
  ["Appointments", "appointments", "appointments-edit", () => import("@/app/[lang]/settings/appointments/page")],
  ["Analytics", "analytics", "analytics-edit", () => import("@/app/[lang]/settings/analytics/page")],
];

async function canEditProp(load: () => Promise<{ default: unknown }>, permissions: Permission[]) {
  h.permissions = new Set(permissions);
  const page = (await load()).default as Page;
  const el = (await page({ params: Promise.resolve({ lang: "en-sg" }), searchParams: Promise.resolve({}) })) as ReactElement<{
    canEdit?: boolean;
  }>;
  return el.props.canEdit;
}

beforeEach(() => {
  h.permissions = new Set();
});

describe("each page hands its client canEdit from its Edit key", () => {
  for (const [name, view, edit, load] of PAGES) {
    it(`${name}: ${view} alone is read-only, ${edit} can edit`, async () => {
      expect(await canEditProp(load, [view])).toBe(false);
      expect(await canEditProp(load, [view, edit])).toBe(true);
    });
  }
});
