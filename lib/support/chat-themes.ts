import { readFileSync } from "node:fs";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import matter from "gray-matter";
import { z } from "zod";
import { claudeClient, SERVER_SIDE_FALLBACK_BETA } from "@/lib/ai/claude";
import { isAiModelId, type AiModelId } from "@/lib/ai/models";
import { readChatAiSettings } from "@/lib/ai/settings";
import { supabaseAdmin } from "@/lib/supabase/server";
import { previousMonths } from "./chat-agents";
import { CHAT_HARNESS_DIR } from "./chat-experts";
import { monthRange, readAll, singaporeMonth } from "./chat-figures";
import { cleanGenericQuestion } from "./chat-topics";

export const THEME_MONTHS_TABLE = "support_chat_theme_months";
export const THEMES_FILE = "themes.md";
export const THEME_MIN_CUSTOMERS = 5;
export const THEME_MAX_QUESTIONS = 2000;
export const THEME_MAX_THEMES = 15;
export const THEME_NAME_MAX_CHARS = 60;
export const THEME_GROUPING_LAST_DAY = 7;
// ponytail: one request of at most 2,000 questions (a random 2,000 past that), but the answer lists every index, so past about 1,300 grouped questions it can exceed 4,000 output tokens or 60 s and that month is never grouped. Raise max_tokens and stream, or group in batches and merge.
export const THEMES_MAX_TOKENS = 4000;
export const THEMES_TIMEOUT_MS = 60_000;
export const THEME_MONTHS_SHOWN = 6;
export const THEMES_TIME_NEEDED_MS = 130_000;

const SGT_MS = 8 * 3_600_000;

export type ThemesFile = { ok: true; model: AiModelId; system: string } | { ok: false; problem: string };

export function readThemesFile(dir: string = CHAT_HARNESS_DIR): ThemesFile {
  let text: string;
  try {
    text = readFileSync(join(dir, THEMES_FILE), "utf8");
  } catch {
    return { ok: false, problem: `company/chat/${THEMES_FILE} could not be read` };
  }
  const parsed = matter(text);
  const front = z.object({ model: z.string() }).strict().safeParse(parsed.data);
  if (!front.success) return { ok: false, problem: `company/chat/${THEMES_FILE} needs only a model in its frontmatter` };
  if (!isAiModelId(front.data.model)) return { ok: false, problem: `company/chat/${THEMES_FILE}: model "${front.data.model}" is not in AI_MODELS` };
  const system = parsed.content.trim();
  if (!system) return { ok: false, problem: `company/chat/${THEMES_FILE} has no instructions` };
  return { ok: true, model: front.data.model, system };
}

export type ThemeQuestion = { text: string; customer: string };

export function themesRequestText(questions: readonly ThemeQuestion[]): string {
  return questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n");
}

export const THEMES_SCHEMA = {
  type: "object",
  properties: {
    themes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          questions: { type: "array", items: { type: "integer" } },
        },
        required: ["name", "description", "questions"],
        additionalProperties: false,
      },
    },
  },
  required: ["themes"],
  additionalProperties: false,
} as const;

const ThemesAnswer = z
  .object({
    themes: z
      .array(
        z
          .object({
            name: z.string(),
            description: z.string(),
            questions: z.array(z.number().int()).max(THEME_MAX_QUESTIONS),
          })
          .strict(),
      )
      .max(THEME_MAX_THEMES),
  })
  .strict();

export type ThemesAnswer = z.infer<typeof ThemesAnswer>;

export function parseThemesAnswer(text: string): ThemesAnswer | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = ThemesAnswer.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export const StoredTheme = z
  .object({
    name: z.string().min(1).max(THEME_NAME_MAX_CHARS),
    description: z.string().min(1),
    customers: z.number().int().min(THEME_MIN_CUSTOMERS),
    questions: z.number().int().min(1),
  })
  .strict();

export type StoredTheme = z.infer<typeof StoredTheme>;

