import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFieldId, type FieldId } from "./field";
import { replay, type Result } from "./round";
import { RULES } from "./rules";
import { replay as replayV1, type Result as ResultV1 } from "./v1/round";
import { RULES as RULES_V1 } from "./v1/rules";
import { SIM_VERSION } from "./version";

export type Replay = (seed: number, field: FieldId, taps: readonly number[]) => { result: Result | ResultV1 } | null;

export const AUDIT_SIMS: Readonly<Record<number, Replay>> = {
  1: (seed, field, taps) => replayV1(RULES_V1, seed, field, taps),
  [SIM_VERSION]: (seed, field, taps) => replay(RULES, seed, field, taps),
};

export const AUDIT_COLUMNS = "id, sim_version, field, seed, taps, taps_sha256, score, stats";

export interface FinishedRunRow {
  id: string;
  sim_version: number | string;
  field: string;
  seed: number | string;
  taps: unknown;
  taps_sha256: string | null;
  score: number | string | null;
  stats: unknown;
}

export type RunVerdict = { kind: "ok" } | { kind: "skipped"; simVersion: number } | { kind: "mismatch"; reasons: string[] };

export interface AuditSummary {
  checked: number;
  ok: number;
  skipped: Map<number, number>;
  mismatches: { id: string; reasons: string[] }[];
}

export function tapsDigest(taps: readonly number[]): string {
  return createHash("sha256").update(`[${taps.join(",")}]`).digest("hex");
}

function wholeNumbers(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length % 3 !== 0) return null;
  return value.every((n) => typeof n === "number" && Number.isSafeInteger(n)) ? (value as number[]) : null;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function statsDiffer(stored: unknown, replayed: Result | ResultV1): string[] {
  const kept = stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  const keys = [...new Set([...Object.keys(kept), ...Object.keys(replayed)])].sort();
  return keys.filter((k) => canonical(kept[k]) !== canonical((replayed as unknown as Record<string, unknown>)[k]));
}

export function auditRun(row: FinishedRunRow, sims: Readonly<Record<number, Replay>> = AUDIT_SIMS): RunVerdict {
  const version = Number(row.sim_version);
  const sim = Object.hasOwn(sims, version) ? sims[version] : undefined;
  if (!sim) return { kind: "skipped", simVersion: version };

  const reasons: string[] = [];
  const taps = wholeNumbers(row.taps);
  const seed = Number(row.seed);
  if (!taps) reasons.push("the stored taps are not a list of whole numbers in threes");
  else if (tapsDigest(taps) !== row.taps_sha256) reasons.push("the stored digest is not the digest of the stored taps");
  if (!isFieldId(row.field)) reasons.push("the stored field is not a field");
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 4294967295) reasons.push("the stored seed is not a 32-bit seed");
  if (reasons.length > 0) return { kind: "mismatch", reasons };

  const played = sim(seed, row.field as FieldId, taps!);
  if (!played) return { kind: "mismatch", reasons: ["the stored taps do not replay (a tap the rules refuse)"] };
  const score = row.score === null ? null : Number(row.score);
  if (score !== played.result.score) reasons.push(`score stored ${score ?? "none"}, replayed ${played.result.score}`);
  const differ = statsDiffer(row.stats, played.result);
  if (differ.length > 0) reasons.push(`stats differ in ${differ.join(", ")}`);
  return reasons.length > 0 ? { kind: "mismatch", reasons } : { kind: "ok" };
}

export function auditRuns(rows: readonly FinishedRunRow[], sims: Readonly<Record<number, Replay>> = AUDIT_SIMS): AuditSummary {
  const summary: AuditSummary = { checked: 0, ok: 0, skipped: new Map(), mismatches: [] };
  for (const row of rows) {
    const verdict = auditRun(row, sims);
    if (verdict.kind === "skipped") {
      summary.skipped.set(verdict.simVersion, (summary.skipped.get(verdict.simVersion) ?? 0) + 1);
      continue;
    }
    summary.checked += 1;
    if (verdict.kind === "ok") summary.ok += 1;
    else summary.mismatches.push({ id: String(row.id), reasons: verdict.reasons });
  }
  return summary;
}

export function auditReport(summary: AuditSummary): string[] {
  const lines = summary.mismatches.map((m) => `mismatch ${m.id}: ${m.reasons.join("; ")}`);
  const skipped = [...summary.skipped.entries()].sort(([a], [b]) => a - b);
  const skippedText = skipped.length
    ? `; skipped ${skipped.map(([v, n]) => `${n} of sim version ${v}`).join(", ")} (no longer in the code)`
    : "";
  lines.push(`star catch audit: ${summary.checked} checked, ${summary.ok} match, ${summary.mismatches.length} mismatch${skippedText}`);
  return lines;
}

export async function readFinishedRuns(db: Pick<SupabaseClient, "from">, pageSize = 1000): Promise<FinishedRunRow[]> {
  const rows: FinishedRunRow[] = [];
  let after: string | null = null;
  for (;;) {
    let query = db.from("star_catch_runs").select(AUDIT_COLUMNS).eq("status", "finished");
    if (after !== null) query = query.gt("id", after);
    const { data, error } = await query.order("id", { ascending: true }).limit(pageSize);
    if (error) throw new Error(`star_catch_runs: ${error.message}`);
    const page = (data ?? []) as unknown as FinishedRunRow[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
    after = String(page[page.length - 1].id);
  }
}
