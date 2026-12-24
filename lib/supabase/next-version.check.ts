import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const FRESHNESS_LAST_PASSED_ON = "16.5.3";

const asked = (JSON.parse(readFileSync(path.resolve("package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies.next!;
const installed = (createRequire(path.resolve("package.json"))("next/package.json") as { version: string }).version;

for (const [where, version] of [["package.json asks for", asked.replace(/^[\^~]/, "")], ["node_modules holds", installed]]) {
  assert.equal(
    version,
    FRESHNESS_LAST_PASSED_ON,
    `${where} Next ${version}, but saveBriefly() in lib/supabase/tagged-fetch.ts sets fields on a store inside Next and was last proven on ${FRESHNESS_LAST_PASSED_ON}. ` +
      "If Next moved them, a page whose read failed is saved for 60 seconds, not one. Build, start the build on the preview's database, run " +
      "`node scripts/perf/freshness.mjs <app> <database>`, and when it passes set FRESHNESS_LAST_PASSED_ON here to the new version.",
  );
}
console.log("next-version.check.ts: ok");
