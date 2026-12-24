#!/usr/bin/env node
// Run the `*.check.ts` invariant scripts: assert-based guards, many written
// after a review found the same thing broken once already. For years they ran
// only when someone remembered `npx tsx <file>`, and eleven had drifted from
// the code by the time this runner put them in CI.
//
//   pnpm checks                   every check that needs no live service
//   pnpm checks --live            ...and the ones that need a database or site
//   pnpm checks <file>...         the checks for these files: a `*.check.ts`
//                                 runs itself; any other file runs the checks
//                                 in its own folder (what the hooks pass)
//
// Exits 1 if any check fails, printing the tail of each failure.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const TSX = path.join(ROOT, "node_modules/.bin/tsx");

// These read a real Supabase project or fetch a running site, so they fail
// anywhere without `.env.local`. Run them with --live after a migration or
// seed, or one at a time with the environment loaded:
//   npx tsx --env-file=.env.local <path to the check>
// answer-lede-coverage also WRITES
// `products.content` (it fills in missing seo_answer), and home-page-faq
// inserts and deletes `landing_sections` rows: point --live at the database
// you mean. explore-resize drives Chromium against the preview app
// (`.claude/skills/preview/preview start`), or EXPLORE_URL, and so does
// section-tree-fit, which also resets the preview's sample data.
// home-page-loading drives Chromium against the preview app, or HOME_URL.
// brand-logo drives Chromium too, against LOGO_URL: run it against a production
// build, since that is what picks the logo's file.
const LIVE = new Set([
  "app/[lang]/mp-config/configurator-page-faq.check.ts",
  "app/[lang]/shop/[slug]/pdp-page-faq.check.ts",
  "components/explore/explore-resize.check.ts",
  "components/explore/star-catch-board-staff.check.ts",
  "components/explore/star-catch-board.check.ts",
  "components/explore/star-catch/star-catch-e2e-phone.check.ts",
  "components/explore/star-catch/star-catch-e2e.check.ts",
  "components/explore/star-catch-fx-round.check.ts",
  "components/explore/star-catch-fx.check.ts",
  "components/explore/star-catch-hide.check.ts",
  "components/explore/star-catch-name.check.ts",
  "components/explore/star-catch-poem.check.ts",
  "components/explore/star-catch-round-notice.check.ts",
  "components/explore/star-catch-round-phone.check.ts",
  "components/explore/star-catch-round-pixels-hidpi.check.ts",
  "components/explore/star-catch-round-pixels.check.ts",
  "components/explore/star-catch-round-still.check.ts",
  "components/explore/star-catch-round.check.ts",
  "components/explore/star-catch-sheep-still.check.ts",
  "components/explore/star-catch-sheep-touch.check.ts",
  "components/explore/star-catch-sheep.check.ts",
  "components/page-faq/page-faq-section.check.ts",
  "components/sections/landing/home-page-faq.check.ts",
  "components/sections/landing/home-page-loading.check.ts",
  "components/settings/page-builder/section-tree-fit.check.ts",
  "components/settings/settings-faq.check.ts",
  "components/ui/brand-logo.check.ts",
  "lib/crm/dropped-columns.check.ts",
  "lib/marketing-consent/unsubscribe-route.check.ts",
  "lib/page-faq/page-faq.integration.check.ts",
  "lib/payment-reminders/reminder-columns.check.ts",
  "lib/rules-engine/api-roundtrip.check.ts",
  "lib/seo/answer-lede-coverage.check.ts",
  "lib/seo/page-faq-staging-signoff.check.ts",
  "scripts/perf/shell-features.check.ts",
  "scripts/perf/saved-pages.check.ts",
]);

// saved-pages runs freshness.mjs, static-pages-browser.mjs, staff-edit-browser.mjs
// and tab-copy-browser.mjs against a production build on the preview's database.
// It writes to that database and makes it fail, so it runs after the others, by
// itself, and only where both addresses are given.
const SAVED_PAGES = "scripts/perf/saved-pages.check.ts";
const SAVED_PAGES_LIMIT_MS = 20 * 60_000;
const hasSavedPages = Boolean(process.env.SAVED_PAGES_URL && process.env.SAVED_PAGES_DB_URL);

