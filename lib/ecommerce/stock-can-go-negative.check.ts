import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(process.cwd(), "supabase/migrations");
const sql = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => ({ file: f, text: readFileSync(join(MIGRATIONS, f), "utf8").toLowerCase() }));

const balanceViews = sql.filter((m) => /create (or replace )?view (public\.)?inventory_balances\b/.test(m.text));
assert.ok(balanceViews.length > 0, "inventory_balances view not found in the migrations");
const latest = balanceViews[balanceViews.length - 1];
const body = latest.text.slice(latest.text.search(/create (or replace )?view (public\.)?inventory_balances\b/)).split(";")[0];
assert.match(body, /coalesce\(\s*sum\(\s*quantity_signed\s*\)\s*,\s*0\s*\)\s+as\s+on_hand/, `${latest.file}: on_hand is no longer the plain sum of quantity_signed`);
assert.doesNotMatch(body, /greatest\(/, `${latest.file}: on_hand is clamped at zero`);

for (const m of sql) {
  assert.doesNotMatch(m.text, /on_hand\s*>=?\s*0/, `${m.file}: a rule on on_hand >= 0 would stop in-store stock going negative`);
  assert.doesNotMatch(
    m.text,
    /create (constraint )?trigger[^;]*on (public\.)?inventory_transactions/,
    `${m.file}: a trigger on inventory_transactions could refuse a sale that takes stock below zero`,
  );
}

console.log("stock-can-go-negative: ok");
