// @vitest-environment jsdom
import { byLabel, click, settle, typeField } from "@/components/block-editor/__tests__/dom";
import { act, isValidElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db as FakeDb) };
});
vi.mock("@/lib/results/admin/queue-counts", () => ({ loadQueueCounts: vi.fn(async () => ({ ok: true, counts: {} })) }));
vi.mock("@/lib/results/admin/queue-page", () => ({ listQueuePage: vi.fn(async () => ({ status: 500, body: {} })) }));
vi.mock("@/lib/staff/admin", () => ({
  listStaffProfiles: vi.fn(async () => []),
  withoutLoginEmails: (rows: unknown[]) => rows,
  createStaffProfile: vi.fn(),
  defaultProfileName: (email: string) => email,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../results-client", () => ({
  default: ({ canEdit }: { canEdit: boolean }) => <section data-results-table data-can-edit={String(canEdit)} />,
}));

const { default: ResultsRoute } = await import("../page");
const slaRoute = await import("@/app/api/results/sla-settings/route");

const role = (id: string, permissions: string[]) => ({
  id,
  key: id,
  name: id,
  is_system: false,
  grants_all: false,
  permissions,
});

function signInWith(permissions: string[]) {
  h.identity = { id: "auth-1", email: "lead@mpillow.test" };
  h.db.admin_roles = [role("r-custom", permissions)];
  h.db.admin_users = [
    { id: "m-1", email: "lead@mpillow.test", role_id: "r-custom", is_active: true, auth_user_id: "auth-1" },
  ];
}

beforeEach(() => {
  h.db = {
    site_settings: [
      { key: "results_sla_working_days", value: "7" },
      { key: "results_sla_ops_email", value: "ops@mpillow.test" },
      { key: "results_auth_hold_enabled", value: "false" },
    ],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/results/sla-settings" && init?.method === "PUT") {
        return slaRoute.PUT(new Request(`http://x${url}`, init));
      }
      if (url === "/api/results/sla-settings") return slaRoute.GET();
      throw new Error(`unexpected fetch ${url}`);
    }),
  );
});

let root: Root | null = null;
let host: HTMLElement;
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const params = Promise.resolve({ lang: "en-US" });
const stored = (key: string) => h.db.site_settings.find((r) => r.key === key)?.value;

describe("Review SLA on the Results page", () => {
  it("opens and saves for a role with Results Edit and not API configs", async () => {
    signInWith(["results", "results-edit"]);
    const page = await ResultsRoute({ params });
    expect(isValidElement(page)).toBe(true);

    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(page as ReactElement));
    await settle();

    expect(host.querySelector("[data-results-table]")?.getAttribute("data-can-edit")).toBe("true");
    expect(host.querySelector("h2")?.textContent).toBe("Review SLA");
    await click(byLabel("Toggle Review SLA")!);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector<HTMLInputElement>("#sla-ops-email")?.value).toBe("ops@mpillow.test");
    expect(host.querySelector<HTMLInputElement>("#sla-days")?.value).toBe("7");
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();

    typeField(host.querySelector<HTMLInputElement>("#sla-ops-email")!, "night@mpillow.test");
    await click(byLabel("Save settings")!);
    await settle();

    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(init?.method).toBe("PUT");
    expect(await vi.mocked(fetch).mock.results[0]!.value.then((r: Response) => r.status)).toBe(200);
    expect(stored("results_sla_ops_email")).toBe("night@mpillow.test");
    expect(stored("results_sla_working_days")).toBe("7");
    expect(stored("results_auth_hold_enabled")).toBe("false");
  });

  it("is refused to a role with API configs and not Results, read and save", async () => {
    signInWith(["api-configs"]);
    expect((await slaRoute.GET()).status).toBe(403);
    const put = await slaRoute.PUT(
      new Request("http://x/api/results/sla-settings", { method: "PUT", body: JSON.stringify({ workingDays: 3 }) }),
    );
    expect(put.status).toBe(403);
    expect(stored("results_sla_working_days")).toBe("7");
    await expect(ResultsRoute({ params })).rejects.toThrow("settings?denied=results");
  });

  it("reads and saves for a role with Results", async () => {
    signInWith(["results"]);
    const get = await slaRoute.GET();
    expect(get.status).toBe(200);
    expect((await get.json()).settings).toMatchObject({ workingDays: 7, opsEmail: "ops@mpillow.test", authHoldEnabled: false });
  });

  it("shows a View-only role the settings read-only and refuses its save", async () => {
    signInWith(["results"]);
    const page = await ResultsRoute({ params });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(page as ReactElement));
    await settle();

    expect(host.querySelector("[data-results-table]")?.getAttribute("data-can-edit")).toBe("false");
    await click(byLabel("Toggle Review SLA")!);
    expect(host.querySelector<HTMLInputElement>("#sla-ops-email")?.value).toBe("ops@mpillow.test");
    expect(host.querySelector<HTMLInputElement>("#sla-ops-email")?.matches(":disabled")).toBe(true);
    expect(host.querySelector<HTMLInputElement>("#sla-days")?.matches(":disabled")).toBe(true);
    expect(byLabel("Save settings")).toBeNull();

    const put = await slaRoute.PUT(
      new Request("http://x/api/results/sla-settings", { method: "PUT", body: JSON.stringify({ workingDays: 3 }) }),
    );
    expect(put.status).toBe(403);
    expect(stored("results_sla_working_days")).toBe("7");
  });
});
