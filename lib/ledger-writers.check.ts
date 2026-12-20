import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Ledger = { why: string; insertedOnlyBy?: readonly string[] };

const LEDGERS: Record<string, Ledger> = {
  points_ledger: { why: "a correction is a new ledger row (ADR 0030)" },
  rma_status_events: { why: "each status change is its own row (ADR 0011)" },
  customer_consent_events: { why: "consent history is evidence, never rewritten (ADR 0039)" },
  inventory_transactions: {
    why: "stock is the sum of this ledger; add a reversing row (docs/data-flows/inventory.md)",
    insertedOnlyBy: [
      "app/[lang]/settings/inventory/actions.ts",
      "lib/ecommerce/inventory-deduction.ts",
      "lib/ecommerce/restock-order.ts",
    ],
  },
  order_payments: {
    why: "every payment and refund row goes through recordLedgerEntry (docs/data-flows/analytics.md)",
    insertedOnlyBy: ["lib/ecommerce/money-ledger.ts"],
  },
};

const STOCK_DEDUCTORS = [
  "app/api/stripe/webhook/route.ts",
  "lib/ecommerce/order-stock.ts",
  "lib/staff-orders/mark-paid.ts",
];
const STOCK_DEDUCTION = "lib/ecommerce/inventory-deduction.ts";

const ROOTS = ["app", "lib", "components", "scripts"];
const SOURCE = /\.(ts|tsx|mts|mjs)$/;
const TEST = /(^|\/)__tests__\/|\.test\.tsx?$|\.check\.ts$/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(path);
    return SOURCE.test(entry.name) && !TEST.test(path) ? [path] : [];
  });
}

export function writes(source: string, table: string): string[] {
  const chain = new RegExp(`from\\(\\s*["'\`]${table}["'\`]\\s*\\)((?:(?!\\.from\\()[^;])*?)\\.(insert|update|delete|upsert)\\(`, "g");
  return [...source.matchAll(chain)].map((match) => match[2]!);
}

assert.deepEqual(writes('admin.from("points_ledger").update({ points: 0 }).eq("id", id);', "points_ledger"), ["update"]);
assert.deepEqual(writes('await db\n  .from("points_ledger")\n  .delete()\n  .eq("id", id);', "points_ledger"), ["delete"]);
assert.deepEqual(writes("db.from('points_ledger').upsert(row);", "points_ledger"), ["upsert"]);
assert.deepEqual(writes('db.from("points_ledger").insert(row); db.from("orders").update(o);', "points_ledger"), ["insert"]);
assert.deepEqual(writes('db.from("points_ledger").select("id").eq("kind", "earn");', "points_ledger"), []);
assert.deepEqual(writes('db.from("orders").update(o);', "points_ledger"), []);
assert.deepEqual(writes('const a = db.from("points_ledger").select("id")\nconst b = db.from("orders").update(o)', "points_ledger"), []);

const files = ROOTS.flatMap(sourceFiles);
const sources = new Map(files.map((file) => [file, readFileSync(file, "utf8")]));

const found: string[] = [];
for (const [file, source] of sources) {
  for (const [table, ledger] of Object.entries(LEDGERS)) {
    for (const verb of writes(source, table)) {
      if (verb !== "insert") found.push(`${file}: .${verb}() on ${table}. It is append-only: ${ledger.why}`);
      else if (ledger.insertedOnlyBy && !ledger.insertedOnlyBy.includes(file))
        found.push(`${file}: a new writer of ${table}. ${ledger.why}. Allowed: ${ledger.insertedOnlyBy.join(", ")}`);
    }
  }
}
assert.deepEqual(found, [], found.join("\n"));

for (const [table, ledger] of Object.entries(LEDGERS)) {
  for (const file of ledger.insertedOnlyBy ?? []) {
    assert.ok(
      writes(sources.get(file) ?? "", table).includes("insert"),
      `LEDGERS lists ${file} as a writer of ${table}, and it no longer is. Remove it.`,
    );
  }
}

const deductors = [...sources].filter(
  ([file, source]) => file !== STOCK_DEDUCTION && /\bdeductInventoryForOrder\(/.test(source),
);
for (const [file, source] of deductors) {
  assert.ok(
    STOCK_DEDUCTORS.includes(file),
    `${file} calls deductInventoryForOrder. Stock for an Order is taken once, by ${STOCK_DEDUCTORS.join(", ")} ` +
      "(docs/data-flows/purchases-to-inventory.md, The claim). Go through deductOrderStockOrFlag instead.",
  );
  assert.ok(
    /\.is\(\s*["']inventory_deducted_at["']\s*,\s*null\s*\)/.test(source),
    `${file} calls deductInventoryForOrder without first claiming orders.inventory_deducted_at ` +
      '(.is("inventory_deducted_at", null)), so two deliveries of one payment could take stock twice.',
  );
}
assert.deepEqual(
  STOCK_DEDUCTORS.filter((file) => !deductors.some(([caller]) => caller === file)),
  [],
  "STOCK_DEDUCTORS lists a file that no longer deducts stock. Remove it.",
);

console.log(
  `ledger-writers.check: ${files.length} files, ${Object.keys(LEDGERS).length} ledgers append-only, ${deductors.length} stock deductors each claim first`,
);
