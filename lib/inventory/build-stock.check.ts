import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { findStockShortages } from "@/lib/build-assembly";
import { shelfShortages } from "./build-stock";

const POOLED_READER = "lib/inventory/build-stock.ts";

const NOT_A_BUILD_CHECK: Record<string, { reads: number | "any"; why: string }> = {
  "app/[lang]/settings/costings/page.tsx": { reads: 1, why: "values the stock on hand, own counts only" },
  "app/[lang]/settings/inventory/page.tsx": { reads: "any", why: "Inventory shows each Item's own count (slice 04)" },
  "app/[lang]/settings/inventory/actions.ts": { reads: "any", why: "Stock in and Stock out of single Items (slice 04)" },
  "app/api/telegram/webhook/route.ts": { reads: "any", why: "the bot's stock commands on single Items (slice 04)" },
  "app/api/shop/customize/route.ts": { reads: 1, why: "covers, cases, protectors and packaging offered with a bolster, never a filling" },
  "lib/configurator/pre-order-persist.ts": { reads: 1, why: "the cover and case chosen, never a filling" },
  "lib/shop/customization-inventory.ts": { reads: 2, why: "covers, cases, protectors and packaging offered, never a filling" },
  "lib/shop/customization-llm.ts": { reads: 1, why: "each filling's own on_hand in a payload; nothing compares or shows it" },
  "lib/staff-orders/builds.ts": { reads: 1, why: "the cover and case options, never a filling" },
};

type Source = { path: string; src: string };

function callArguments(src: string, name: string): string[] {
  const calls: string[] = [];
  for (const match of src.matchAll(new RegExp(`(?<!function )\\b${name}\\(`, "g"))) {
    const start = match.index + match[0].length;
    let depth = 1;
    let end = start;
    while (end < src.length && depth > 0) {
      if (src[end] === "(") depth += 1;
      if (src[end] === ")") depth -= 1;
      end += 1;
    }
    calls.push(src.slice(start, end - 1));
  }
  return calls;
}

