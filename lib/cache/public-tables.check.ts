import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { PUBLIC_TABLES, RPC_READS, RPC_WRITES, VIEW_SOURCES } from "./public-tables";

const DIR = path.join(import.meta.dirname, "../../supabase/migrations");
const migrations = readdirSync(DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(DIR, f), "utf8").replace(/--[^\n]*/g, ""));

const functions = new Map<string, string>();
const views = new Map<string, string>();
const triggers = new Map<string, { table: string; fn: string }>();
for (const sql of migrations) {
  for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?(\w+)"?\s*\([\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\2/gi)) {
    functions.set(m[1]!, m[3]!);
  }
  for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?view\s+(?:public\.)?(\w+)([^;]*);/gi)) views.set(m[1]!, m[2]!);
  for (const m of sql.matchAll(/drop\s+trigger\s+(?:if\s+exists\s+)?"?(\w+)"?\s+on\s+(?:public\.)?"?(\w+)/gi)) triggers.delete(`${m[2]}.${m[1]}`);
  for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\s+"?(\w+)"?[^;]*?\bon\s+(?:public\.)?"?(\w+)"?[^;]*?execute\s+(?:function|procedure)\s+(?:public\.)?"?(\w+)/gi)) {
    triggers.set(`${m[2]}.${m[1]}`, { table: m[2]!, fn: m[3]! });
  }
}
assert.ok(functions.size > 80 && views.size > 20 && triggers.size > 5, `read ${functions.size} functions, ${views.size} views, ${triggers.size} triggers`);

function viewTables(view: string): string[] {
  const names = [...(views.get(view) ?? "").matchAll(/\b(?:from|join)\s+(?:public\.)?(\w+)/gi)].map((m) => m[1]!);
  return [...new Set(names.filter((n) => n !== "lateral").flatMap((n) => (views.has(n) ? viewTables(n) : [n])))].sort();
}

function writes(fn: string, seen: string[] = []): string[] {
  const body = functions.get(fn);
  if (!body || seen.includes(fn)) return [];
  const direct = [...body.matchAll(/\b(?:insert\s+into|update|delete\s+from)\s+(?:only\s+)?(?:public\.)?"?(\w+)"?/gi)].map((m) => m[1]!.toLowerCase());
  const called = [...functions.keys()].filter((other) => other !== fn && new RegExp(`\\b${other}\\s*\\(`).test(body));
  return [...new Set([...direct, ...called.flatMap((other) => writes(other, [...seen, fn]))])].filter((t) => PUBLIC_TABLES.has(t)).sort();
}

for (const [view, tables] of Object.entries(VIEW_SOURCES)) {
  assert.deepEqual([...tables], viewTables(view), `VIEW_SOURCES.${view} is not the tables its view reads`);
}
for (const name of views.keys()) assert.ok(!PUBLIC_TABLES.has(name), `${name} is a view: nothing writes it, so list its tables in VIEW_SOURCES`);
for (const table of [...Object.values(VIEW_SOURCES), ...Object.values(RPC_READS)].flat()) {
  assert.ok(PUBLIC_TABLES.has(table), `${table} feeds a public page but is not in PUBLIC_TABLES`);
}

const triggerFns = new Set([...triggers.values()].map((t) => t.fn));
const writers = Object.fromEntries(
  [...functions.keys()].filter((fn) => !triggerFns.has(fn)).sort().flatMap((fn) => (writes(fn).length ? [[fn, writes(fn)]] : [])),
);
assert.deepEqual({ ...RPC_WRITES }, writers, "RPC_WRITES is not the functions that write a public table");
for (const fn of Object.keys(RPC_READS)) assert.deepEqual(writes(fn), [], `${fn} writes a public table, so it is not only read`);

for (const { table, fn } of triggers.values()) {
  const others = writes(fn).filter((t) => t !== table);
  assert.deepEqual(others, [], `a write to ${table} also writes ${others.join(", ")} (trigger function ${fn}), which nothing drops from the saved pages`);
}

console.log(`public-tables.check.ts: ok (${Object.keys(writers).length} writing functions, ${Object.keys(VIEW_SOURCES).length} views)`);
