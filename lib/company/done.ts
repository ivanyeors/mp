import { supabaseAdmin } from "@/lib/supabase/server";

const TABLE = "company_done_items";

export async function loadDone(): Promise<Set<string>> {
  const { data, error } = await supabaseAdmin().from(TABLE).select("ref");
  if (error) return new Set();
  return new Set((data ?? []).map((row) => String((row as { ref: unknown }).ref)));
}

export async function saveDone(input: { ref: string; agent: string; done: boolean; by: string }): Promise<void> {
  const table = supabaseAdmin().from(TABLE);
  const { error } = input.done
    ? await table.upsert({ ref: input.ref, agent: input.agent, done_by: input.by, done_at: new Date().toISOString() }, { onConflict: "ref" })
    : await table.delete().eq("ref", input.ref);
  if (error) throw new Error(`${TABLE}: ${error.message}`);
}
