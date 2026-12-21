import type { SupabaseClient } from "@supabase/supabase-js";
import { isCompanion, pickPartner } from "@/lib/results/paired-build";
import type { ResultWork } from "@/lib/results/staff-work-record";

type Member = { id: string; status: string | null; measured_by_type: string | null; measured_by_staff_id: string | null };

export type PartnerMove = { ok: true; partnerId: string | null; work: ResultWork | null } | { ok: false; error: string };

export async function moveMeasuredByOfPartner(
  admin: SupabaseClient,
  build: { id: string; paired_build_id: string },
  staffId: string,
): Promise<PartnerMove> {
  const { data, error } = await admin
    .from("mp_config_responses")
    .select("id,status,measured_by_type,measured_by_staff_id")
    .eq("paired_build_id", build.paired_build_id)
    .neq("id", build.id);
  if (error) return { ok: false, error: error.message };
  const members = (data ?? []) as Member[];
  const partner = isCompanion(build)
    ? (members.find((m) => m.id === build.paired_build_id) ?? null)
    : pickPartner(members, build.id);
  if (!partner || partner.measured_by_type !== "staff" || partner.measured_by_staff_id === staffId) {
    return { ok: true, partnerId: null, work: null };
  }
  const before = { measured_by_type: "staff", measured_by_staff_id: partner.measured_by_staff_id };
  const { error: moveErr } = await admin
    .from("mp_config_responses")
    .update({ measured_by_staff_id: staffId })
    .eq("id", partner.id)
    .eq("measured_by_type", "staff");
  if (moveErr) return { ok: false, error: moveErr.message };
  return {
    ok: true,
    partnerId: partner.id,
    work: {
      action: "result.measured_by_change",
      before,
      after: { measured_by_type: "staff", measured_by_staff_id: staffId },
    },
  };
}
