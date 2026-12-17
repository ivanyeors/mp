import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AI_WRITING_DEFAULTS, AI_WRITING_SETTING_KEYS, aiWritingSettingsToRows } from "@/lib/ai/writing-settings";
import { CHAT_AI_DEFAULTS, CHAT_AI_SETTING_KEYS, CHAT_AI_TESTERS_TABLE, chatAiSettingsToRows, type ChatAiSettings } from "@/lib/ai/chat-settings";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.admin }));

const {
  AI_WRITING_READ_FAILED,
  CHAT_AI_NOTHING_SAVED,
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

type Fail = "settingsRead" | "testersRead" | "settingsWrite" | "settingsWrite2" | "testersWrite";

function chatDb(init: { settings?: { key: string; value: string }[]; testers?: string[] } = {}) {
  const db = { settings: new Map((init.settings ?? []).map((r) => [r.key, r.value])), testers: init.testers ? [...init.testers] : null };
  const fail = new Set<Fail>();
  const testerCalls: string[] = [];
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
          select: (cols: string) => {
            testerCalls.push(`select ${cols}`);
            return {
              maybeSingle: async () =>
                err("testersRead")
                  ? { data: null, error: err("testersRead") }
                  : { data: db.testers ? { emails: [...db.testers] } : null, error: null },
            };
          },
          upsert: async (row: { id: boolean; emails: string[] }, opts: unknown) => {
            testerCalls.push(`upsert ${JSON.stringify({ id: row.id, emails: row.emails })} ${JSON.stringify(opts)}`);
            const e = err("testersWrite");
            if (!e) db.testers = [...row.emails];
            return { error: e };
          },
          delete: () => {
            testerCalls.push("delete");
            return { in: async () => ({ error: null }) };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;
  return { admin, db, fail, testerCalls };
}

const on: ChatAiSettings = { ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 10, testEmails: ["owner@example.com"] };
const stored = (s: ChatAiSettings) => ({ settings: chatAiSettingsToRows(s), testers: s.testEmails });

describe("readChatAiSettings", () => {
  it("reads the five keys from site_settings and the testing emails from their own row", async () => {
    const { admin } = chatDb(stored(on));
    expect(await readChatAiSettings(admin)).toEqual({ ok: true, settings: on });
    expect(Object.values(CHAT_AI_SETTING_KEYS)).toHaveLength(5);
  });

  it("reads no row yet as no testing emails", async () => {
    const { admin } = chatDb({ settings: chatAiSettingsToRows(on) });
    expect(await readChatAiSettings(admin)).toEqual({ ok: true, settings: { ...on, testEmails: [] } });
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
  it("keeps the testing emails out of site_settings and in their own row", async () => {
    const { admin, db } = chatDb();
    expect(await saveChatAiSettings(admin, on)).toEqual({ ok: true });
    expect([...db.settings.keys()]).not.toContain("support_chat_ai_test_emails");
    expect([...db.settings.values()].join(" ")).not.toContain("owner@example.com");
    expect(db.testers).toEqual(["owner@example.com"]);
    expect(await readChatAiSettings(admin)).toEqual({ ok: true, settings: on });
  });

  it("replaces the whole list in one write, with no read or delete, so the last save wins whole", async () => {
    const { admin, db, testerCalls } = chatDb(stored({ ...on, testEmails: ["owner@example.com", "old@example.com"] }));
    await saveChatAiSettings(admin, { ...on, testEmails: ["new@example.com"] });
    expect(testerCalls).toEqual([`upsert {"id":true,"emails":["new@example.com"]} {"onConflict":"id"}`]);
    expect(db.testers).toEqual(["new@example.com"]);
  });

  it("lets the later of two overlapping saves win, never the union of both lists", async () => {
    const { admin, db } = chatDb(stored(on));
    await Promise.all([
      saveChatAiSettings(admin, { ...on, testEmails: ["a@example.com", "b@example.com"] }),
      saveChatAiSettings(admin, { ...on, testEmails: ["c@example.com"] }),
    ]);
    expect([["a@example.com", "b@example.com"], ["c@example.com"]]).toContainEqual(db.testers);
  });

  it("changes nothing when the first write fails", async () => {
    const { admin, db, fail } = chatDb(stored(on));
    fail.add("settingsWrite");
    expect(await saveChatAiSettings(admin, { ...on, sharePercent: 100, testEmails: [] })).toEqual({
      ok: false,
      error: CHAT_AI_NOTHING_SAVED,
      wrote: "nothing",
    });
    expect(await readChatAiSettings(admin)).toEqual({ ok: true, settings: on });
    expect(db.testers).toEqual(["owner@example.com"]);
  });

  it("leaves AI replies off, and the old list, when the testing emails fail to save", async () => {
    const { admin, fail } = chatDb(stored({ ...on, testEmails: ["owner@example.com", "old@example.com"] }));
    fail.add("testersWrite");
    expect(await saveChatAiSettings(admin, { ...on, sharePercent: 50, testEmails: ["new@example.com"] })).toEqual({
      ok: false,
      error: CHAT_AI_TESTERS_SAVE_FAILED,
      wrote: "switch_off",
    });
    const read = await readChatAiSettings(admin);
    expect(read.ok && read.settings).toEqual({ ...on, enabled: false, sharePercent: 50, testEmails: ["owner@example.com", "old@example.com"] });
  });

  it("leaves AI replies off when switching them back on fails", async () => {
    const { admin, fail } = chatDb(stored(on));
    fail.add("settingsWrite2");
    expect(await saveChatAiSettings(admin, { ...on, testEmails: ["new@example.com"] })).toEqual({
      ok: false,
      error: CHAT_AI_SWITCH_ON_FAILED,
      wrote: "switch_off_and_list",
    });
    const read = await readChatAiSettings(admin);
    expect(read.ok && read.settings).toEqual({ ...on, enabled: false, testEmails: ["new@example.com"] });
  });

  it("stores a switch that is off as off", async () => {
    const { admin, db } = chatDb(stored(on));
    await saveChatAiSettings(admin, { ...on, enabled: false });
    expect(db.settings.get(CHAT_AI_SETTING_KEYS.enabled)).toBe("false");
  });
});
