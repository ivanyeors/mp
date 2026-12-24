/**
 * Runs configurator-reload.mjs: a reload on the review step must not come up
 * later than on a build of the code before the change (the baseline).
 *
 *   CONFIGURATOR_URL=http://localhost:3240 CONFIGURATOR_SUPABASE_URL=http://127.0.0.1:54334 \
 *   CONFIGURATOR_BASELINE_URL=http://localhost:3200 CONFIGURATOR_BASELINE_SUPABASE_URL=http://127.0.0.1:54329 \
 *     pnpm checks --live scripts/perf/configurator-reload.check.ts
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const {
  CONFIGURATOR_URL: app,
  CONFIGURATOR_SUPABASE_URL: database,
  CONFIGURATOR_BASELINE_URL: baseline,
  CONFIGURATOR_BASELINE_SUPABASE_URL: baselineDatabase,
} = process.env;
assert.ok(app && database && baseline && baselineDatabase, "set the four addresses above: there is no default, because this saves Drafts");

const run = spawnSync("node", ["scripts/perf/configurator-reload.mjs", "5", baseline, baselineDatabase, app, database], { encoding: "utf8" });
console.log(run.stdout + run.stderr);
assert.equal(run.status, 0, run.stdout + run.stderr);
