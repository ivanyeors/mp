import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AI_WRITING_DEFAULTS, AI_WRITING_SETTING_KEYS, aiWritingSettingsToRows } from "@/lib/ai/writing-settings";
import { CHAT_AI_DEFAULTS, CHAT_AI_SETTING_KEYS, CHAT_AI_TESTERS_TABLE, chatAiSettingsToRows, type ChatAiSettings } from "@/lib/ai/chat-settings";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.admin }));

const {
  AI_WRITING_READ_FAILED,
  CHAT_AI_READ_FAILED,
  CHAT_AI_TESTERS_SAVE_FAILED,
  CHAT_AI_SWITCH_ON_FAILED,
  readAiWritingSettings,
  readChatAiSettings,
  saveAiWritingSettings,
  saveChatAiSettings,
} = await import("@/lib/ai/settings");

function fakeAdmin(result: { data: { key: string; value: string }[] | null; error: { message: string } | null }) {
  const inKeys = vi.fn(async () => result);
  const upsert = vi.fn(async () => ({ error: result.error }));
  const admin = { from: vi.fn(() => ({ select: () => ({ in: inKeys }), upsert })) } as unknown as SupabaseClient;
  return { admin, inKeys, upsert };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readAiWritingSettings", () => {
  it("reads the six keys as typed settings", async () => {
    const saved = { ...AI_WRITING_DEFAULTS, limitDay: 30, effortDraft: "high" as const };
    const { admin, inKeys } = fakeAdmin({ data: aiWritingSettingsToRows(saved), error: null });
    expect(await readAiWritingSettings(admin)).toEqual({ ok: true, settings: saved });
    expect(inKeys).toHaveBeenCalledWith("key", Object.values(AI_WRITING_SETTING_KEYS));
  });

  it("uses the service-role client when none is passed", async () => {
    h.admin = fakeAdmin({ data: [], error: null }).admin;
    expect(await readAiWritingSettings()).toEqual({ ok: true, settings: AI_WRITING_DEFAULTS });
  });

  it("reads a model removed from the list as the default model", async () => {
    const { admin } = fakeAdmin({ data: [{ key: AI_WRITING_SETTING_KEYS.model, value: "a-model-since-removed" }], error: null });
    const read = await readAiWritingSettings(admin);
    expect(read.ok && read.settings.model).toBe(AI_WRITING_DEFAULTS.model);
  });

  it("turns AI writing off when the read fails, even though it is stored on", async () => {
    const { admin } = fakeAdmin({ data: null, error: { message: "connection reset" } });
    const read = await readAiWritingSettings(admin);
    expect(read).toEqual({ ok: false, error: AI_WRITING_READ_FAILED, settings: { ...AI_WRITING_DEFAULTS, enabled: false } });
    expect(AI_WRITING_READ_FAILED).toBe("Couldn't read the AI writing settings. Try again.");
  });

  it("turns AI writing off when the client throws", async () => {
    const admin = { from: () => { throw new Error("no service role key"); } } as unknown as SupabaseClient;
    const read = await readAiWritingSettings(admin);
    expect(read.ok).toBe(false);
    expect(read.settings.enabled).toBe(false);
  });
});

describe("saveAiWritingSettings", () => {
  it("upserts every key", async () => {
    const { admin, upsert } = fakeAdmin({ data: [], error: null });
    await saveAiWritingSettings(admin, AI_WRITING_DEFAULTS);
    const [savedRows, opts] = upsert.mock.calls[0] as unknown as [{ key: string; value: string }[], unknown];
    expect(savedRows.map(({ key, value }) => ({ key, value }))).toEqual(aiWritingSettingsToRows(AI_WRITING_DEFAULTS));
    expect(opts).toEqual({ onConflict: "key" });
  });

  it("throws when the write fails", async () => {
    const { admin } = fakeAdmin({ data: [], error: { message: "denied" } });
    await expect(saveAiWritingSettings(admin, AI_WRITING_DEFAULTS)).rejects.toThrow("Could not save the AI writing settings: denied");
  });
});

type Fail = "settingsRead" | "testersRead" | "settingsWrite" | "settingsWrite2" | "testersWrite" | "testersDelete";

