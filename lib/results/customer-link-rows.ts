import type { SupabaseClient } from "@supabase/supabase-js";

import { PILLOW_FOR_KEYS } from "@/lib/customer-pillow/pillow-for";
import { rowDropReason } from "@/lib/results/drop-reason";

export type ResultRow = {
  id: string;
  paired_build_id: string | null;
  product_type: string | null;
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  created_at: string | null;
  order_id: string | null;
  topup_paid_at: string | null;
  authorized_amount: number | null;
  assigned_at: string | null;
  updated_at: string | null;
  customer_id: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  attribution_source: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  data: unknown;
};

export const RESULT_COLUMNS =
  "id, paired_build_id, product_type, status, source, payment_intent_id, created_at, order_id, topup_paid_at, authorized_amount, assigned_at, updated_at, customer_id, customer_email, customer_phone, attribution_source, suggested_size, suggested_tier, suggested_length, assigned_size, assigned_tier, assigned_length, data";

export const CUSTOMER_LINK_ACTION = "result.customer_link";
export const CUSTOMER_UNLINK_ACTION = "result.customer_unlink";

export const CHANGED = "This Result changed while you were editing it. Reload and try again.";

export function inDropped(row: ResultRow): boolean {
  return !row.order_id && rowDropReason({ ...row, order: null }) !== null;
}

export function storedAnswers(data: unknown): Record<string, unknown> {
  return data && typeof data === "object" && !Array.isArray(data) ? { ...(data as Record<string, unknown>) } : {};
}

export function pillowForFacts(data: unknown): Record<(typeof PILLOW_FOR_KEYS)[number], unknown> {
  const stored = storedAnswers(data);
  return { pillowFor: stored.pillowFor ?? null, sleeperId: stored.sleeperId ?? null, pillowForBy: stored.pillowForBy ?? null };
}

export async function pairOf(admin: SupabaseClient, row: ResultRow): Promise<ResultRow[] | { error: string }> {
  if (!row.paired_build_id) return [row];
  const { data, error } = await admin.from("mp_config_responses").select(RESULT_COLUMNS).eq("paired_build_id", row.paired_build_id);
  if (error) return { error: error.message };
  const members = (data ?? []) as ResultRow[];
  if (!members.some((m) => m.id === row.id)) return [];
  return [...members].sort((a, b) => Number(b.id === b.paired_build_id) - Number(a.id === a.paired_build_id));
}

export type Written = { before: ResultRow; patch: Record<string, unknown>; updatedAt: string | null };

export async function writeGuarded(
  admin: SupabaseClient,
  member: ResultRow,
  patch: Record<string, unknown>,
): Promise<{ ok: true; updatedAt: string | null } | { ok: false; error: string | null }> {
  let update = admin.from("mp_config_responses").update(patch).eq("id", member.id);
  update = member.status == null ? update.is("status", null) : update.eq("status", member.status);
  update = member.customer_email == null ? update.is("customer_email", null) : update.eq("customer_email", member.customer_email);
  update = member.updated_at == null ? update.is("updated_at", null) : update.eq("updated_at", member.updated_at);
  const { data, error } = await update.select("id, updated_at");
  if (error) return { ok: false, error: error.message };
  const row = (data ?? [])[0] as { updated_at?: string | null } | undefined;
  return row ? { ok: true, updatedAt: row.updated_at ?? null } : { ok: false, error: null };
}

export async function putBack(admin: SupabaseClient, written: readonly Written[]): Promise<Written[]> {
  const stayed: Written[] = [];
  for (const link of [...written].reverse()) {
    const { before, patch, updatedAt } = link;
    const restore = Object.fromEntries(Object.keys(patch).map((key) => [key, before[key as keyof ResultRow] ?? null]));
    let update = admin.from("mp_config_responses").update(restore).eq("id", before.id);
    update = updatedAt == null ? update.is("updated_at", null) : update.eq("updated_at", updatedAt);
    const { data, error } = await update.select("id");
    if (error || !data?.length) stayed.unshift(link);
  }
  return stayed;
}

export type AuditEntry = { entity_id: string; action: string; before: unknown; after: unknown; created_at: string };

export async function linkHistory(admin: SupabaseClient, ids: readonly string[]): Promise<Map<string, AuditEntry[]> | { error: string }> {
  const { data, error } = await admin
    .from("admin_audit_log")
    .select("entity_id, action, before, after, created_at")
    .eq("entity_type", "result")
    .in("entity_id", [...ids])
    .in("action", [CUSTOMER_LINK_ACTION, CUSTOMER_UNLINK_ACTION])
    .order("created_at", { ascending: false });
  if (error) return { error: error.message };
  const byId = new Map<string, AuditEntry[]>();
  for (const entry of (data ?? []) as AuditEntry[]) byId.set(entry.entity_id, [...(byId.get(entry.entity_id) ?? []), entry]);
  return byId;
}
