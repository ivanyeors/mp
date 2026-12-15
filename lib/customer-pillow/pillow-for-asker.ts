import type { SupabaseClient } from "@supabase/supabase-js";

import { draftAnswersFrom, type DraftAnswers } from "@/lib/configurator/continue-draft";
import { inchesToCm, roundCm } from "@/lib/rules-engine/units";
import type { Customer } from "@/lib/types/ecommerce";

import { longDate } from "./sheet";

export type EarlierAnswers = Omit<Partial<DraftAnswers>, "name" | "pillowFor" | "sleeperId">;

export type PillowForSleeper = {
  id: string;
  name: string;
  earlier: { from: string; on: string; answers: EarlierAnswers } | null;
};

export type PillowForAsker = { name: string; sleepers: PillowForSleeper[] };

type FittingAnswerRow = {
  id: string;
  sleeper_id: string;
  fitted_at: string;
  shoulder_length_in: number | string | null;
  neck_to_back_in: number | string | null;
  head_to_back_in: number | string | null;
  neck_length_in: number | string | null;
  ear_discomfort_side_sleep: boolean | null;
  acid_reflux: boolean | null;
  uses_bolster: boolean | null;
};

const FITTING_ANSWER_COLUMNS =
  "id, sleeper_id, fitted_at, shoulder_length_in, neck_to_back_in, head_to_back_in, neck_length_in, ear_discomfort_side_sleep, acid_reflux, uses_bolster";

function resultAnswers(data: unknown): EarlierAnswers {
  const answers: Partial<DraftAnswers> = draftAnswersFrom(data);
  delete answers.name;
  delete answers.pillowFor;
  delete answers.sleeperId;
  return answers;
}

function fittingAnswers(f: FittingAnswerRow): EarlierAnswers {
  const out: EarlierAnswers = {};
  const cm = (v: number | string | null) => {
    const n = v === null ? NaN : Number(v);
    return Number.isFinite(n) && n > 0 ? String(roundCm(inchesToCm(n))) : null;
  };
  const yesNo = (v: boolean | null) => (v === null ? null : v ? "yes" : "no");
  const measures = [
    ["shoulderLength", f.shoulder_length_in],
    ["neckToBack", f.neck_to_back_in],
    ["headToBack", f.head_to_back_in],
    ["neckLength", f.neck_length_in],
  ] as const;
  for (const [key, v] of measures) {
    const c = cm(v);
    if (c) out[key] = c;
  }
  const flags = [
    ["earDiscomfortSideSleep", f.ear_discomfort_side_sleep],
    ["acidReflux", f.acid_reflux],
    ["usesBolster", f.uses_bolster],
  ] as const;
  for (const [key, v] of flags) {
    const a = yesNo(v);
    if (a) out[key] = a;
  }
  return out;
}

type Earlier = { sleeperId: string; from: string; answers: EarlierAnswers };

export function latestEarlierAnswers(candidates: readonly Earlier[]): Map<string, PillowForSleeper["earlier"]> {
  const out = new Map<string, PillowForSleeper["earlier"]>();
  for (const c of candidates) {
    if (Object.keys(c.answers).length === 0) continue;
    const had = out.get(c.sleeperId);
    if (!had || had.from < c.from) out.set(c.sleeperId, { from: c.from, on: longDate(c.from), answers: c.answers });
  }
  return out;
}

async function earlierResults(admin: SupabaseClient, sleeperIds: string[]): Promise<Earlier[]> {
  const { data: ties, error } = await admin
    .from("order_item_sleepers")
    .select("order_item_id, sleeper_id")
    .in("sleeper_id", sleeperIds)
    .is("removed_at", null);
  if (error) throw new Error(error.message);
  const tied = (ties ?? []) as { order_item_id: string; sleeper_id: string }[];
  if (!tied.length) return [];
  const { data: items, error: itemsErr } = await admin
    .from("order_items")
    .select("id, customization_snapshot")
    .in("id", [...new Set(tied.map((t) => t.order_item_id))]);
  if (itemsErr) throw new Error(itemsErr.message);
  const resultOf = new Map(
    ((items ?? []) as { id: string; customization_snapshot: { result_id?: unknown } | null }[]).flatMap((i) => {
      const r = i.customization_snapshot?.result_id;
      return typeof r === "string" ? [[String(i.id), r] as const] : [];
    }),
  );
  if (!resultOf.size) return [];
  const { data: results, error: resultsErr } = await admin
    .from("mp_config_responses")
    .select("id, data, created_at")
    .in("id", [...new Set(resultOf.values())]);
  if (resultsErr) throw new Error(resultsErr.message);
  const byId = new Map(((results ?? []) as { id: string; data: unknown; created_at: string }[]).map((r) => [String(r.id), r]));
  return tied.flatMap((t) => {
    const r = byId.get(resultOf.get(String(t.order_item_id)) ?? "");
    return r ? [{ sleeperId: String(t.sleeper_id), from: r.created_at, answers: resultAnswers(r.data) }] : [];
  });
}

async function earlierFittings(admin: SupabaseClient, customerId: string, sleeperIds: string[]): Promise<Earlier[]> {
  const { data, error } = await admin
    .from("customer_fittings")
    .select(FITTING_ANSWER_COLUMNS)
    .eq("customer_id", customerId)
    .in("sleeper_id", sleeperIds);
  if (error) throw new Error(error.message);
  return ((data ?? []) as FittingAnswerRow[]).map((f) => ({
    sleeperId: String(f.sleeper_id),
    from: f.fitted_at,
    answers: fittingAnswers(f),
  }));
}

export async function loadPillowForAsker(admin: SupabaseClient, customer: Customer | null): Promise<PillowForAsker | null> {
  if (!customer) return null;
  const name = [customer.first_name, customer.last_name].filter(Boolean).join(" ");
  try {
    const { data, error } = await admin
      .from("customer_sleepers")
      .select("id, name")
      .eq("customer_id", customer.id)
      .order("created_at");
    if (error) throw new Error(error.message);
    const rows = ((data ?? []) as { id: string; name: string }[]).map((s) => ({ id: String(s.id), name: String(s.name) }));
    if (!rows.length) return { name, sleepers: [] };
    const ids = rows.map((s) => s.id);
    const [results, fittings] = await Promise.all([earlierResults(admin, ids), earlierFittings(admin, customer.id, ids)]);
    const earlier = latestEarlierAnswers([...results, ...fittings]);
    return { name, sleepers: rows.map((s) => ({ ...s, earlier: earlier.get(s.id) ?? null })) };
  } catch (e) {
    console.error("Could not load the account's names for Pillow for", customer.id, e);
    return { name, sleepers: [] };
  }
}
