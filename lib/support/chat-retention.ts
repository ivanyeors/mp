import type { SupabaseClient } from "@supabase/supabase-js";

export const SUPPORT_CHAT_RETENTION_MONTHS = 12;
export const SUPPORT_CHAT_RETENTION_BATCH = 500;

export type SupportChatRetention = { deleted: number } | { error: string };

export function supportChatCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - SUPPORT_CHAT_RETENTION_MONTHS);
  return cutoff;
}

export async function runSupportChatRetention(admin: SupabaseClient, now: Date): Promise<SupportChatRetention> {
  try {
    const cutoff = supportChatCutoff(now).toISOString();
    const { data: oldest, error: selectError } = await admin
      .from("support_chats")
      .select("id")
      .lt("last_message_at", cutoff)
      .order("last_message_at", { ascending: true })
      .limit(SUPPORT_CHAT_RETENTION_BATCH);
    if (selectError) return { error: `Could not find expired website chats: ${selectError.message}` };
    const ids = (oldest ?? []).map((row: { id: string }) => row.id);
    if (ids.length === 0) return { deleted: 0 };

    const { data: deleted, error: deleteError } = await admin
      .from("support_chats")
      .delete()
      .in("id", ids)
      .lt("last_message_at", cutoff)
      .select("id");
    if (deleteError) return { error: `Could not delete expired website chats: ${deleteError.message}` };
    return { deleted: (deleted ?? []).length };
  } catch (e) {
    return { error: `Could not delete expired website chats: ${e instanceof Error ? e.message : String(e)}` };
  }
}
