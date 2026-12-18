import type { SupabaseClient } from "@supabase/supabase-js";

import type { Sleeper } from "./people";
import { LINK_MARKS, normaliseResultEmail } from "@/lib/results/owner";

import { answeredByStaff, PILLOW_FOR_KEYS, pillowForOf, sleeperIdOf, trustsPillowFor } from "./pillow-for";

export const SLEEPER_NAME_MAX = 80;

export function sleeperNameKey(name: string): string {
  return name.trim().toLowerCase();
}

export type ResultSleeperAnswer = { sleeperId: string | null } | { newName: string } | null;

export function resultSleeperAnswer(data: unknown, sleepers: readonly Sleeper[]): ResultSleeperAnswer {
  const answer = pillowForOf(data);
  if (answer === null) return null;
  if (answer === "self") return { sleeperId: null };
  const picked = sleepers.find((s) => s.id === sleeperIdOf(data));
  if (picked) return { sleeperId: picked.id };
  const typed = (data as Record<string, unknown>).name;
  const name = typeof typed === "string" ? typed.trim().slice(0, SLEEPER_NAME_MAX).trim() : "";
  if (!name) return null;
  const same = sleepers.find((s) => sleeperNameKey(s.name) === sleeperNameKey(name));
  return same ? { sleeperId: same.id } : { newName: name };
}

export type ResultPerson = { sleeperId: string | null } | { newName: string } | { someoneElse: true };

export function resultPerson(row: { source: string | null; data: unknown }, sleepers: readonly Sleeper[]): ResultPerson {
  const trusted = trustsPillowFor(row);
  const answer = trusted ? resultSleeperAnswer(row.data, sleepers) : null;
  if (answer !== null) return answer;
  return trusted && pillowForOf(row.data) === "other" ? { someoneElse: true } : { sleeperId: null };
}

export type ResultLine = { orderItemId: string; resultId: string; quantity: number };

const UNIQUE_VIOLATION = "23505";

async function customerSleepers(admin: SupabaseClient, customerId: string): Promise<Sleeper[]> {
  const { data, error } = await admin.from("customer_sleepers").select("id, name").eq("customer_id", customerId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; name: string }[]).map((s) => ({ id: String(s.id), name: String(s.name) }));
}

async function sleeperNamed(admin: SupabaseClient, customerId: string, name: string, known: Sleeper[]): Promise<string> {
  const { data, error } = await admin
    .from("customer_sleepers")
    .insert({ customer_id: customerId, name, created_by: "customer" })
    .select("id")
    .single();
  if (!error && data) {
    known.push({ id: String(data.id), name });
    return String(data.id);
  }
  if (error?.code !== UNIQUE_VIOLATION) throw new Error(error?.message ?? "Could not add the name");
  const again = (await customerSleepers(admin, customerId)).find((s) => sleeperNameKey(s.name) === sleeperNameKey(name));
  if (!again) throw new Error("Could not add the name");
  known.push(again);
  return again.id;
}

export async function writeResultSleepers(
  admin: SupabaseClient,
  input: { customerId: string | null; lines: readonly ResultLine[] },
): Promise<number> {
  if (!input.customerId || input.lines.length === 0) return 0;
  const customerId = input.customerId;
  const { data, error } = await admin
    .from("mp_config_responses")
    .select("id, data, source")
    .in("id", input.lines.map((l) => l.resultId));
  if (error) throw new Error(error.message);
  const answers = new Map(
    ((data ?? []) as { id: string; data: unknown; source: string | null }[])
      .filter(trustsPillowFor)
      .map((r) => [String(r.id), r.data]),
  );
  if (![...answers.values()].some((d) => pillowForOf(d) !== null)) return 0;

  const sleepers = await customerSleepers(admin, customerId);
  const rows: { order_item_id: string; unit: number; sleeper_id: string | null; answered_by: "result" }[] = [];
  for (const line of input.lines) {
    const answer = resultSleeperAnswer(answers.get(line.resultId), sleepers);
    if (answer === null) continue;
    const sleeperId = "newName" in answer ? await sleeperNamed(admin, customerId, answer.newName, sleepers) : answer.sleeperId;
    for (let unit = 1; unit <= line.quantity; unit++) {
      rows.push({ order_item_id: line.orderItemId, unit, sleeper_id: sleeperId, answered_by: "result" });
    }
  }
  if (rows.length === 0) return 0;
  const { error: writeErr } = await admin
    .from("order_item_sleepers")
    .upsert(rows, { onConflict: "order_item_id,unit", ignoreDuplicates: true });
  if (writeErr) throw new Error(writeErr.message);
  return rows.length;
}

export async function keepOnlyTrustedPillowFor<M extends Record<string, unknown> | undefined>(
  admin: SupabaseClient,
  resultId: string | undefined,
  measurements: M,
  email?: string,
): Promise<M> {
  if (!measurements) return measurements;
  const kept: Record<string, unknown> = { ...measurements };
  delete kept.pillowForBy;
  for (const mark of LINK_MARKS) delete kept[mark];
  const { data, error } = resultId
    ? await admin.from("mp_config_responses").select("data, customer_email").eq("id", resultId).maybeSingle()
    : { data: null, error: null };
  const stored = error ? undefined : (data?.data as Record<string, unknown> | undefined);
  const sameEmail = email === undefined || normaliseResultEmail(email) === normaliseResultEmail(data?.customer_email);
  if (sameEmail) for (const mark of LINK_MARKS) if (stored?.[mark] !== undefined) kept[mark] = stored[mark];
  const sent = sleeperIdOf(measurements);
  if (sent && sleeperIdOf(stored) !== sent) delete kept.sleeperId;
  if (!stored || !answeredByStaff(stored)) return kept as M;
  for (const key of PILLOW_FOR_KEYS) delete kept[key];
  if (!sameEmail) return kept as M;
  for (const key of PILLOW_FOR_KEYS) if (stored[key] !== undefined) kept[key] = stored[key];
  return kept as M;
}
