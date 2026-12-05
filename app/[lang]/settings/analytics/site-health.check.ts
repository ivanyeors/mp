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
  ["getSiteHealth", "getPageSpeed", "getBingVisibility"],
);
for (const [, name, , firstLine] of exported) {
  assert.equal(firstLine, 'await assertAdmin("analytics");', `${name} must check the analytics permission first`);
}
assert.match(actions, /parseSearchHealthRange\(input\?\.range\)/);
assert.match(actions, /selectAll</);

assert.match(card, /<SiteHealthPanel \/>[\s\S]*<PageSpeedPanel \/>[\s\S]*<BingPanel range=\{range\} \/>/);

console.log("site-health.check.ts: ok");
