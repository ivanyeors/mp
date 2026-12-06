import { supabaseAdmin } from "@/lib/supabase/server";

export async function memberDisplayName(memberId: string): Promise<string | null> {
  const db = supabaseAdmin();
  const [profiles, member] = await Promise.all([
    db.from("mp_staff").select("name").eq("admin_user_id", memberId).is("archived_at", null),
    db.from("admin_users").select("email").eq("id", memberId).maybeSingle(),
  ]);
  if (profiles.error) throw new Error(profiles.error.message);
  if (member.error) throw new Error(member.error.message);
  const names = ((profiles.data ?? []) as { name: string }[]).map((p) => p.name.trim()).filter(Boolean);
  if (names.length === 1) return names[0];
  return (member.data as { email: string } | null)?.email ?? null;
}
