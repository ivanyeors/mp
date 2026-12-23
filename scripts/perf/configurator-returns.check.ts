/**
 * Runs configurator-returns.mjs on a phone and a desktop: every way back into a
 * configurator, and what happens when the review step's scripts cannot download.
 *
 * Needs a production build (the dev server splits scripts differently) on the
 * stand-in database, because it saves Drafts:
 *   CONFIGURATOR_URL=http://localhost:3240 CONFIGURATOR_SUPABASE_URL=http://127.0.0.1:54334 \
 *     pnpm checks --live scripts/perf/configurator-returns.check.ts
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const app = process.env.CONFIGURATOR_URL ?? "http://localhost:3000";
const database = process.env.CONFIGURATOR_SUPABASE_URL ?? "http://127.0.0.1:54329";
assert.ok(/^http:\/\/(localhost|127\.0\.0\.1):/.test(app), `${app} is not a local build, and this check saves Drafts`);

for (const profile of ["desktop", "mobile"]) {
  const run = spawnSync("node", ["scripts/perf/configurator-returns.mjs", app, profile, database], { encoding: "utf8" });
  console.log(`${profile}\n${run.stdout}${run.stderr}`);
  assert.equal(run.status, 0, `${profile}: a case failed\n${run.stdout.split("\n").filter((line) => line.startsWith("FAIL")).join("\n")}`);
}
