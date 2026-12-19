import type { SupabaseClient } from "@supabase/supabase-js";
import { CARD_REQUEST_DAYS } from "@/lib/results/awaiting-card";

export type CardRequestExpiry = { ok: true; expired: number } | { ok: false; error: string };

export async function expireCardRequests(admin: SupabaseClient, now: Date = new Date()): Promise<CardRequestExpiry> {
  const cutoff = new Date(now.getTime() - CARD_REQUEST_DAYS * 86_400_000).toISOString();
  try {
    const { data: lapsed, error: readError } = await admin
      .from("mp_config_responses")
      .select("id, paired_build_id, final_amount")
      .eq("status", "held")
      .is("payment_intent_id", null)
      .not("authorized_amount", "is", null)
      .lt("updated_at", cutoff);
    if (readError) return { ok: false, error: readError.message };
    const lapsedLeads = (lapsed ?? []).filter((r) => r.paired_build_id == null || r.paired_build_id === r.id);
    const pairIds = lapsedLeads.filter((r) => r.paired_build_id != null).map((r) => String(r.id));
    const { data: savedMates, error: savedError } = pairIds.length
      ? await admin.from("mp_config_responses").select("paired_build_id").in("paired_build_id", pairIds).eq("status", "held").not("final_amount", "is", null)
      : { data: [], error: null };
    if (savedError) return { ok: false, error: savedError.message };
    const staffSaved = new Set((savedMates ?? []).map((r) => String(r.paired_build_id)));
    const leads = lapsedLeads
      .filter((r) => r.final_amount == null && !staffSaved.has(String(r.id)))
      .map((r) => String(r.id));
    if (leads.length === 0) return { ok: true, expired: 0 };

    const unpaid = () =>
      admin
        .from("mp_config_responses")
        .update({ status: "expired" })
        .eq("status", "held")
        .is("payment_intent_id", null)
        .not("authorized_amount", "is", null);
    const own = await unpaid().in("id", leads).is("final_amount", null).lt("updated_at", cutoff).select("id");
    if (own.error) return { ok: false, error: own.error.message };
    const closed = (own.data ?? []).map((r) => String(r.id));
    if (closed.length === 0) return { ok: true, expired: 0 };
    // ponytail: a build Staff save on a pair's other build between the read above and this update expires with its pair, still on Dropped as Hold expired and payable in store; sparing it alone would split the pair. Upgrade: run the check and both updates in one database transaction.
    const mates = await unpaid().in("paired_build_id", closed).select("id");
    if (mates.error) return { ok: false, error: mates.error.message };
    return { ok: true, expired: closed.length + (mates.data?.length ?? 0) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "card request sweep failed" };
  }
}

export async function renewCardRequest(admin: SupabaseClient, leadId: string, now: Date = new Date()): Promise<void> {
  const { error } = await admin
    .from("mp_config_responses")
    .update({ updated_at: now.toISOString() })
    .eq("id", leadId)
    .eq("status", "held")
    .is("payment_intent_id", null);
  if (error) throw new Error(error.message);
}
