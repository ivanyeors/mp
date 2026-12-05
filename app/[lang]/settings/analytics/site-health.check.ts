import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const actions = readFileSync(join(dir, "site-health-actions.ts"), "utf8");
const card = readFileSync(join(dir, "SearchHealthCard.tsx"), "utf8");

assert.match(actions, /^"use server";/);
const exported = [...actions.matchAll(/export async function (\w+)\(([^)]*)\)[^{]*\{\s*([^\n]*)/g)];
assert.deepEqual(
  exported.map((m) => m[1]),
  ["getSiteHealth", "getPageSpeed", "getBingVisibility", "getStrikingDistance"],
);
for (const [, name, , firstLine] of exported) {
  assert.equal(firstLine, 'await assertAdmin("analytics");', `${name} must check the analytics permission first`);
}
assert.match(actions, /parseSearchHealthRange\(input\?\.range\)/);
assert.match(actions, /selectAll</);

assert.match(
  card,
  /<SiteHealthPanel \/>[\s\S]*<PageSpeedPanel \/>[\s\S]*<BingPanel range=\{range\} \/>\s*<\/SearchHealthSection>\s*<SearchHealthSection\s+title="Searches close to page one"[\s\S]*?<StrikingDistancePanel \/>/,
);
assert.match(actions, /loadStrikingDistance\(\{ newestDate, rollup \}/);

const root = join(dir, "../../../..");
const SERVER_ONLY = /^(node:|server-only$|@\/lib\/supabase\/server$|@\/lib\/google\/|@\/lib\/bing\/|@\/lib\/seo-metrics\/ingest-)/;

function resolveModule(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(root, spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
  if (!base) return null;
  return [".ts", ".tsx", "/index.ts", "/index.tsx", ""].map((ext) => base + ext).find((f) => existsSync(f) && f.match(/\.tsx?$/)) ?? null;
}

function valueImports(source: string): string[] {
  return [...source.matchAll(/^(?:import|export)\s+(type\s+)?(?:([\s\S]*?)\s+from\s+)?"([^"]+)";/gm)]
    .filter(([, typeOnly, names]) => !typeOnly && !(names && /^\{[^}]*\}$/.test(names.trim()) && names.replace(/[{}\s]/g, "").split(",").filter(Boolean).every((n) => n.startsWith("type"))))
    .map((m) => m[3]!);
}

function serverOnlyChains(entry: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const walk = (file: string, chain: string[]) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    if (chain.length > 0 && /^"use server";/.test(source)) return;
    for (const spec of valueImports(source)) {
      if (SERVER_ONLY.test(spec)) found.push([...chain, relative(root, file), spec].join(" → "));
      const next = resolveModule(file, spec);
      if (next) walk(next, [...chain, relative(root, file)]);
    }
  };
  walk(entry, []);
  return found;
}

assert.ok(
  serverOnlyChains(join(root, "lib/seo-metrics/bing-visibility.ts")).some((c) => c.includes("ingest-bing.ts → @/lib/bing/")),
  "the import walk must follow more than one level",
);
assert.deepEqual(
  serverOnlyChains(join(dir, "SearchHealthCard.tsx")),
  [],
  "the card's panels run in the browser; import types only from these server-only chains",
);

console.log("site-health.check.ts: ok");
