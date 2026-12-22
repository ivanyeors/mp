import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_AI_DEFAULTS, type ChatAiSettings } from "@/lib/ai/chat-settings";
import type { ChatAiSaveResult } from "@/lib/ai/settings";

const h = vi.hoisted(() => ({
  permissions: new Set<string>(),
  stored: null as ChatAiSettings | null,
  reads: 0,
  readFailsFrom: Infinity,
  saveResult: { ok: true } as ChatAiSaveResult,
  save: vi.fn(),
  audit: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminContext: vi.fn(async (p: string) => {
    if (!h.permissions.has(p)) throw new Response(JSON.stringify({ error: "You don't have permission to change this" }), { status: 403 });
    return { memberId: "m1", userId: "u1", email: "owner@example.com", permissions: h.permissions };
  }),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.audit }));
vi.mock("@/lib/cache/invalidate", () => ({ invalidateTag: h.invalidate }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/ai/settings", () => ({
  readChatAiSettings: vi.fn(async () =>
    ++h.reads >= h.readFailsFrom
      ? { ok: false, error: "Couldn't read the website chat AI settings. Try again.", settings: CHAT_AI_DEFAULTS }
      : { ok: true, settings: h.stored ?? CHAT_AI_DEFAULTS },
  ),
  saveChatAiSettings: vi.fn(async (_admin: unknown, s: ChatAiSettings) => {
    h.save(s);
    return h.saveResult;
  }),
}));

const { PUT } = await import("../route");
const put = (body: unknown) =>
  PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));

const on: ChatAiSettings = { ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 10, testEmails: ["old1@example.com", "old2@example.com"] };
const onWithoutEmails = Object.fromEntries(Object.entries(on).filter(([k]) => k !== "testEmails"));

beforeEach(() => {
  vi.clearAllMocks();
  h.permissions = new Set(["api-configs", "api-configs-edit"]);
  h.stored = null;
  h.reads = 0;
  h.readFailsFrom = Infinity;
  h.saveResult = { ok: true };
});

describe("website chat AI settings route", () => {
  it("gives a user without api-configs-edit 403 and saves nothing, even with api-configs", async () => {
    h.permissions = new Set(["api-configs"]);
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

  it("refuses an email over 320 characters with a 400 that changes nothing", async () => {
    const res = await put({ ...on, testEmails: [`${"a".repeat(309)}@example.com`] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "An email can be at most 320 characters.", field: "testEmails.0" });
    expect(h.save).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("saves a valid body, audits it once with a count of the emails, and clears the settings cache", async () => {
    h.stored = on;
    const body = { ...on, sharePercent: 20, testEmails: [" Owner@Example.com ", "tester@example.com", "third@example.com"] };
    const saved = { ...body, testEmails: ["owner@example.com", "tester@example.com", "third@example.com"] };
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
        before: { ...onWithoutEmails, testEmailCount: 2 },
        after: { ...onWithoutEmails, sharePercent: 20, testEmailCount: 3 },
      }),
    );
    const payload = h.audit.mock.calls[0][0];
    expect(JSON.stringify({ ...payload, actor: null })).not.toContain("@");
  });

  it("does not save over settings it could not read", async () => {
    h.readFailsFrom = 1;
    const res = await put({ ...CHAT_AI_DEFAULTS, enabled: true });
    expect(res.status).toBe(500);
    expect(h.save).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("audits nothing when the save changed nothing", async () => {
    h.saveResult = { ok: false, error: "Couldn't save the website chat AI settings. Nothing was changed.", wrote: "nothing" };
    const res = await put(on);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Couldn't save the website chat AI settings. Nothing was changed.", aiOff: false });
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("says AI replies are off when the testing emails fail to save, and audits from what the save wrote, without reading again", async () => {
    h.stored = on;
    h.readFailsFrom = 2;
    h.saveResult = { ok: false, error: "Couldn't save the testing emails, so AI replies to new website chats are off for now. Save again to finish.", wrote: "switch_off" };
    const res = await put({ ...on, sharePercent: 30, testEmails: ["new@example.com"] });
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: expect.stringMatching(/testing emails.*off for now/), aiOff: true });
    expect(h.audit).toHaveBeenCalledTimes(1);
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        before: { ...onWithoutEmails, testEmailCount: 2 },
        after: { ...onWithoutEmails, enabled: false, sharePercent: 30, testEmailCount: 2 },
      }),
    );
    expect(JSON.stringify(h.audit.mock.calls[0][0].after)).not.toContain("@");
  });

  it("audits the new list and the switch off when switching on fails", async () => {
    h.stored = on;
    h.readFailsFrom = 2;
    h.saveResult = { ok: false, error: "Couldn't switch AI replies to new website chats on, so they are off for now. Save again to finish.", wrote: "switch_off_and_list" };
    const res = await put({ ...on, testEmails: ["new@example.com"] });
    expect(res.status).toBe(500);
    expect((await res.json()).aiOff).toBe(true);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ after: { ...onWithoutEmails, enabled: false, testEmailCount: 1 } }));
  });
});
