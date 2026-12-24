/**
 * Runs configurator-returns.mjs on a phone and a desktop: every way back into a
 * configurator, and what happens when the review step's scripts cannot download.
 *
 * Needs a production build (the dev server splits scripts differently) on the
 * preview's stand-in database, and saves nothing until it has seen the app read
 * that database. Without both addresses `pnpm checks` reports it as skipped:
 *   CONFIGURATOR_URL=http://localhost:3240 CONFIGURATOR_SUPABASE_URL=http://127.0.0.1:54334 \
 *     pnpm checks --live scripts/perf/configurator-returns.check.ts
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const { CONFIGURATOR_URL: app, CONFIGURATOR_SUPABASE_URL: database } = process.env;
assert.ok(app && database, "set CONFIGURATOR_URL and CONFIGURATOR_SUPABASE_URL: there is no default, because this saves Drafts");

for (const profile of ["desktop", "mobile"]) {
  const run = spawnSync("node", ["scripts/perf/configurator-returns.mjs", app, profile, database], { encoding: "utf8" });
  console.log(`${profile}\n${run.stdout}${run.stderr}`);
  assert.equal(run.status, 0, `${profile}: a case failed\n${run.stdout.split("\n").filter((line) => line.startsWith("FAIL")).join("\n")}${run.stderr}`);
}
