import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { DEFAULT_AI_MODEL_ID } from "@/lib/ai/models";
import {
  CHAT_AI_DEFAULTS,
  CHAT_AI_REQUEST,
  CHAT_AI_SETTING_KEYS,
  ChatAiSettingsSchema,
  chatAiSettingsFromRows,
  chatAiAuditView,
  chatAiSettingsToRows,
  type ChatAiSettings,
} from "@/lib/ai/chat-settings";

const K = CHAT_AI_SETTING_KEYS;
const rows = (values: Partial<Record<keyof typeof K, string>>) =>
  Object.entries(values).map(([k, value]) => ({ key: K[k as keyof typeof K], value: value as string }));

describe("the defaults", () => {
  it("are off, share 0, no test emails, 20 replies a chat, 300 attempts a day and 40 per email", () => {
    expect(CHAT_AI_DEFAULTS).toEqual({
      enabled: false,
      sharePercent: 0,
      testEmails: [],
      repliesPerChat: 20,
      attemptsPerDay: 300,
      attemptsPerEmailPerDay: 40,
    });
    expect(chatAiSettingsFromRows([])).toEqual(CHAT_AI_DEFAULTS);
  });

  it("store all but the testing emails under the support_chat_ai_* keys", () => {
    expect(Object.values(K)).toEqual([
      "support_chat_ai_enabled",
      "support_chat_ai_share",
      "support_chat_ai_replies_per_chat",
      "support_chat_ai_attempts_per_day",
      "support_chat_ai_attempts_per_email",
    ]);
  });

  it("ask the default model at Low effort", () => {
    expect(CHAT_AI_REQUEST).toEqual({ model: DEFAULT_AI_MODEL_ID, effort: "low" });
  });
});

describe("chatAiSettingsFromRows", () => {
  it("reads what a save writes", () => {
    const saved = {
      enabled: true,
      sharePercent: 30,
      testEmails: ["owner@example.com", "tester@example.com"],
      repliesPerChat: 5,
      attemptsPerDay: 1000,
      attemptsPerEmailPerDay: 12,
    };
    expect(chatAiSettingsFromRows(chatAiSettingsToRows(saved), saved.testEmails)).toEqual(saved);
  });

  it("never puts the testing emails in a site_settings row", () => {
    const written = chatAiSettingsToRows({ ...CHAT_AI_DEFAULTS, testEmails: ["owner@example.com"] } as ChatAiSettings);
    expect(written.map((r) => r.key)).not.toContain("support_chat_ai_test_emails");
    expect(written.map((r) => r.value).join("\n")).not.toContain("owner@example.com");
  });

  it("falls back on each out-of-range or non-numeric value", () => {
    expect(
      chatAiSettingsFromRows(
        rows({
          enabled: "yes",
          sharePercent: "101",
          repliesPerChat: "0",
          attemptsPerDay: "5001",
          attemptsPerEmailPerDay: "lots",
        }),
      ),
    ).toEqual(CHAT_AI_DEFAULTS);
    expect(chatAiSettingsFromRows(rows({ sharePercent: "-1", repliesPerChat: "2.5", attemptsPerDay: " ", attemptsPerEmailPerDay: "501" }))).toEqual(
      CHAT_AI_DEFAULTS,
    );
  });

  it("reads the edges of each range", () => {
    const s = chatAiSettingsFromRows(
      rows({ enabled: " TRUE ", sharePercent: "100", repliesPerChat: "50", attemptsPerDay: "5000", attemptsPerEmailPerDay: "1" }),
    );
    expect(s).toMatchObject({ enabled: true, sharePercent: 100, repliesPerChat: 50, attemptsPerDay: 5000, attemptsPerEmailPerDay: 1 });
  });

  it("trims, lowercases and de-duplicates the test emails, and drops one that is not an email", () => {
    const s = chatAiSettingsFromRows([], ["  Owner@Example.com ", "owner@example.com", "", "not-an-email", "Tester@example.COM"]);
    expect(s.testEmails).toEqual(["owner@example.com", "tester@example.com"]);
  });

  it("keeps at most 20 test emails", () => {
    const many = Array.from({ length: 25 }, (_, i) => `t${i}@example.com`);
    expect(chatAiSettingsFromRows([], many).testEmails).toHaveLength(20);
  });
});

