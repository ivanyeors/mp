import { isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  identity: null as { id: string; email: string } | null,
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  usePathname: () => "/en-sg/settings/general",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db as FakeDb) };
});
vi.mock("@/lib/settings/api-configs", () => ({
  readApiConfigs: vi.fn(async () => []),
  toClientApiConfig: (row: unknown) => row,
}));
vi.mock("@/lib/ai/claude", () => ({ claudeCredentialSource: vi.fn(async () => null) }));
vi.mock("@/lib/ai/usage", () => ({ readAiUsageThisMonth: vi.fn(async () => null) }));
vi.mock("@/lib/ai/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/settings")>()),
  readAiWritingSettings: vi.fn(async () => ({ ok: false, error: "not read in this test" })),
  readChatAiSettings: vi.fn(async () => ({ ok: false, error: "not read in this test" })),
}));

const { default: GeneralSettingsRoute } = await import("../page");

beforeEach(() => {
  h.identity = { id: "auth-1", email: "ops@mpillow.test" };
  h.db = {
    admin_roles: [
      { id: "r-int", key: "integrations", name: "Integrations", is_system: false, grants_all: false, permissions: ["api-configs"] },
    ],
    admin_users: [{ id: "m-1", email: "ops@mpillow.test", role_id: "r-int", is_active: true, auth_user_id: "auth-1" }],
  };
});

describe("General page", () => {
  it("renders for a role with API configs and not Results, without the Review SLA section", async () => {
    const page = await GeneralSettingsRoute({ params: Promise.resolve({ lang: "en-US" }) });
    expect(isValidElement(page)).toBe(true);
    const html = renderToStaticMarkup(page as ReactElement);

    const headings = [...html.matchAll(/<h[12][^>]*>([^<]*)</g)].map((m) => m[1]?.trim());
    expect(headings).toEqual(expect.arrayContaining(["API configurations", "AI writing", "Website chat AI"]));
    expect(headings).not.toContain("Review SLA");
    expect(html).not.toContain("Review SLA");
    expect(html).not.toContain("sla-ops-email");
  });
});
