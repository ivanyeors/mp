import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";

const APP = process.env.SAVED_PAGES_URL;
const DB = process.env.SAVED_PAGES_DB_URL;
const SCRIPTS = ["freshness.mjs", "static-pages-browser.mjs", "staff-edit-browser.mjs", "tab-copy-browser.mjs"];

async function onlyTheStandInIsBehind(app: string, db: string): Promise<void> {
  const mark = `standin${Date.now().toString(36)}`;
  const heard = async () => {
    const answer = await fetch(`${db}/__preview/asked?for=${mark}`).catch(() => null);
    assert.ok(answer?.ok, `${db} is not the preview's stand-in database: it has no /__preview/asked`);
    return ((await answer.json()) as { asked: boolean }).asked;
  };
  assert.equal(await heard(), false);
  await fetch(`${app}/en-sg/shop?search=${mark}`);
  assert.equal(await heard(), true, `${app} does not read ${db}: a search on its shop never reached it. Nothing was written.`);
}

async function main() {
  if (!APP || !DB) {
    console.log("saved-pages.check.ts: skipped, set SAVED_PAGES_URL to a production build and SAVED_PAGES_DB_URL to the preview database it reads");
    return;
  }
  const answer = await fetch(`${APP}/en-sg/faq`).catch(() => null);
  assert.ok(answer?.headers.has("x-nextjs-cache"), `${APP} serves no saved page: it has to be a production build, started`);
  await onlyTheStandInIsBehind(APP, DB);
  const failed: string[] = [];
  for (const script of SCRIPTS) {
    const run = spawnSync(process.execPath, [path.join("scripts/perf", script), APP, DB], { encoding: "utf8" });
    console.log(`${run.status === 0 ? "ok  " : "FAIL"} ${script}`);
    if (run.status !== 0) failed.push(`${script}\n${(run.stdout + run.stderr).split("\n").filter((line) => !line.startsWith("ok")).join("\n")}`);
  }
  assert.deepEqual(failed, [], failed.join("\n"));
}

void main();
