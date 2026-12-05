import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const actions = readFileSync(join(dir, "site-health-actions.ts"), "utf8");
const card = readFileSync(join(dir, "SearchHealthCard.tsx"), "utf8");

assert.match(actions, /^"use server";/);
const exported = [...actions.matchAll(/export async function (\w+)\(([^)]*)\)[^{]*\{\s*([^\n]*)/g)];
assert.deepEqual(
  exported.map((m) => m[1]),
  ["getSiteHealth", "getPageSpeed", "getBingVisibility", "getStrikingDistance"],
);
for (const [, name, , firstLine] of exported) {
  assert.equal(firstLine, 'await assertAdmin("analytics");', `${name} must check the analytics permission first`);
}
assert.match(actions, /parseSearchHealthRange\(input\?\.range\)/);
assert.match(actions, /selectAll</);

assert.match(
  card,
  /<SiteHealthPanel \/>[\s\S]*<PageSpeedPanel \/>[\s\S]*<BingPanel range=\{range\} \/>\s*<\/SearchHealthSection>\s*<SearchHealthSection\s+title="Searches close to page one"[\s\S]*?<StrikingDistancePanel \/>/,
);
assert.match(actions, /loadStrikingDistance\(\{ newestDate, rollup \}/);

const root = join(dir, "../../../..");
const serverOnly = /from "(@\/lib\/google\/[^"]*|@\/lib\/supabase\/[^"]*|@\/lib\/seo-metrics\/ingest-[^"]*)"/;
for (const panel of ["SiteHealthPanel.tsx", "PageSpeedPanel.tsx", "BingPanel.tsx", "StrikingDistancePanel.tsx"]) {
  const source = readFileSync(join(dir, panel), "utf8");
  for (const [, target] of source.matchAll(/^import (?!type )[^;]*?from "@\/lib\/seo-metrics\/([\w-]+)";/gm)) {
    const imported = readFileSync(join(root, "lib/seo-metrics", `${target}.ts`), "utf8");
    assert.doesNotMatch(
      imported,
      serverOnly,
      `${panel} runs in the browser but imports values from lib/seo-metrics/${target}.ts, which pulls in server-only code; import its types only`,
    );
  }
}

console.log("site-health.check.ts: ok");
