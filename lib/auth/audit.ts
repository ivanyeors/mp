import { supabaseAdmin } from "@/lib/supabase/server";
import type { AdminContext } from "@/lib/auth/admin";
import { actingProfile } from "@/lib/staff/working-as";

export interface AdminActionInput {
  actor: (Pick<AdminContext, "userId" | "email"> & { memberId?: string }) | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}

async function profileOf(memberId: string | undefined) {
  if (!memberId) return null;
  try {
    return await actingProfile(memberId);
  } catch {
    return null;
  }
}

export async function adminActionRecorded(input: AdminActionInput): Promise<boolean> {
  try {
    const admin = supabaseAdmin();
    const profile = await profileOf(input.actor?.memberId);
    const { error } = await admin.from("admin_audit_log").insert({
      ...(profile ? { actor_profile_id: profile.id } : {}),
      actor_id: input.actor?.userId ?? null,
      actor_email: input.actor?.email ?? null,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      before: (input.before ?? null) as never,
      after: (input.after ?? null) as never,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function recordAdminAction(input: AdminActionInput): Promise<void> {
  await adminActionRecorded(input);
}
