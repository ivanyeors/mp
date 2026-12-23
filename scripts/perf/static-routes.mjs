/**
 * Holds a build to the list of pages meant to be prerendered. Run after
 * `next build`:
 *
 *   node scripts/perf/static-routes.mjs
 *
 * Fails when a listed page went back to rendering per visit (something under it
 * reads cookies, headers or search params, or the build could not reach the
 * database), when a page that is not listed is now saved for everyone, and when
 * a saved page read a table that lib/cache/public-tables.ts does not name, so a
 * change to it would not show.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const PRERENDERED = [
  "/[lang]",
  "/[lang]/[...rest]",
  "/[lang]/ambassadors",
  "/[lang]/articles",
  "/[lang]/blog",
  "/[lang]/blog/[slug]",
  "/[lang]/bolster",
  "/[lang]/faq",
  "/[lang]/guides/[topic]",
  "/[lang]/guides/pillow-size",
  "/[lang]/mp-care",
  "/[lang]/mpillow-basic",
  "/[lang]/mpillow-premium",
  "/[lang]/our-partners",
  "/[lang]/points",
  "/[lang]/privacy-policy",
  "/[lang]/shipping-refund-policies",
  "/[lang]/shop",
  "/[lang]/shop/[slug]",
  "/[lang]/shop/cart",
  "/[lang]/sunburst-demo",
  "/[lang]/support",
  "/[lang]/terms-of-service",
];

const root = path.resolve(import.meta.dirname, "../..");
const manifest = JSON.parse(readFileSync(path.join(root, ".next/prerender-manifest.json"), "utf8"));
const saved = [
  ...new Set([...Object.values(manifest.routes).map((r) => r.srcRoute), ...Object.keys(manifest.dynamicRoutes)].filter((r) => r?.startsWith("/[lang]"))),
].sort();

const problems = [
  ...PRERENDERED.filter((r) => !saved.includes(r)).map((r) => `${r} is rendered on every visit again`),
  ...saved.filter((r) => !PRERENDERED.includes(r)).map((r) => `${r} is now saved for every visitor: add it to this list if nothing on it depends on who asks, or give it \`dynamic = "force-dynamic"\``),
];

const source = readFileSync(path.join(root, "lib/cache/public-tables.ts"), "utf8");
const listed = new Set([...source.slice(source.indexOf("PUBLIC_TABLES"), source.indexOf("]);")).matchAll(/"(\w+)"/g)].map((m) => m[1]));
const readBy = new Map();
const app = path.join(root, ".next/server/app");
for (const file of readdirSync(app, { recursive: true, encoding: "utf8" })) {
  if (!file.endsWith(".meta")) continue;
  const tags = JSON.parse(readFileSync(path.join(app, file), "utf8")).headers?.["x-next-cache-tags"] ?? "";
  for (const tag of tags.split(",")) if (tag.startsWith("db:")) readBy.set(tag.slice(3), file.replace(/\.meta$/, ""));
}
for (const [table, page] of readBy) if (!listed.has(table)) problems.push(`${page} reads ${table}, which lib/cache/public-tables.ts does not name`);
if (readBy.size === 0) problems.push("no saved page carries a table tag, so no change would show before its 60 seconds");

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`static-routes: ${saved.length} prerendered routes, reading ${[...readBy.keys()].sort().join(", ")}`);