function skipsThePooledPath(files: readonly Source[]): string[] {
  const faults: string[] = [];
  for (const { path, src } of files) {
    const reads = src.match(/["'`]inventory_balances["'`]/g)?.length ?? 0;
    const allowed = path === POOLED_READER ? 1 : (NOT_A_BUILD_CHECK[path]?.reads ?? 0);
    if (allowed !== "any" && reads > allowed) {
      faults.push(`${path}: reads inventory_balances ${reads} times, ${allowed} allowed`);
    }
    for (const args of callArguments(src, "findStockShortages")) {
      if (!/\bbases\b/.test(args)) faults.push(`${path}: calls findStockShortages without the bases`);
    }
    if (path !== POOLED_READER && /\bloadShelf\(/.test(src) && !/\b(shelfShortages|findStockShortages)\(/.test(src)) {
      faults.push(`${path}: loads the shelf and compares it some other way`);
    }
  }
  return faults;
}

const ROOTS = ["app", "lib", "components", "hooks"];
const isSource = (path: string) =>
  /\.tsx?$/.test(path) && !/\.(check|test)\.tsx?$/.test(path) && !path.includes("__tests__");

const files: Source[] = execSync(`git ls-files --cached --others --exclude-standard -- ${ROOTS.join(" ")}`, { encoding: "utf8" })
  .split("\n")
  .filter(isSource)
  .map((path) => ({ path, src: readFileSync(path, "utf8") }));

const onDisk = ROOTS.flatMap((root) =>
  (readdirSync(root, { recursive: true }) as string[]).map((path) => `${root}/${path}`).filter(isSource),
);
for (const root of ROOTS) {
  const topLevel = onDisk.filter((path) => path.startsWith(`${root}/`) && path.split("/").length === 2);
  assert.ok(topLevel.length > 0, `expected source files directly under ${root}/`);
}
const listed = new Set(files.map((f) => f.path));
assert.deepEqual(
  onDisk.filter((path) => !listed.has(path)),
  [],
  "every source file under app, lib, components and hooks must be scanned, those directly under each folder too",
);

assert.deepEqual(
  skipsThePooledPath(files),
  [],
  "a check that compares a build with what is on hand must use loadShelf with shelfShortages or findStockShortages (ADR 0076). " +
    "A reader that judges no filling goes on NOT_A_BUILD_CHECK, with why",
);

for (const path of [
  "app/api/results/[id]/assign/route.ts",
  "lib/results/assigned-build.ts",
  "lib/shop/customization-inventory.ts",
  "lib/staff-orders/builds.ts",
]) {
  assert.match(files.find((f) => f.path === path)?.src ?? "", /\bloadShelf\(/, `${path} must check its build through loadShelf`);
}
for (const [path, { reads }] of Object.entries(NOT_A_BUILD_CHECK)) {
  const found = files.find((f) => f.path === path)?.src.match(/["'`]inventory_balances["'`]/g)?.length ?? 0;
  if (reads !== "any") assert.equal(found, reads, `${path} no longer reads inventory_balances ${reads} times: correct its entry`);
}

const read = `admin.from("inventory_balances").select("item_id, on_hand")`;
const skipping: Source[] = [
  { path: "lib/new/check.ts", src: `const b = await ${read}; if (b < need) refuse();` },
  { path: "lib/staff-orders/builds.ts", src: `${read}; ${read};` },
  { path: "lib/new/short.ts", src: "findStockShortages(toStockLines(lines, necks), shelf.onHand, names)" },
  { path: "lib/new/own-way.ts", src: "const shelf = await loadShelf(admin, ids); if ((shelf.onHand.get(id) ?? 0) < need) refuse();" },
];
for (const file of skipping) assert.equal(skipsThePooledPath([file]).length, 1, `the check missed ${file.path}: ${file.src}`);
assert.deepEqual(
  skipsThePooledPath([
    { path: "lib/new/good.ts", src: "const shelf = await loadShelf(admin, ids); shelfShortages(needs, shelf);" },
    { path: "lib/new/also-good.ts", src: "findStockShortages(toStockLines(lines, necks), shelf.onHand, names, shelf.bases)" },
  ]),
  [],
);

let seed = 76;
const random = (n: number) => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return Math.floor((seed / 2147483648) * n);
};
let refused = 0;
for (let round = 0; round < 3000; round += 1) {
  const lines = Array.from({ length: 1 + random(5) }, () => ({ item_id: 1 + random(4), quantity: random(5) }));
  const onHand = new Map(Array.from({ length: random(5) }, (_, i) => [i + 1, random(9) - 2] as const));
  const reserved = new Map(Array.from({ length: random(5) }, (_, i) => [i + 1, random(3)] as const));
  const needs = new Map<number, number>();
  for (const l of lines) needs.set(l.item_id, (needs.get(l.item_id) ?? 0) + l.quantity);

  const before = [...needs]
    .filter(([id, need]) => (onHand.get(id) ?? 0) < need)
    .map(([id, need]) => ({ item_id: id, name: `Item #${id}`, needed: need, available: onHand.get(id) ?? 0 }));
  assert.deepEqual(findStockShortages(lines, onHand), before, "a build with no altered filling must be judged as before");

  const held = [...needs]
    .filter(([id, need]) => (onHand.get(id) ?? 0) < need + (reserved.get(id) ?? 0))
    .map(([id, need]) => [id, need, reserved.get(id) ?? 0, onHand.get(id) ?? 0, []]);
  assert.deepEqual(
    shelfShortages(needs, { onHand, bases: new Map() }, reserved).map((s) => [s.itemId, s.needed, s.reserved, s.onHand, s.includes]),
    held,
    "holds on plain Items must count as before",
  );
  refused += before.length;
}
assert.ok(refused > 500, "the comparison above must meet shortages");

console.log("build-stock.check: all assertions passed");
