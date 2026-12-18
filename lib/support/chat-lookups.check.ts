import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const FILE = path.join(import.meta.dirname, "chat-lookups.ts");
const FORBIDDEN = ["internal_notes", "shipping_address", "billing_address", "phone", "payment_reference", "cost"];

export function selectProblems(source: string): string[] {
  const problems: string[] = [];
  const calls = [...source.matchAll(/\.select\(/g)];
  const literals = [...source.matchAll(/\.select\(\s*"([^"]*)"\s*[,)]/g)];
  if (calls.length === 0) problems.push("no select found: the check no longer sees the readers");
  if (literals.length !== calls.length) problems.push(`${calls.length - literals.length} select call(s) without one plain string literal of columns`);
  for (const [, cols] of literals) {
    if (cols.includes("*")) problems.push(`select "${cols}" uses *`);
    if (!cols.trim()) problems.push("an empty select reads every column");
    for (const word of FORBIDDEN) {
      if (new RegExp(`\\b\\w*${word}\\w*\\b`).test(cols)) problems.push(`select "${cols}" names ${word}`);
    }
  }
  return problems;
}

assert.deepEqual(selectProblems(readFileSync(FILE, "utf8")), [], "chat lookups list their columns and never read private ones");

assert.ok(selectProblems('.select("*")').some((p) => p.includes("uses *")), "the check catches *");
assert.ok(selectProblems('.select("id, orders(*)")').some((p) => p.includes("uses *")), "the check catches an embedded *");
assert.ok(selectProblems('.select("id, internal_notes")').length > 0, "the check catches internal_notes");
assert.ok(selectProblems('.select("id, unit_cost")').length > 0, "the check catches a cost column");
assert.ok(selectProblems(".select(COLUMNS)").length > 0, "the check refuses a select it cannot read");
assert.ok(selectProblems('.select()').length > 0, "the check refuses a select with no columns");

console.log("chat-lookups.check.ts: ok");
