/**
 * Holds a build to lib/routing/saved-routes.json, the pages meant to be saved for every visitor.
 * `pnpm build` runs it after `next build`, so it guards the Vercel build too:
 *
 *   node scripts/perf/static-routes.mjs [build folder, .next by default]
 *
 * FAILS the build when a route that is not listed is saved: what it shows might
 * be one person's (their account, results, payment link, or a page the address's
 * query string changes). Also when a saved page read a table that
 * lib/cache/public-tables.ts does not name, so a change to it would not show.
 *
 * static-routes.test.ts holds the pages on disk to the same list without a build,
 * so a page that is on neither side is found by `pnpm test`, before a deployment.
 *
 * WARNS, and lets the build pass, when a listed page is rendered per visit: it
 * is right, only slower.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Saved, but not pages of the site. */
const FILES = ["/_global-error", "/_not-found", "/apple-splash/[file]", "/favicon.ico", "/manifest.webmanifest", "/robots.txt", "/sitemap.xml"];

const root = path.resolve(import.meta.dirname, "../..");
const PRERENDERED = JSON.parse(readFileSync(path.join(root, "lib/routing/saved-routes.json"), "utf8"));
const build = path.resolve(process.argv[2] ?? path.join(root, ".next"));
const manifest = JSON.parse(readFileSync(path.join(build, "prerender-manifest.json"), "utf8"));
const saved = [...new Set([...Object.entries(manifest.routes).map(([address, r]) => r.srcRoute ?? address), ...Object.keys(manifest.dynamicRoutes)])].sort();
const appRoutes = path.join(build, "app-path-routes-manifest.json");
const sources = existsSync(appRoutes) ? Object.entries(JSON.parse(readFileSync(appRoutes, "utf8"))) : [];
/** An icon or share picture made by a metadata file, which is handed no request to read a person from. A page of that name is no picture. */
const isPicture = (route) => /\/(icon|apple-icon|opengraph-image|twitter-image)\d?(-\w+)?(\.\w+)?(\/\[__metadata_id__\])?$/.test(route) && sources.some(([file, r]) => r === route && file.endsWith("/route"));
const pages = saved.filter((r) => !FILES.includes(r) && !isPicture(r));

const slower = PRERENDERED.filter((r) => !saved.includes(r)).map((r) => `${r} is rendered on every visit`);
const problems = pages
  .filter((r) => !PRERENDERED.includes(r))
  .map((r) => `${r} is saved, so every visitor would be shown the same copy: give it \`dynamic = "force-dynamic"\`, or add it to lib/routing/saved-routes.json if nothing on it depends on who asks`);

const source = readFileSync(path.join(root, "lib/cache/public-tables.ts"), "utf8");
const listed = new Set([...source.slice(source.indexOf("PUBLIC_TABLES"), source.indexOf("]);")).matchAll(/"(\w+)"/g)].map((m) => m[1]));
const readBy = new Map();
const app = path.join(build, "server/app");
for (const file of readdirSync(app, { recursive: true, encoding: "utf8" })) {
  if (!file.endsWith(".meta")) continue;
  const tags = JSON.parse(readFileSync(path.join(app, file), "utf8")).headers?.["x-next-cache-tags"] ?? "";
  for (const tag of tags.split(",")) if (tag.startsWith("db:")) readBy.set(tag.slice(3), file.replace(/\.meta$/, ""));
}
for (const [table, page] of readBy) if (!listed.has(table)) problems.push(`${page} reads ${table}, which lib/cache/public-tables.ts does not name`);
if (readBy.size === 0) slower.push("no saved page carries a table tag: was the database reachable during the build?");

for (const line of slower) console.warn(`static-routes: warning: ${line}`);
if (problems.length) {
  console.error(problems.map((line) => `static-routes: FAILED: ${line}`).join("\n"));
  process.exit(1);
}
console.log(`static-routes: ${pages.length} pages saved, none of them personal, reading ${[...readBy.keys()].sort().join(", ")}`);
