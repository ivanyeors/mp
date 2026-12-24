import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

function grepFiles(pattern: string): string[] {
  try {
    const out = execFileSync(
      "grep",
      ["-rlE", pattern, "app", "lib", "components", "scripts"],
      { cwd: ROOT, encoding: "utf8" },
    );
    return out
      .split("\n")
      .filter((f) => f && !f.endsWith(".check.ts"))
      .sort();
  } catch {
    return [];
  }
}

const PRICE_TABLE_READERS: Record<string, string> = {
  "app/[lang]/settings/costings/page.tsx": "the Costings editor — the source of truth's own UI",
  "app/[lang]/settings/costings/save/route.ts": "writes Costings, then reprojects variants",
  "lib/landing-page-data.ts": '"from $X" marketing label; shows the cheapest family row',
  "lib/results/composed-sellable.ts": "THE loader — every money path goes through it",
  "lib/cache/public-tables.ts": "names the tables whose writes drop the saved public pages; reads nothing",
  "lib/shop/price-sync.ts": "projects Costings into product_variants for the storefront",
  "lib/results/__tests__/composed-sellable.test.ts": "tests the loader",
  "app/[lang]/settings/costings/save/__tests__/stripe-warnings.test.ts":
    "fails the read to prove a failed Costings read writes no Variant price",
  "app/[lang]/settings/costings/save/__tests__/price-conflicts.test.ts":
    "fixture rows for the save route's check that a row's base is still what is stored",
};

const readers = grepFiles(`["']product_prices["']`);
const unexpected = readers.filter((f) => !(f in PRICE_TABLE_READERS));
assert.deepEqual(
  unexpected,
  [],
  `New reader(s) of product_prices: ${unexpected.join(", ")}.\n` +
    "Price a build with loadComposedSellable() + priceComposedBuild() instead of " +
    "querying the table. If this file genuinely only reports on prices rather than " +
    "charging them, add it to PRICE_TABLE_READERS with a reason.",
);

const vanished = Object.keys(PRICE_TABLE_READERS).filter((f) => !readers.includes(f));
assert.deepEqual(
  vanished,
  [],
  `PRICE_TABLE_READERS lists files that no longer read product_prices: ${vanished.join(", ")}. Remove them.`,
);

const SERVICE_TABLE_READERS: Record<string, string> = {
  "lib/cache/public-tables.ts": "names the tables whose writes drop the saved public pages; reads nothing",
  "lib/pricing/service-prices.ts": "THE loader — every service fee is read through it",
  "app/[lang]/settings/costings/save/route.ts": "writes Costings → Service fees",
  "app/[lang]/settings/costings/save/__tests__/service-fees.test.ts": "tests the writer",
  "app/api/results/hold/__tests__/measured-by.test.ts": "fixture rows for the hold route's fee",
  "app/api/appointments/book/__tests__/home-visit-pay.test.ts":
    "fixture row for the Home visit fee, and fails the read to prove a paid visit is never booked for free",
  "app/[lang]/settings/audit-log/__tests__/audit-log-cost.test.tsx": "fixture audit row for the Service fees save",
};
const serviceReaders = grepFiles(`["']service_prices["']`);
const unexpectedServiceReaders = serviceReaders.filter((f) => !(f in SERVICE_TABLE_READERS));
assert.deepEqual(
  unexpectedServiceReaders,
  [],
  `New reader(s) of service_prices: ${unexpectedServiceReaders.join(", ")}.\n` +
    "Read service fees through lib/pricing/service-prices.ts: loadServiceFees() for anything a customer sees (it never selects cost_price), loadServicePrices() only for staff and server-side pricing.",
);
const vanishedServiceReaders = Object.keys(SERVICE_TABLE_READERS).filter(
  (f) => !serviceReaders.includes(f),
);
assert.deepEqual(
  vanishedServiceReaders,
  [],
  `SERVICE_TABLE_READERS lists files that no longer touch service_prices: ${vanishedServiceReaders.join(", ")}.`,
);

const PRICING_MODULE = "lib/pricing/composed-price.ts";

assert.deepEqual(
  grepFiles("composedSellableMsrp"),
  [],
  "`composedSellableMsrp` is gone: a Costings row is a whole configuration's price, " +
    "not a base to add the chosen cover and case onto. Use priceComposedBuild().",
);

const goodsRuleFiles = grepFiles("baselineCaseMsrpByFamily");
assert.ok(
  goodsRuleFiles.every(
    (f) => f === PRICING_MODULE || f.startsWith("lib/pricing/__tests__/"),
  ),
  `The family-baseline rule must stay inside ${PRICING_MODULE}; found in ${goodsRuleFiles.join(", ")}`,
);

