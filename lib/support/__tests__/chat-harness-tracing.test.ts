import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

const picomatch = createRequire(import.meta.url)("next/dist/compiled/picomatch") as (
  glob: string,
  options: { dot: boolean; contains: boolean },
) => (path: string) => boolean;

const ROOT = process.cwd();
const LOADER = join(ROOT, "lib/support/chat-experts.ts");
const IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)([^;]*?)\s+from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|(?:^|\n)\s*import\s+["']([^"']+)["']/g;

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((f) => existsSync(f) && statSync(f).isFile()) ?? null;
}

const typesOnly = (clause: string) =>
  /^\{[^}]*\}$/.test(clause.trim()) && clause.replace(/[{}\s]/g, "").split(",").filter(Boolean).every((name) => name.startsWith("type"));

const importsCache = new Map<string, string[]>();
function valueImports(file: string): string[] {
  const cached = importsCache.get(file);
  if (cached) return cached;
  const out: string[] = [];
  for (const m of readFileSync(file, "utf8").matchAll(IMPORT)) {
    if (m[1] !== undefined && typesOnly(m[1])) continue;
    const resolved = resolveImport(file, m[2] ?? m[3] ?? m[4]);
    if (resolved) out.push(resolved);
  }
  importsCache.set(file, out);
  return out;
}

function reachesLoader(file: string, seen = new Set<string>()): boolean {
  if (file === LOADER) return true;
  if (seen.has(file)) return false;
  seen.add(file);
  return valueImports(file).some((dep) => reachesLoader(dep, seen));
}

function entryFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "__tests__" || name === "node_modules") return [];
    return statSync(path).isDirectory() ? entryFiles(path) : /^(page|route|layout)\.tsx?$/.test(name) ? [path] : [];
  });
}

const readers = () =>
  entryFiles(join(ROOT, "app"))
    .filter((f) => reachesLoader(f))
    .map((f) => relative(ROOT, f).split(sep).join("/").replace(/^app/, "").replace(/\/(page|route|layout)\.tsx?$/, "") || "/");

const tracedFor = (route: string) =>
  Object.entries(nextConfig.outputFileTracingIncludes ?? {})
    .filter(([glob]) => picomatch(glob, { dot: true, contains: true })(route))
    .flatMap(([, includes]) => includes);

describe("company/chat reaches every page and route that can read the chat harness", () => {
  it("follows imports to readChatHarness: the chat routes and the Analytics page that costs the Router", () => {
    expect(readers()).toEqual(
      expect.arrayContaining(["/api/support/chat", "/api/support/chat/[id]/messages", "/[lang]/settings/analytics", "/[lang]/settings/company/agents", "/[lang]/settings/company/agents/chat/[id]"]),
    );
  });

  it("skips a type-only import", () => {
    expect(typesOnly("{ type SupportChatRow }")).toBe(true);
    expect(typesOnly("{ type SupportChatRow, startChat }")).toBe(false);
  });

  it("traces company/chat/**/*.md into each, as the loader reads them at run time", () => {
    const untraced = readers().filter((route) => !tracedFor(route).includes("./company/chat/**/*.md"));
    expect(untraced).toEqual([]);
  });
});