describe("ChatAiSettingsSchema", () => {
  const ok = { ...CHAT_AI_DEFAULTS, testEmails: ["a@example.com"] };
  const fieldOf = (body: unknown) => {
    const r = ChatAiSettingsSchema.safeParse(body);
    return r.success ? null : r.error.issues[0]?.path.join(".");
  };

  it("takes the defaults and a full share", () => {
    expect(ChatAiSettingsSchema.safeParse(ok).success).toBe(true);
    expect(ChatAiSettingsSchema.safeParse({ ...ok, enabled: true, sharePercent: 100 }).success).toBe(true);
  });

  it("refuses a share of 101, no replies a chat, no attempts per email and a malformed email", () => {
    expect(fieldOf({ ...ok, sharePercent: 101 })).toBe("sharePercent");
    expect(fieldOf({ ...ok, sharePercent: 12.5 })).toBe("sharePercent");
    expect(fieldOf({ ...ok, repliesPerChat: 0 })).toBe("repliesPerChat");
    expect(fieldOf({ ...ok, attemptsPerEmailPerDay: 0 })).toBe("attemptsPerEmailPerDay");
    expect(fieldOf({ ...ok, attemptsPerDay: 5001 })).toBe("attemptsPerDay");
    expect(fieldOf({ ...ok, testEmails: ["owner@example"] })).toBe("testEmails.0");
    expect(fieldOf({ ...ok, testEmails: ["a@example.com", "not an email"] })).toBe("testEmails.1");
  });

  it("refuses an email over 320 characters, as the table would", () => {
    const long = `${"a".repeat(309)}@example.com`;
    expect(long).toHaveLength(321);
    expect(fieldOf({ ...ok, testEmails: [long] })).toBe("testEmails.0");
    expect(ChatAiSettingsSchema.safeParse({ ...ok, testEmails: [long.slice(1)] }).success).toBe(true);
  });

  it("audits how many testing emails there are, never which", () => {
    const view = chatAiAuditView({ ...ok, testEmails: ["a@example.com", "b@example.com"] });
    expect(view).toEqual({ ...CHAT_AI_DEFAULTS, testEmails: undefined, testEmailCount: 2 });
    expect(JSON.stringify(view)).not.toContain("@");
  });

  it("refuses more than 20 test emails", () => {
    const many = Array.from({ length: 21 }, (_, i) => `t${i}@example.com`);
    expect(fieldOf({ ...ok, testEmails: many })).toBe("testEmails");
  });

  it("takes an all-chats ceiling below the per-email one, for a cautious first day", () => {
    expect(ChatAiSettingsSchema.safeParse({ ...ok, attemptsPerDay: 10, attemptsPerEmailPerDay: 40 }).success).toBe(true);
  });

  it("stores the test emails trimmed, lowercased and once each", () => {
    const r = ChatAiSettingsSchema.parse({ ...ok, testEmails: [" Owner@Example.com", "owner@example.com", "B@example.com "] });
    expect(r.testEmails).toEqual(["owner@example.com", "b@example.com"]);
  });
});

describe("where the testing emails are written", () => {
  it("no product code or script names a site_settings key for them", () => {
    const r = spawnSync(
      "git",
      ["grep", "-l", "support_chat_ai_test_emails", "--", "lib", "app", "components", "hooks", "scripts", ":!**/__tests__/**"],
      { encoding: "utf8" },
    );
    expect(r.status, r.stderr).toBe(1);
    expect(r.stdout).toBe("");
  });
});
