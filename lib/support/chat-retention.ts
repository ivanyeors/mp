import type { SupabaseClient } from "@supabase/supabase-js";
import { IN_CHUNK } from "@/lib/supabase/select-all";

export const SUPPORT_CHAT_RETENTION_MONTHS = 12;
export const SUPPORT_CHAT_RETENTION_BATCH = 500;

export type SupportChatRetention = { deleted: number } | { error: string; deleted: number };

export function supportChatCutoff(now: Date): Date {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() - SUPPORT_CHAT_RETENTION_MONTHS;
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(now.getUTCDate(), lastDayOfTargetMonth),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
      now.getUTCMilliseconds(),
    ),
  );
}

export async function runSupportChatRetention(admin: SupabaseClient, now: Date): Promise<SupportChatRetention> {
  let deleted = 0;
  try {
    const cutoff = supportChatCutoff(now).toISOString();
    const { data: oldest, error: selectError } = await admin
      .from("support_chats")
      .select("id")
      .lt("last_message_at", cutoff)
      .order("last_message_at", { ascending: true })
      .limit(SUPPORT_CHAT_RETENTION_BATCH);
    if (selectError) return { error: `Could not find expired website chats: ${selectError.message}`, deleted };
    const ids = (oldest ?? []).map((row: { id: string }) => row.id);

    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      const { data, error } = await admin
        .from("support_chats")
        .delete()
        .in("id", ids.slice(i, i + IN_CHUNK))
        .lt("last_message_at", cutoff)
        .select("id");
      if (error) return { error: `Could not delete expired website chats: ${error.message}`, deleted };
      deleted += (data ?? []).length;
    }
    return { deleted };
  } catch (e) {
    return { error: `Could not delete expired website chats: ${e instanceof Error ? e.message : String(e)}`, deleted };
  }
}
