import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/server";
import {
  AI_WRITING_DEFAULTS,
  AI_WRITING_SETTING_KEYS,
  aiWritingSettingsFromRows,
  aiWritingSettingsToRows,
  type AiWritingSettings,
} from "./writing-settings";
import {
  CHAT_AI_DEFAULTS,
  CHAT_AI_SETTING_KEYS,
  CHAT_AI_TESTERS_TABLE,
  chatAiSettingsFromRows,
  chatAiSettingsToRows,
  type ChatAiSettings,
} from "./chat-settings";

export const AI_WRITING_READ_FAILED = "Couldn't read the AI writing settings. Try again.";

export type AiWritingSettingsRead =
  | { ok: true; settings: AiWritingSettings }
  | { ok: false; error: string; settings: AiWritingSettings };

export async function readAiWritingSettings(admin?: SupabaseClient): Promise<AiWritingSettingsRead> {
  try {
    const { data, error } = await (admin ?? supabaseAdmin())
      .from("site_settings")
      .select("key, value")
      .in("key", Object.values(AI_WRITING_SETTING_KEYS));
    if (error) throw new Error(error.message);
    return { ok: true, settings: aiWritingSettingsFromRows((data ?? []) as { key: string; value: string }[]) };
  } catch (e) {
    console.error("[ai-writing] settings read failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: AI_WRITING_READ_FAILED, settings: { ...AI_WRITING_DEFAULTS, enabled: false } };
  }
}

export async function saveAiWritingSettings(admin: SupabaseClient, s: AiWritingSettings): Promise<void> {
  const updated_at = new Date().toISOString();
  const { error } = await admin
    .from("site_settings")
    .upsert(aiWritingSettingsToRows(s).map((r) => ({ ...r, updated_at })), { onConflict: "key" });
  if (error) throw new Error(`Could not save the AI writing settings: ${error.message}`);
}

export const CHAT_AI_READ_FAILED = "Couldn't read the website chat AI settings. Try again.";
export const CHAT_AI_TESTERS_SAVE_FAILED =
  "Couldn't save the testing emails, so AI replies to new website chats are now off. Try saving again.";
export const CHAT_AI_SWITCH_ON_FAILED = "Saved, but couldn't switch AI replies to new website chats on. Try saving again.";

export type ChatAiSettingsRead =
  | { ok: true; settings: ChatAiSettings }
  | { ok: false; error: string; settings: ChatAiSettings };

async function readTesters(admin: SupabaseClient): Promise<string[]> {
  const { data, error } = await admin.from(CHAT_AI_TESTERS_TABLE).select("email");
  if (error) throw new Error(error.message);
  return ((data ?? []) as { email: string }[]).map((r) => r.email);
}

export async function readChatAiSettings(admin?: SupabaseClient): Promise<ChatAiSettingsRead> {
  try {
    const db = admin ?? supabaseAdmin();
    const [{ data, error }, testers] = await Promise.all([
      db.from("site_settings").select("key, value").in("key", Object.values(CHAT_AI_SETTING_KEYS)),
      readTesters(db),
    ]);
    if (error) throw new Error(error.message);
    return { ok: true, settings: chatAiSettingsFromRows((data ?? []) as { key: string; value: string }[], testers) };
  } catch (e) {
    console.error("[chat-ai] settings read failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: CHAT_AI_READ_FAILED, settings: { ...CHAT_AI_DEFAULTS, enabled: false } };
  }
}

async function upsertChatAiRows(admin: SupabaseClient, s: Omit<ChatAiSettings, "testEmails">): Promise<boolean> {
  const updated_at = new Date().toISOString();
  const { error } = await admin
    .from("site_settings")
    .upsert(chatAiSettingsToRows(s).map((r) => ({ ...r, updated_at })), { onConflict: "key" });
  if (error) console.error("[chat-ai] settings write failed:", error.message);
  return !error;
}

async function replaceTesters(admin: SupabaseClient, emails: readonly string[]): Promise<void> {
  const current = await readTesters(admin);
  if (emails.length) {
    const { error } = await admin.from(CHAT_AI_TESTERS_TABLE).upsert(emails.map((email) => ({ email })), { onConflict: "email" });
    if (error) throw new Error(error.message);
  }
  const removed = current.filter((e) => !emails.includes(e));
  if (removed.length) {
    const { error } = await admin.from(CHAT_AI_TESTERS_TABLE).delete().in("email", removed);
    if (error) throw new Error(error.message);
  }
}

export async function saveChatAiSettings(admin: SupabaseClient, s: ChatAiSettings): Promise<void> {
  const { testEmails, ...rest } = s;
  if (!(await upsertChatAiRows(admin, { ...rest, enabled: false }))) {
    throw new Error("Could not save the website chat AI settings. Nothing was changed.");
  }
  try {
    await replaceTesters(admin, testEmails);
  } catch (e) {
    console.error("[chat-ai] testing emails write failed:", e instanceof Error ? e.message : e);
    throw new Error(CHAT_AI_TESTERS_SAVE_FAILED);
  }
  if (rest.enabled && !(await upsertChatAiRows(admin, rest))) throw new Error(CHAT_AI_SWITCH_ON_FAILED);
}
