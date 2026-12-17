import { z } from "zod";
import { DEFAULT_AI_MODEL_ID, type AiEffort, type AiModelId } from "./models";

export const CHAT_AI_SETTING_KEYS = {
  enabled: "support_chat_ai_enabled",
  sharePercent: "support_chat_ai_share",
  testEmails: "support_chat_ai_test_emails",
  repliesPerChat: "support_chat_ai_replies_per_chat",
  attemptsPerDay: "support_chat_ai_attempts_per_day",
  attemptsPerEmailPerDay: "support_chat_ai_attempts_per_email",
} as const;

export interface ChatAiSettings {
  enabled: boolean;
  sharePercent: number;
  testEmails: string[];
  repliesPerChat: number;
  attemptsPerDay: number;
  attemptsPerEmailPerDay: number;
}

export const CHAT_AI_DEFAULTS: ChatAiSettings = {
  enabled: false,
  sharePercent: 0,
  testEmails: [],
  repliesPerChat: 20,
  attemptsPerDay: 300,
  attemptsPerEmailPerDay: 40,
};

export const CHAT_AI_RANGE = {
  sharePercent: { min: 0, max: 100 },
  repliesPerChat: { min: 1, max: 50 },
  attemptsPerDay: { min: 1, max: 5000 },
  attemptsPerEmailPerDay: { min: 1, max: 500 },
} as const;

export const CHAT_AI_TEST_EMAILS_MAX = 20;

// ponytail: one model at Low effort, as AI_MODELS lists one; add a model and effort setting here when it lists two.
export const CHAT_AI_REQUEST: { model: AiModelId; effort: AiEffort } = { model: DEFAULT_AI_MODEL_ID, effort: "low" };

const emailField = z.string().trim().toLowerCase().pipe(z.email("Enter one email address per line."));

export function testEmailsFromText(text: string): string[] {
  return text
    .split(/[\n,;]+/)
    .map((e) => e.trim())
    .filter((e) => e !== "");
}

function storedTestEmails(stored: string | undefined): string[] {
  const valid = testEmailsFromText(stored ?? "").flatMap((e) => {
    const parsed = emailField.safeParse(e);
    return parsed.success ? [parsed.data] : [];
  });
  return [...new Set(valid)].slice(0, CHAT_AI_TEST_EMAILS_MAX);
}

function whole(stored: string | undefined, range: { min: number; max: number }, fallback: number): number {
  const n = stored == null || stored.trim() === "" ? NaN : Number(stored);
  return Number.isInteger(n) && n >= range.min && n <= range.max ? n : fallback;
}

export function chatAiSettingsFromRows(rows: readonly { key: string; value: string | null }[]): ChatAiSettings {
  const get = (k: string) => rows.find((r) => r.key === k)?.value ?? undefined;
  const d = CHAT_AI_DEFAULTS;
  const K = CHAT_AI_SETTING_KEYS;
  const enabled = get(K.enabled)?.trim().toLowerCase();
  return {
    enabled: enabled === "true" ? true : enabled === "false" ? false : d.enabled,
    sharePercent: whole(get(K.sharePercent), CHAT_AI_RANGE.sharePercent, d.sharePercent),
    testEmails: storedTestEmails(get(K.testEmails)),
    repliesPerChat: whole(get(K.repliesPerChat), CHAT_AI_RANGE.repliesPerChat, d.repliesPerChat),
    attemptsPerDay: whole(get(K.attemptsPerDay), CHAT_AI_RANGE.attemptsPerDay, d.attemptsPerDay),
    attemptsPerEmailPerDay: whole(get(K.attemptsPerEmailPerDay), CHAT_AI_RANGE.attemptsPerEmailPerDay, d.attemptsPerEmailPerDay),
  };
}

export function chatAiSettingsToRows(s: ChatAiSettings): { key: string; value: string }[] {
  const K = CHAT_AI_SETTING_KEYS;
  return [
    { key: K.enabled, value: s.enabled ? "true" : "false" },
    { key: K.sharePercent, value: String(s.sharePercent) },
    { key: K.testEmails, value: s.testEmails.join("\n") },
    { key: K.repliesPerChat, value: String(s.repliesPerChat) },
    { key: K.attemptsPerDay, value: String(s.attemptsPerDay) },
    { key: K.attemptsPerEmailPerDay, value: String(s.attemptsPerEmailPerDay) },
  ];
}

const wholeField = (range: { min: number; max: number }) =>
  z
    .number({ error: "Enter a number." })
    .int("Use a whole number.")
    .min(range.min, `At least ${range.min}.`)
    .max(range.max, `At most ${range.max}.`);

export const ChatAiSettingsSchema = z
  .object({
    enabled: z.boolean(),
    sharePercent: wholeField(CHAT_AI_RANGE.sharePercent),
    testEmails: z
      .array(emailField)
      .transform((emails) => [...new Set(emails)])
      .pipe(z.array(z.string()).max(CHAT_AI_TEST_EMAILS_MAX, `At most ${CHAT_AI_TEST_EMAILS_MAX} emails.`)),
    repliesPerChat: wholeField(CHAT_AI_RANGE.repliesPerChat),
    attemptsPerDay: wholeField(CHAT_AI_RANGE.attemptsPerDay),
    attemptsPerEmailPerDay: wholeField(CHAT_AI_RANGE.attemptsPerEmailPerDay),
  })
  .superRefine((s, ctx) => {
    if (s.attemptsPerEmailPerDay > s.attemptsPerDay) {
      ctx.addIssue({
        code: "custom",
        path: ["attemptsPerEmailPerDay"],
        message: "One email's daily attempts can't be more than all chats' together.",
      });
    }
  });
