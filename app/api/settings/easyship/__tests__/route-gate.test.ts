import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { DEFAULT_SETTINGS } from "@/lib/easyship/schema";
import { DEFAULT_SHIPPING_SETTINGS } from "@/lib/shipping/settings";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
  writes: [] as unknown[],
  syncs: 0,
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("@/lib/easyship/store", () => {
  const config = () => ({ settings: DEFAULT_SETTINGS, sync: { last_at: null, report: null, webhook_secret_token: null, easyship_company_id: null } });
  return {
    readEasyshipConfig: vi.fn(async () => config()),
    readSenderAddress: vi.fn(async () => null),
    writeEasyshipConfig: vi.fn(async (patch: unknown) => {
      h.writes.push(patch);
      return config();
    }),
  };
});
vi.mock("@/lib/easyship/sync", () => ({
  webhookEndpoint: () => null,
  readLiveSnapshot: vi.fn(async () => undefined),
  syncEasyship: vi.fn(async () => {
    h.syncs += 1;
    return { report: { ok: true, finished_at: "2026-12-21T00:00:00Z", steps: [] } };
  }),
}));

const easyship = await import("../route");
const shippingSettings = await import("@/app/api/shop/shipping/settings/route");

const TOKEN = "sync-token-for-tests";
const send = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request("https://x.test/api/settings/easyship", {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const signIn = (id: string) => (h.identity = { id: `auth-${id}`, email: `${id}@x.test` });
const member = (id: string, roleId: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
});
const role = (id: string, permissions: string[]) => ({
  id,
  key: id,
  name: id,
  is_system: false,
  grants_all: false,
  permissions,
});

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  process.env.EASYSHIP_SYNC_TOKEN = TOKEN;
  h.identity = null;
  h.writes = [];
  h.syncs = 0;
  h.db = {
    admin_roles: [
      role("r-shipping-edit", ["shipping", "shipping-edit"]),
      role("r-couriers-view", ["shipping", "shipping-couriers"]),
      role("r-couriers-edit", ["shipping", "shipping-couriers", "shipping-couriers-edit"]),
    ],
    admin_users: [
      member("methods", "r-shipping-edit"),
      member("looker", "r-couriers-view"),
      member("courier", "r-couriers-edit"),
    ],
    shipping_settings: [],
  };
});

afterAll(() => {
  delete process.env.EASYSHIP_SYNC_TOKEN;
});

const forbidden = async (res: Response) => {
  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({ error: "You don't have permission to change this" });
};

describe("Shipping › Couriers: writes check shipping-couriers-edit", () => {
  it("Shipping Edit without Couriers Edit gets 403 on the courier settings PUT, sync and connection settings", async () => {
    signIn("methods");
    await forbidden(await easyship.PUT(send("PUT", DEFAULT_SETTINGS)));
    await forbidden(await easyship.POST(send("POST", { action: "sync" })));
    await forbidden(await shippingSettings.PUT(send("PUT", DEFAULT_SHIPPING_SETTINGS)));
    expect(h.writes).toEqual([]);
    expect(h.syncs).toBe(0);
    expect(h.db.shipping_settings).toEqual([]);
  });

  it("Shipping Edit without the Couriers tab can't read the courier settings either", async () => {
    signIn("methods");
    await forbidden(await easyship.GET(send("GET")));
    await forbidden(await shippingSettings.GET());
  });

  it("Couriers View reads but gets 403 on every write", async () => {
    signIn("looker");
    expect((await easyship.GET(send("GET"))).status).toBe(200);
    expect((await shippingSettings.GET()).status).toBe(200);
    await forbidden(await easyship.PUT(send("PUT", DEFAULT_SETTINGS)));
    await forbidden(await easyship.POST(send("POST", { action: "sync" })));
    await forbidden(await shippingSettings.PUT(send("PUT", DEFAULT_SHIPPING_SETTINGS)));
    expect(h.writes).toEqual([]);
  });

  it("Couriers Edit is served", async () => {
    signIn("courier");
    const res = await easyship.PUT(send("PUT", DEFAULT_SETTINGS));
    expect(res.status).toBe(200);
    expect(h.writes).toHaveLength(2);
    expect(h.syncs).toBe(1);
    const settings = await shippingSettings.PUT(send("PUT", DEFAULT_SHIPPING_SETTINGS));
    expect(settings.status).toBe(200);
    expect(h.db.shipping_settings).toHaveLength(1);
  });

  it("the easyship skill's sync token is still served with no session", async () => {
    const res = await easyship.PUT(send("PUT", DEFAULT_SETTINGS, { Authorization: `Bearer ${TOKEN}` }));
    expect(res.status).toBe(200);
    expect(h.syncs).toBe(1);
  });
});