const MUST_PRICE_THROUGH = [
  "app/api/results/hold/submit.ts",
  "app/api/results/[id]/assign/route.ts",
  "app/api/results/[id]/route.ts",
  "lib/results/assigned-build.ts",
  "app/[lang]/mp-config/mp-config-client.tsx",
  "lib/shop/customization-price.ts",
  "lib/staff-orders/builds.ts",
];
const callers = grepFiles("priceComposedBuild");
for (const f of MUST_PRICE_THROUGH) {
  assert.ok(
    callers.includes(f),
    `${f} must price through priceComposedBuild() — it shows or charges a build total.`,
  );
}

const MUST_PRICE_SERVICES_THROUGH = [
  "app/api/results/hold/submit.ts",
  "app/api/results/[id]/assign/route.ts",
  "app/api/results/[id]/route.ts",
  "lib/results/assigned-build.ts",
  "app/[lang]/mp-config/mp-config-client.tsx",
  "app/[lang]/mbolster-config/mbolster-config-client.tsx",
];
const serviceCallers = grepFiles("(loadResultServiceLines|resultServiceLines)\\(");
for (const f of MUST_PRICE_SERVICES_THROUGH) {
  assert.ok(
    serviceCallers.includes(f),
    `${f} must take its Service fees from resultServiceLines() — it shows or charges a Result total.`,
  );
}

const SHOP_SURFACES = [
  "lib/shop/customization-quote.ts",
  "components/shop/customization-steps.tsx",
];
const shopCallers = grepFiles("priceCustomizedBuild");
for (const f of SHOP_SURFACES) {
  assert.ok(
    shopCallers.includes(f),
    `${f} must price through priceCustomizedBuild() — it shows or charges a build total.`,
  );
}

const SHOP_MONEY_PATHS = ["app/api/shop/customize/route.ts", "app/api/shop/checkout/route.ts"];
const quoteCallers = grepFiles("quoteCustomization");
for (const f of SHOP_MONEY_PATHS) {
  assert.ok(
    quoteCallers.includes(f),
    `${f} must price through quoteCustomization() — it stores or charges a build total.`,
  );
}

assert.deepEqual(
  grepFiles("calculateAddonPrice"),
  [],
  "`calculateAddonPrice` is gone: swapping a case is not adding one. Price through " +
    "priceCustomizedBuild(), which charges only the difference.",
);

console.log(
  `pricing-surface.check: ok — ${readers.length} price-table readers, ` +
    `${MUST_PRICE_THROUGH.length + SHOP_SURFACES.length + SHOP_MONEY_PATHS.length} surfaces on the shared rule`,
);

const PRICE_TABLE_WRITERS: Record<string, Record<string, string>> = {
  product_prices: {
    "app/[lang]/settings/costings/save/route.ts": "Costings saves the sell price of a configuration",
  },
  service_prices: {
    "app/[lang]/settings/costings/save/route.ts": "Costings saves service fees",
  },
  item_prices: {
    "app/[lang]/settings/costings/save/route.ts": "Costings saves an Item's MSRP and cost",
    "app/[lang]/settings/inventory/actions.ts": "the Inventory page saves an Item's cost and clears a deleted Item's prices",
  },
};

function writersOf(table: string): string[] {
  const write = new RegExp(
    `from\\(\\s*["'\`]${table}["'\`]\\s*\\)((?:(?!\\.from\\()[^;])*?)\\.(insert|update|upsert|delete)\\(`,
  );
  return grepFiles(`["'\`]${table}["'\`]`).filter(
    (f) => !/(^|\/)__tests__\/|\.test\.tsx?$/.test(f) && write.test(readFileSync(join(ROOT, f), "utf8")),
  );
}

for (const [table, allowed] of Object.entries(PRICE_TABLE_WRITERS)) {
  const writers = writersOf(table);
  const unexpectedWriters = writers.filter((f) => !(f in allowed));
  assert.deepEqual(
    unexpectedWriters,
    [],
    `New writer(s) of ${table}: ${unexpectedWriters.join(", ")}.\n` +
      "Costings is the single source of sell price (ADR 0001): a price is typed on the Costings page " +
      "and projected from there, never written by another surface. If the owner decided this file may " +
      "write it, add it to PRICE_TABLE_WRITERS with the reason.",
  );
  const vanishedWriters = Object.keys(allowed).filter((f) => !writers.includes(f));
  assert.deepEqual(
    vanishedWriters,
    [],
    `PRICE_TABLE_WRITERS lists files that no longer write ${table}: ${vanishedWriters.join(", ")}. Remove them.`,
  );
}