// These need a Postgres with every migration applied, named by
// CRM_CHECK_DATABASE_URL. The sql job in CI (and
// scripts/check-dropped-filter-sql.sh locally) builds one and runs them;
// without it they are reported as skipped, never as passed.
const NEEDS_DB = new Set([
  "lib/crm/dropped-filter.check.ts",
  "lib/crm/lifecycle-stage.check.ts",
  "lib/crm/purchase-lines.check.ts",
  "lib/crm/reach-filters.check.ts",
]);
const hasDb = Boolean(process.env.CRM_CHECK_DATABASE_URL);

const args = process.argv.slice(2);
const live = args.includes("--live");
const named = args.filter((a) => !a.startsWith("--"));

function allChecks() {
  return execFileSync("git", ["ls-files", "*.check.ts"], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

function checksFor(file) {
  const rel = path.relative(ROOT, path.resolve(ROOT, file)).split(path.sep).join("/");
  if (rel.endsWith(".check.ts")) return existsSync(path.join(ROOT, rel)) ? [rel] : [];
  const dir = path.dirname(rel);
  if (!existsSync(path.join(ROOT, dir))) return [];
  return readdirSync(path.join(ROOT, dir))
    .filter((f) => f.endsWith(".check.ts"))
    .map((f) => (dir === "." ? f : `${dir}/${f}`));
}

const wanted = [...new Set(named.length ? named.flatMap(checksFor) : allChecks())];
const skipped = live ? [] : wanted.filter((f) => LIVE.has(f));
const noDb = hasDb ? [] : wanted.filter((f) => NEEDS_DB.has(f));
const noSavedPages = live && !hasSavedPages && wanted.includes(SAVED_PAGES);
const run = wanted.filter((f) => (live || !LIVE.has(f)) && (hasDb || !NEEDS_DB.has(f)) && !(noSavedPages && f === SAVED_PAGES));

if (!existsSync(TSX)) {
  console.error("checks: node_modules/.bin/tsx is missing. Run `pnpm install` first.");
  process.exit(1);
}
function reportSkipped() {
  for (const f of noDb) console.log(`SKIPPED ${f}: needs CRM_CHECK_DATABASE_URL (./scripts/check-dropped-filter-sql.sh runs it)`);
  if (noSavedPages) console.log(`SKIPPED ${SAVED_PAGES}: needs SAVED_PAGES_URL (a production build) and SAVED_PAGES_DB_URL (the preview database it reads)`);
}

if (run.length === 0) {
  reportSkipped();
  if (named.length === 0) console.log("checks: none found");
  else if (noDb.length) console.log(`\nchecks: 0 passed, 0 failed, ${noDb.length} skipped (need a database)`);
  process.exit(0);
}

function runOne(file) {
  return new Promise((resolve) => {
    const child = spawn(TSX, [file], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const limit = file === SAVED_PAGES ? SAVED_PAGES_LIMIT_MS : 120_000;
    const timer = setTimeout(() => child.kill("SIGKILL"), limit);
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ file, ok: code === 0, out: signal ? `${out}\n(killed after ${limit / 1000}s)` : out });
    });
  });
}

const queue = run.filter((f) => f !== SAVED_PAGES);
const results = [];
await Promise.all(
  Array.from({ length: Math.min(availableParallelism(), 6, queue.length) }, async () => {
    while (queue.length) results.push(await runOne(queue.shift()));
  }),
);

if (run.includes(SAVED_PAGES)) results.push(await runOne(SAVED_PAGES));

const failed = results.filter((r) => !r.ok).sort((a, b) => a.file.localeCompare(b.file));
for (const r of failed) {
  const tail = r.out.split("\n").filter((l) => l.trim() && !/^\s+at /.test(l)).slice(-15);
  console.error(`\nFAIL ${r.file}\n${tail.map((l) => `  ${l}`).join("\n")}`);
}
reportSkipped();
console.log(
  `\nchecks: ${results.length - failed.length} passed, ${failed.length} failed` +
    (skipped.length ? `, ${skipped.length} skipped (need --live)` : "") +
    (noDb.length ? `, ${noDb.length} skipped (need a database)` : "") +
    (noSavedPages ? ", 1 skipped (needs a production build)" : ""),
);
process.exit(failed.length ? 1 : 0);