function chatDb(init: { settings?: { key: string; value: string }[]; testers?: string[] } = {}) {
  const db = { settings: new Map((init.settings ?? []).map((r) => [r.key, r.value])), testers: new Set(init.testers ?? []) };
  const fail = new Set<Fail>();
  let settingsWrites = 0;
  const err = (f: Fail) => (fail.has(f) ? { message: `${f} failed` } : null);
  const admin = {
    from: (table: string) => {
      if (table === "site_settings") {
        return {
          select: () => ({
            in: async (_k: string, keys: string[]) =>
              err("settingsRead")
                ? { data: null, error: err("settingsRead") }
                : { data: keys.filter((k) => db.settings.has(k)).map((k) => ({ key: k, value: db.settings.get(k) })), error: null },
          }),
          upsert: async (rows: { key: string; value: string }[]) => {
            settingsWrites++;
            const e = err(settingsWrites === 1 ? "settingsWrite" : "settingsWrite2");
            if (!e) for (const r of rows) db.settings.set(r.key, r.value);
            return { error: e };
          },
        };
      }
      if (table === CHAT_AI_TESTERS_TABLE) {
        return {
          select: async () =>
            err("testersRead") ? { data: null, error: err("testersRead") } : { data: [...db.testers].map((email) => ({ email })), error: null },
          upsert: async (rows: { email: string }[]) => {
            const e = err("testersWrite");
            if (!e) for (const r of rows) db.testers.add(r.email);
            return { error: e };
          },
          delete: () => ({
            in: async (_c: string, emails: string[]) => {
              const e = err("testersDelete");
              if (!e) for (const m of emails) db.testers.delete(m);
              return { error: e };
            },
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;
  return { admin, db, fail };
}

const on: ChatAiSettings = { ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 10, testEmails: ["owner@example.com"] };
const stored = (s: ChatAiSettings) => ({ settings: chatAiSettingsToRows(s), testers: s.testEmails });

describe("readChatAiSettings", () => {
  it("reads the five keys from site_settings and the testing emails from their own table", async () => {
    const { admin } = chatDb(stored(on));
    expect(await readChatAiSettings(admin)).toEqual({ ok: true, settings: on });
    expect(Object.values(CHAT_AI_SETTING_KEYS)).toHaveLength(5);
  });

  it("turns AI replies off when site_settings can't be read, even though they are stored on", async () => {
    const { admin, fail } = chatDb(stored(on));
    fail.add("settingsRead");
    expect(await readChatAiSettings(admin)).toEqual({ ok: false, error: CHAT_AI_READ_FAILED, settings: CHAT_AI_DEFAULTS });
  });

  it("turns AI replies off when the testing emails can't be read", async () => {
    const { admin, fail } = chatDb(stored(on));
    fail.add("testersRead");
    expect(await readChatAiSettings(admin)).toEqual({ ok: false, error: CHAT_AI_READ_FAILED, settings: CHAT_AI_DEFAULTS });
  });

  it("turns AI replies off when the client throws", async () => {
    const admin = { from: () => { throw new Error("no service role key"); } } as unknown as SupabaseClient;
    const read = await readChatAiSettings(admin);
    expect(read.ok).toBe(false);
    expect(read.settings.enabled).toBe(false);
  });
});

describe("saveChatAiSettings", () => {
  it("keeps the testing emails out of site_settings and in their own table", async () => {
    const { admin, db } = chatDb();
    await saveChatAiSettings(admin, on);
    expect([...db.settings.keys()]).not.toContain("support_chat_ai_test_emails");
    expect([...db.settings.values()].join(" ")).not.toContain("owner@example.com");
    expect([...db.testers]).toEqual(["owner@example.com"]);
    expect(await readChatAiSettings(admin)).toEqual({ ok: true, settings: on });
  });

  it("removes an email taken off the list", async () => {
    const { admin, db } = chatDb(stored({ ...on, testEmails: ["owner@example.com", "old@example.com"] }));
    await saveChatAiSettings(admin, on);
    expect([...db.testers]).toEqual(["owner@example.com"]);
  });

  it("changes nothing when the first write fails", async () => {
    const { admin, db, fail } = chatDb(stored(on));
    fail.add("settingsWrite");
    await expect(saveChatAiSettings(admin, { ...on, sharePercent: 100, testEmails: [] })).rejects.toThrow("Nothing was changed");
    expect(await readChatAiSettings(admin)).toEqual({ ok: true, settings: on });
    expect([...db.testers]).toEqual(["owner@example.com"]);
  });

  it.each(["testersWrite", "testersDelete"] as const)(
    "leaves AI replies off, never on for more people, when the testing emails fail to save (%s)",
    async (f) => {
      const { admin, fail } = chatDb(stored({ ...on, testEmails: ["owner@example.com", "old@example.com"] }));
      fail.add(f);
      await expect(saveChatAiSettings(admin, { ...on, sharePercent: 50, testEmails: ["new@example.com"] })).rejects.toThrow(
        CHAT_AI_TESTERS_SAVE_FAILED,
      );
      const read = await readChatAiSettings(admin);
      expect(read.ok && read.settings.enabled).toBe(false);
    },
  );

  it("leaves AI replies off when switching them back on fails", async () => {
    const { admin, fail } = chatDb(stored(on));
    fail.add("settingsWrite2");
    await expect(saveChatAiSettings(admin, { ...on, testEmails: ["new@example.com"] })).rejects.toThrow(CHAT_AI_SWITCH_ON_FAILED);
    const read = await readChatAiSettings(admin);
    expect(read.ok && read.settings).toEqual({ ...on, enabled: false, testEmails: ["new@example.com"] });
  });

  it("stores a switch that is off as off, in one site_settings write", async () => {
    const { admin, db } = chatDb(stored(on));
    await saveChatAiSettings(admin, { ...on, enabled: false });
    expect(db.settings.get(CHAT_AI_SETTING_KEYS.enabled)).toBe("false");
  });
});
