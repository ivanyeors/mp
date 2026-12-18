import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { CHAT_AI_DEFAULTS, chatAiSettingsToRows } from "@/lib/ai/chat-settings";

const h = vi.hoisted(() => ({ db: {} as FakeDb, settingsDown: false, configured: true }));

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () =>
    h.settingsDown
      ? { from: () => ({ select: () => ({ in: async () => ({ data: null, error: { message: "settings down" } }) }) }) }
      : fakeSupabaseAdmin(h.db),
}));
vi.mock("@/lib/ai/claude", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/claude")>()),
  claudeConfigured: async () => h.configured,
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => null, getAuthIdentity: async () => null }));

const { GET } = await import("../route");

const tuesdayOnly = JSON.stringify([[], [], [{ start: "10:00", end: "19:00" }], [], [], [], []]);

beforeEach(() => {
  h.settingsDown = false;
  h.configured = true;
  h.db = { site_settings: [{ key: "appointments_availability", value: tuesdayOnly }] };
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("GET /api/support/chat, Team hours", () => {
  it("tells an anonymous visitor the team is open inside Team hours", async () => {
    vi.setSystemTime(new Date("2026-12-15T02:30:00Z"));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signedIn: false, ai: false, team: { open: true, closesAt: "2026-12-15T11:00:00.000Z", nextOpening: "2026-12-22T02:00:00.000Z" } });
  });

  it("tells an anonymous visitor when the team is back outside Team hours", async () => {
    vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
    const res = await GET();
    expect(await res.json()).toEqual({ signedIn: false, ai: false, team: { open: false, closesAt: null, nextOpening: "2026-12-22T02:00:00.000Z" } });
  });

  it("answers team: null, not a 500, when the settings can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.settingsDown = true;
    vi.setSystemTime(new Date("2026-12-15T02:30:00Z"));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signedIn: false, ai: false, team: null });
  });
});

describe("GET /api/support/chat, whether every new chat gets the AI", () => {
  const withShare = (enabled: boolean, sharePercent: number) => {
    h.db.site_settings = [...h.db.site_settings, ...chatAiSettingsToRows({ ...CHAT_AI_DEFAULTS, enabled, sharePercent })];
    h.db.support_chat_ai_testers = [];
  };

  it("says no at a 25% share, so the launcher keeps the neutral copy", async () => {
    withShare(true, 25);
    expect(await (await GET()).json()).toMatchObject({ ai: false });
  });

  it("says yes at 100% with the switch on, and no with it off", async () => {
    withShare(true, 100);
    expect(await (await GET()).json()).toMatchObject({ ai: true });
    h.db.site_settings = [{ key: "appointments_availability", value: tuesdayOnly }];
    withShare(false, 100);
    expect(await (await GET()).json()).toMatchObject({ ai: false });
  });

  it("says no at 100% with the switch on while Claude is not configured, since every chat would go to the team", async () => {
    withShare(true, 100);
    h.configured = false;
    expect(await (await GET()).json()).toMatchObject({ ai: false });
  });
});
