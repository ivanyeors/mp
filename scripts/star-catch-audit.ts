/**
 * Re-derives every stored Star catch total (PRD-star-catch, ADR 0071): for each
 * finished run it checks that the stored SHA-256 is the digest of the stored
 * taps, replays (sim version, seed, field, taps) with the simulation in
 * lib/star-catch, and compares the total and the stats with what is stored.
 *
 *   pnpm star-catch:audit                                  the live database (service role, from .env.local)
 *   pnpm exec tsx scripts/star-catch-audit.ts --from-json runs.json   rows exported as a JSON array
 *
 * Prints one line per run that does not match (its id and what differs, never
 * its taps or its owner), then a count, and exits 1 if any run does not match.
 * Runs of a sim version this code no longer has are skipped and counted.
 * Read only: one paged select on star_catch_runs, nothing written.
 */
import { readFileSync } from "node:fs";
import { auditReport, auditRuns, readFinishedRuns, type FinishedRunRow } from "../lib/star-catch/audit";

const NEEDED = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];

async function rows(): Promise<FinishedRunRow[]> {
  const at = process.argv.indexOf("--from-json");
  if (at >= 0) {
    const path = process.argv[at + 1];
    if (!path) throw new Error("--from-json needs a file");
    const parsed: unknown = JSON.parse(readFileSync(path === "-" ? 0 : path, "utf8"));
    if (!Array.isArray(parsed)) throw new Error("--from-json: the file is not a JSON array of runs");
    return parsed as FinishedRunRow[];
  }
  const missing = NEEDED.filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`set ${missing.join(" and ")} (the service role), or pass --from-json`);
  const { supabaseAdmin } = await import("../lib/supabase/server");
  return readFinishedRuns(supabaseAdmin());
}

async function main() {
  const summary = auditRuns(await rows());
  for (const line of auditReport(summary)) console.log(line);
  process.exitCode = summary.mismatches.length > 0 ? 1 : 0;
}

main().catch((e) => {
  console.error(`star catch audit failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 2;
});
