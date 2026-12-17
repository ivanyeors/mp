import type { SupabaseClient } from "@supabase/supabase-js";
import { findOrCreateCustomerId, newCustomerFields, type FindOrCreateCustomerId } from "@/lib/crm/customisation-customer";
import { rowDropReason } from "@/lib/results/drop-reason";
import type { DropReasonKind } from "@/lib/results/drop-reason-kinds";
import { normaliseResultEmail } from "@/lib/results/owner";

export const UNLINKED_RESULT_SELECT =
  "id, status, source, payment_intent_id, created_at, order_id, topup_paid_at, authorized_amount, assigned_at, customer_email, customer_phone, data";

export interface UnlinkedResultRow {
  id: string;
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  created_at: string | null;
  order_id: string | null;
  topup_paid_at: string | null;
  authorized_amount: number | null;
  assigned_at: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  data: unknown;
}

export interface UnlinkedDroppedResult {
  id: string;
  email: string;
  reason: DropReasonKind;
  name: string | null;
  phone: string | null;
}

const PAGE = 1000;

export function unlinkedDropped(rows: readonly UnlinkedResultRow[]): UnlinkedDroppedResult[] {
  return rows.flatMap((row) => {
    const email = normaliseResultEmail(row.customer_email);
    if (!email || row.order_id) return [];
    const reason = rowDropReason({ ...row, order: null });
    if (!reason) return [];
    const data = row.data && typeof row.data === "object" ? (row.data as Record<string, unknown>) : {};
    return [
      {
        id: row.id,
        email,
        reason: reason.kind,
        name: typeof data.name === "string" ? data.name : null,
        phone: row.customer_phone,
      },
    ];
  });
}

export async function readUnlinkedDropped(admin: SupabaseClient): Promise<UnlinkedDroppedResult[]> {
  const found: UnlinkedDroppedResult[] = [];
  let after: string | null = null;
  for (;;) {
    let query = admin
      .from("mp_config_responses")
      .select(UNLINKED_RESULT_SELECT)
      .is("customer_id", null)
      .is("order_id", null)
      .is("archived_at", null)
      .not("customer_email", "is", null);
    if (after) query = query.gt("id", after);
    const { data, error } = await query.order("id", { ascending: true }).limit(PAGE);
    if (error) throw new Error(`Results not read: ${error.message}`);
    const rows = (data ?? []) as unknown as UnlinkedResultRow[];
    found.push(...unlinkedDropped(rows));
    if (rows.length < PAGE) return found;
    after = rows[rows.length - 1]!.id;
  }
}

export interface LinkReport {
  found: number;
  byReason: Partial<Record<DropReasonKind, number>>;
  linked: number;
  linkedSince: number;
  failed: { id: string; error: string }[];
}

export async function linkDroppedResults(
  admin: SupabaseClient,
  { apply, findOrCreate = findOrCreateCustomerId }: { apply: boolean; findOrCreate?: FindOrCreateCustomerId },
): Promise<LinkReport> {
  const found = await readUnlinkedDropped(admin);
  const report: LinkReport = { found: found.length, byReason: {}, linked: 0, linkedSince: 0, failed: [] };
  for (const r of found) report.byReason[r.reason] = (report.byReason[r.reason] ?? 0) + 1;
  if (!apply) return report;

  for (const r of found) {
    try {
      const customerId = await findOrCreate(r.email, newCustomerFields(r));
      const { data, error } = await admin
        .from("mp_config_responses")
        .update({ customer_id: customerId })
        .eq("id", r.id)
        .is("customer_id", null)
        .is("archived_at", null)
        .select("id");
      if (error) throw new Error(error.message);
      if (data?.length) report.linked += 1;
      else report.linkedSince += 1;
    } catch (e) {
      report.failed.push({ id: r.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return report;
}