function cleanThemeName(name: string): string | null {
  const clean = cleanGenericQuestion(name);
  return clean && clean.length <= THEME_NAME_MAX_CHARS ? clean : null;
}

export function themesFromAnswer(answer: ThemesAnswer, questions: readonly ThemeQuestion[]): StoredTheme[] {
  const counted = new Set<number>();
  const names = new Set<string>();
  const out: StoredTheme[] = [];
  for (const theme of answer.themes) {
    const name = cleanThemeName(theme.name);
    if (name && names.has(name.toLowerCase())) continue;
    if (name) names.add(name.toLowerCase());
    const mine: number[] = [];
    for (const index of theme.questions) {
      if (index < 1 || index > questions.length || counted.has(index)) continue;
      counted.add(index);
      mine.push(index);
    }
    const customers = new Set(mine.map((i) => questions[i - 1].customer)).size;
    const description = cleanGenericQuestion(theme.description);
    if (customers < THEME_MIN_CUSTOMERS || !name || !description) continue;
    out.push({ name, description, customers, questions: mine.length });
  }
  return out.sort((a, b) => b.customers - a.customers || b.questions - a.questions || a.name.localeCompare(b.name));
}

export function sampleQuestions<T>(rows: readonly T[], max: number, random: () => number): T[] {
  if (rows.length <= max) return [...rows];
  const pool = [...rows];
  for (let i = 0; i < max; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, max);
}

export const singaporeDay = (now: Date) => new Date(now.getTime() + SGT_MS).getUTCDate();

type QuestionRow = { generic_question: string | null; chat: { email: string | null } | null };

async function readOtherQuestions(admin: SupabaseClient, month: string): Promise<ThemeQuestion[]> {
  const { from, to } = monthRange(month);
  const rows = await readAll<QuestionRow>(
    (a, b) =>
      admin
        .from("support_chat_messages")
        .select("generic_question, chat:support_chats!inner(email)")
        .eq("sender", "customer")
        .contains("topics", ["other"])
        .not("generic_question", "is", null)
        .gte("created_at", from)
        .lt("created_at", to)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(a, b),
    `other questions of ${month}`,
  );
  const out: ThemeQuestion[] = [];
  for (const r of rows) {
    const text = r.generic_question === null ? null : cleanGenericQuestion(r.generic_question);
    const customer = r.chat?.email?.trim().toLowerCase();
    if (text && customer) out.push({ text, customer });
  }
  return out;
}

export type ThemeGroupingDeps = { client?: Anthropic | null; random?: () => number; dir?: string };

export type ThemeGroupingResult =
  | { skipped: "not_first_week" | "grouped" | "switched_off" | "no_time_left" }
  | { month: string; questions: number; customers: number; sampled: boolean; themes: number; tokens: { input: number; output: number } | null }
  | { error: string };

export const THEMES_SETTINGS_UNREADABLE = "settings_unreadable";

type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };

async function storeMonth(
  admin: SupabaseClient,
  row: { month: string; questions: number; customers: number; sampled: boolean; themes: StoredTheme[] },
  now: Date,
): Promise<void> {
  const { error } = await admin
    .from(THEME_MONTHS_TABLE)
    .upsert({ ...row, month: `${row.month}-01`, grouped_at: now.toISOString() }, { onConflict: "month", ignoreDuplicates: true });
  if (error) throw new Error(`Could not store the Themes of ${row.month}: ${error.message}`);
}

