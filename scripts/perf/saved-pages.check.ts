import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";

const APP = process.env.SAVED_PAGES_URL ?? "http://localhost:3100";
const DB = process.env.SAVED_PAGES_DB_URL ?? "http://127.0.0.1:54329";
const SCRIPTS = ["freshness.mjs", "static-pages-browser.mjs", "staff-edit-browser.mjs", "tab-copy-browser.mjs"];

async function main() {
  const answer = await fetch(`${APP}/en-sg/faq`).catch(() => null);
  assert.ok(
    answer?.headers.has("x-nextjs-cache"),
    `${APP} serves no saved page. Build and start a production build on the preview's database, then name them: SAVED_PAGES_URL=... SAVED_PAGES_DB_URL=... pnpm checks --live scripts/perf/saved-pages.check.ts`,
  );
  const failed: string[] = [];
  for (const script of SCRIPTS) {
    const run = spawnSync(process.execPath, [path.join("scripts/perf", script), APP, DB], { encoding: "utf8" });
    console.log(`${run.status === 0 ? "ok  " : "FAIL"} ${script}`);
    if (run.status !== 0) failed.push(`${script}\n${(run.stdout + run.stderr).split("\n").filter((line) => !line.startsWith("ok")).join("\n")}`);
  }
  assert.deepEqual(failed, [], failed.join("\n"));
}

void main();
