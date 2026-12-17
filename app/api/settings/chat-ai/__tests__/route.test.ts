import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_AI_DEFAULTS, type ChatAiSettings } from "@/lib/ai/chat-settings";

const h = vi.hoisted(() => ({
  permissions: new Set<string>(),
  stored: null as ChatAiSettings | null,
  readFails: false,
  saveFailsAfterSwitchingOff: false,
  save: vi.fn(),
  audit: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminContext: vi.fn(async (p: string) => {
    if (!h.permissions.has(p)) throw new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    return { memberId: "m1", userId: "u1", email: "owner@example.com", permissions: h.permissions };
  }),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.audit }));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: h.invalidate }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/ai/settings", () => ({
  readChatAiSettings: vi.fn(async () =>
    h.readFails
      ? { ok: false, error: "Couldn't read the website chat AI settings. Try again.", settings: CHAT_AI_DEFAULTS }
      : { ok: true, settings: h.stored ?? CHAT_AI_DEFAULTS },
  ),
  saveChatAiSettings: vi.fn(async (_admin: unknown, s: ChatAiSettings) => {
    h.save(s);
    if (h.saveFailsAfterSwitchingOff) {
      h.stored = { ...(h.stored ?? CHAT_AI_DEFAULTS), enabled: false };
      throw new Error("Couldn't save the testing emails, so AI replies to new website chats are now off. Try saving again.");
    }
    h.stored = s;
  }),
}));

const { PUT } = await import("../route");
const put = (body: unknown) =>
  PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));

beforeEach(() => {
  vi.clearAllMocks();
  h.permissions = new Set(["api-configs"]);
  h.stored = null;
  h.readFails = false;
  h.saveFailsAfterSwitchingOff = false;
});

describe("website chat AI settings route", () => {
  it("gives a user without api-configs 403 and saves nothing", async () => {
    h.permissions = new Set(["campaigns"]);
    expect((await put({ ...CHAT_AI_DEFAULTS, enabled: true })).status).toBe(403);
    expect(h.save).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("refuses a share above 100", async () => {
    const res = await put({ ...CHAT_AI_DEFAULTS, sharePercent: 101 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "At most 100.", field: "sharePercent" });
    expect(h.save).not.toHaveBeenCalled();
  });

  it("refuses a malformed test email", async () => {
    const res = await put({ ...CHAT_AI_DEFAULTS, testEmails: ["owner@"] });
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("testEmails.0");
    expect(h.save).not.toHaveBeenCalled();
  });

  it("saves a valid body, audits it once and clears the settings cache", async () => {
    const body = { ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 10, testEmails: [" Owner@Example.com "] };
    const saved = { ...body, testEmails: ["owner@example.com"] };
    const res = await put(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, settings: saved });
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(h.save).toHaveBeenCalledWith(saved);
    expect(h.invalidate).toHaveBeenCalledWith("site-settings");
    expect(h.audit).toHaveBeenCalledTimes(1);
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "settings.chat_ai",
        entityType: "site_setting",
        entityId: "chat_ai",
        before: CHAT_AI_DEFAULTS,
        after: saved,
      }),
    );
  });

  it("does not save over settings it could not read", async () => {
    h.readFails = true;
    const res = await put({ ...CHAT_AI_DEFAULTS, enabled: true });
    expect(res.status).toBe(500);
    expect(h.save).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("says so when the testing emails fail to save, and audits the switch going off", async () => {
    const on = { ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 10 };
    h.stored = on;
    h.saveFailsAfterSwitchingOff = true;
    const res = await put({ ...on, testEmails: ["new@example.com"] });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toMatch(/testing emails.*now off/);
    expect(body.settings).toEqual({ ...on, enabled: false });
    expect(h.audit).toHaveBeenCalledTimes(1);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ before: on, after: { ...on, enabled: false } }));
  });
});