async function groupMonth(admin: SupabaseClient, month: string, now: Date, deps: ThemeGroupingDeps): Promise<ThemeGroupingResult> {
  const all = await readOtherQuestions(admin, month);
  const customers = new Set(all.map((q) => q.customer)).size;
  if (customers < THEME_MIN_CUSTOMERS) {
    await storeMonth(admin, { month, questions: all.length, customers, sampled: false, themes: [] }, now);
    return { month, questions: all.length, customers, sampled: false, themes: 0, tokens: null };
  }
  const questions = sampleQuestions(all, THEME_MAX_QUESTIONS, deps.random ?? Math.random);
  const sampled = questions.length < all.length;

  const file = readThemesFile(deps.dir);
  if (!file.ok) return { error: file.problem };
  const client = deps.client !== undefined ? deps.client : await claudeClient();
  if (!client) return { error: "Claude is not configured" };

  let response: Awaited<ReturnType<Anthropic["beta"]["messages"]["create"]>>;
  try {
    response = await client.beta.messages.create(
      {
        model: file.model,
        max_tokens: THEMES_MAX_TOKENS,
        betas: [SERVER_SIDE_FALLBACK_BETA],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: THEMES_SCHEMA } },
        system: file.system,
        messages: [{ role: "user", content: themesRequestText(questions) }],
        stream: false,
      },
      { timeout: THEMES_TIMEOUT_MS, maxRetries: 1 },
    );
  } catch (err) {
    return { error: err instanceof Anthropic.APIConnectionTimeoutError ? "the grouping call timed out" : "the grouping call failed" };
  }
  const u = response.usage as Usage;
  const tokens = { input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens };
  if (response.stop_reason !== "end_turn") return { error: `the grouping call stopped: ${response.stop_reason ?? "unknown"}` };
  const answer = parseThemesAnswer(response.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
  if (!answer) return { error: "the grouping answer was outside the schema" };

  const themes = themesFromAnswer(answer, questions);
  const asked = new Set(questions.map((q) => q.customer)).size;
  await storeMonth(admin, { month, questions: questions.length, customers: asked, sampled, themes }, now);
  return { month, questions: questions.length, customers: asked, sampled, themes: themes.length, tokens };
}

export async function runChatThemeGrouping(admin: SupabaseClient, now: Date, deps: ThemeGroupingDeps = {}): Promise<ThemeGroupingResult> {
  try {
    if (singaporeDay(now) > THEME_GROUPING_LAST_DAY) return { skipped: "not_first_week" };
    const month = previousMonths(singaporeMonth(now), 2)[1];
    const { data, error } = await admin.from(THEME_MONTHS_TABLE).select("month").eq("month", `${month}-01`).limit(1);
    if (error) throw new Error(`Could not read the stored Themes of ${month}: ${error.message}`);
    if ((data ?? []).length > 0) return { skipped: "grouped" };
    const settings = await readChatAiSettings(admin);
    if (!settings.ok) return { error: THEMES_SETTINGS_UNREADABLE };
    if (!settings.settings.enabled) return { skipped: "switched_off" };
    return await groupMonth(admin, month, now, deps);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "chat theme grouping failed" };
  }
}

export type ThemeMonth = { month: string; questions: number; customers: number; sampled: boolean; themes: StoredTheme[] };

const ThemeMonthRow = z.object({
  month: z.string().regex(/^\d{4}-\d{2}-01$/),
  questions: z.number().int().min(0),
  customers: z.number().int().min(0),
  sampled: z.boolean(),
  themes: z.array(StoredTheme).max(THEME_MAX_THEMES),
});

export function themeMonthsFromRows(rows: readonly unknown[]): ThemeMonth[] {
  const out: ThemeMonth[] = [];
  for (const row of rows) {
    const parsed = ThemeMonthRow.safeParse(row);
    if (parsed.success) out.push({ ...parsed.data, month: parsed.data.month.slice(0, 7) });
  }
  return out;
}

export async function readChatThemeMonths(admin: SupabaseClient = supabaseAdmin()): Promise<ThemeMonth[]> {
  const { data, error } = await admin
    .from(THEME_MONTHS_TABLE)
    .select("month, questions, customers, sampled, themes")
    .order("month", { ascending: false })
    .limit(THEME_MONTHS_SHOWN);
  if (error) throw new Error(`Could not read the monthly Themes: ${error.message}`);
  return themeMonthsFromRows(data ?? []);
}

export function themesCopyText(month: Pick<ThemeMonth, "themes">): string {
  return month.themes.map((t) => `${t.name}: ${t.description} (${t.customers} customers)`).join("\n");
}
