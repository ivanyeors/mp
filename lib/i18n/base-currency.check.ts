import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { BASE_CURRENCY } from "./currencies";

const ROOT = path.resolve(import.meta.dirname, "../..");

assert.equal(BASE_CURRENCY, "SGD");

const FOREIGN_CURRENCY = /\b(USD|MYR|CNY)\b|US\$/;
const AI_MODEL_PRICES_BILLED_IN_USD = "components/settings/ai-writing-section.tsx";
const uiFiles = execFileSync("git", ["ls-files", "app/**/*.tsx", "components/**/*.tsx"], {
  cwd: ROOT,
  encoding: "utf8",
})
  .split("\n")
  .filter((f) => f && !/(__tests__|\.test\.|\.check\.)/.test(f) && f !== AI_MODEL_PRICES_BILLED_IN_USD);
assert.ok(uiFiles.length > 100, `expected the UI files, found ${uiFiles.length}`);

const hits: string[] = [];
for (const file of uiFiles) {
  readFileSync(path.join(ROOT, file), "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (FOREIGN_CURRENCY.test(line)) hits.push(`${file}:${i + 1}: ${line.trim()}`);
    });
}
assert.deepEqual(
  hits,
  [],
  `UI names a foreign currency. Prices are ${BASE_CURRENCY}: format with formatCurrency or BASE_CURRENCY from lib/i18n/currencies, and leave the code off labels.`,
);

const migrationsDir = path.join(ROOT, "supabase/migrations");
const migrations = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(migrationsDir, f), "utf8").replace(/--.*$/gm, ""));

for (const table of ["item_prices", "product_prices"]) {
  const setDefault = new RegExp(
    `alter\\s+table\\s+(?:public\\.)?${table}\\s+alter\\s+column\\s+currency\\s+set\\s+default\\s+'([A-Z]{3})'`,
    "gi",
  );
  const defaults = migrations.flatMap((sql) => [...sql.matchAll(setDefault)].map((m) => m[1]));
  assert.equal(
    defaults.at(-1),
    BASE_CURRENCY,
    `${table}.currency must default to ${BASE_CURRENCY}; the migrations leave it at ${defaults.at(-1) ?? "its create-table default"}`,
  );
}

console.log(`base-currency: ${uiFiles.length} UI files name no foreign currency; costings default to ${BASE_CURRENCY}`);
