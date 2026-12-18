import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/server";
import { secretMatches } from "@/lib/auth/secret";
import type { MpConfigVariant } from "@/lib/mp-config/flow-variant";
import { answeredByStaff } from "@/lib/customer-pillow/pillow-for";
import { normaliseResultEmail } from "@/lib/results/owner";
import {
  draftAnswersFrom,
  draftConfiguratorOf,
  type DraftAnswers,
} from "@/lib/configurator/continue-draft";

export type ResumeDraft = {
  id: string;
  token: string;
  answers: Partial<DraftAnswers>;
  email: string;
  configurator: MpConfigVariant;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const snapshotEmail = (snapshot: unknown) =>
  snapshot && typeof snapshot === "object" && "customer_email" in snapshot && typeof snapshot.customer_email === "string"
    ? normaliseResultEmail(snapshot.customer_email)
    : null;

// ponytail: the link's Audit Log entry is written after the link, best-effort, so a link whose entry
// failed to write still pre-fills the account's email. Upgrade: mark the email on the row in the link's own write.
async function emailGivenByAStaffLink(admin: SupabaseClient, id: string, email: string): Promise<boolean> {
  const { data, error } = await admin
    .from("admin_audit_log")
    .select("before, after")
    .eq("entity_type", "result")
    .eq("entity_id", id)
    .eq("action", "result.customer_link");
  if (error) return true;
  return (data ?? []).some((link) => snapshotEmail(link.after) === email && snapshotEmail(link.before) !== email);
}

export async function loadResumeDraft(
  id: string | undefined,
  token: string | undefined,
): Promise<ResumeDraft | null> {
  if (!id || !UUID.test(id) || !token) return null;
  const admin = supabaseAdmin();
  const { data: row } = await admin
    .from("mp_config_responses")
    .select("id, status, source, product_type, data, customer_email, access_token")
    .eq("id", id)
    .maybeSingle();
  if (!row || row.status != null) return null;
  if ((row.product_type ?? "pillow") !== "pillow") return null;
  if (row.source === "staff_assisted") return null;
  if (!secretMatches(row.access_token ?? undefined, token)) return null;

  const answers = draftAnswersFrom(row.data);
  if (answeredByStaff(row.data)) {
    delete answers.pillowFor;
    delete answers.sleeperId;
  }
  const email = normaliseResultEmail(row.customer_email);
  return {
    id: row.id,
    token,
    answers,
    email: email && !(await emailGivenByAStaffLink(admin, row.id, email)) ? row.customer_email : "",
    configurator: draftConfiguratorOf(row.data),
  };
}
