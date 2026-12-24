import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "bundle-budget.mjs");
const chunk = (kb: number) => randomBytes(kb * 1024);

function buildOf(manifest: (entries: string) => string, budgets: Record<string, number>) {
  const root = mkdtempSync(path.join(tmpdir(), "bundle-budget-"));
  const route = path.join(root, ".next/server/app/[lang]/faq");
  mkdirSync(path.join(route, "page"), { recursive: true });
  mkdirSync(path.join(root, ".next/static/chunks"), { recursive: true });
  mkdirSync(path.join(root, "scripts"));
  writeFileSync(path.join(root, ".next/static/chunks/runtime.js"), chunk(10));
  writeFileSync(path.join(root, ".next/static/chunks/shell.js"), chunk(40));
  writeFileSync(path.join(root, ".next/static/chunks/page.js"), chunk(20));
  writeFileSync(
    path.join(route, "page/build-manifest.json"),
    JSON.stringify({ rootMainFiles: ["static/chunks/runtime.js"], polyfillFiles: [] }),
  );
  const entries = JSON.stringify({
    "[project]/app/layout": ["static/chunks/shell.js"],
    "[project]/app/[lang]/faq/page": ["static/chunks/shell.js", "static/chunks/page.js"],
  });
  writeFileSync(path.join(route, "page_client-reference-manifest.js"), manifest(entries));
  writeFileSync(path.join(root, "scripts/bundle-budget.json"), JSON.stringify(budgets));
  return root;
}

const run = (cwd: string, ...args: string[]) => spawnSync("node", [script, ...args], { cwd, encoding: "utf8" });

const START = 'globalThis.__RSC_MANIFEST = globalThis.__RSC_MANIFEST || {};\nglobalThis.__RSC_MANIFEST["/[lang]/faq/page"] = ';
const PLAIN = (entries: string) => `${START}{"clientModules":{},"entryJSFiles":${entries},"entryCSSFiles":{}};`;
const SHARED_VALUES = (entries: string) =>
  `const shared = ${entries};\n${START}{"clientModules":{},"entryCSSFiles":{},entryJSFiles: shared};`;

describe.each([
  ["written out as JSON", PLAIN],
  ["reached through a variable, as Next 16.5 writes it", SHARED_VALUES],
])("a route whose chunk list is %s", (_, manifest) => {
  it("counts the runtime, the layout and the page once each", () => {
    const [row] = JSON.parse(run(buildOf(manifest, { "**": 100 }), "--json").stdout);
    expect(row).toMatchObject({ route: "/[lang]/faq", chunks: 3, budgetKB: 100 });
    expect(row.gzipKB).toBeGreaterThanOrEqual(70);
    expect(row.gzipKB).toBeLessThan(71);
  });

  it("fails over budget and passes within it", () => {
    expect(run(buildOf(manifest, { "**": 60 })).status).toBe(1);
    expect(run(buildOf(manifest, { "**": 80 })).status).toBe(0);
  });

  it("re-baselines to the measured size", () => {
    const root = buildOf(manifest, { "/[lang]/**": 475 });
    expect(run(root, "--update").status).toBe(0);
    expect(JSON.parse(readFileSync(path.join(root, "scripts/bundle-budget.json"), "utf8"))).toEqual({ "/[lang]/**": 80 });
  });
});

it("says so when a build has no route it can read", () => {
  const result = run(buildOf(() => "globalThis.__RSC_MANIFEST = {};", { "**": 100 }));
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("Found no client reference manifests");
});

it("counts the next/dynamic parts that the server HTML holds, not those that load later", () => {
  const root = buildOf(PLAIN, { "**": 100 });
  const chunks = path.join(root, ".next/static/chunks");
  const parts = [["1", "dock"], ["2", "picker"], ["3", "later"]] as const;
  writeFileSync(
    path.join(chunks, "shell.js"),
    [
      "(0,k.default)((0,p.persistently)(()=>a.A(1).then(a=>a.Dock)),{loadableGenerated:{modules:[1]}})",
      "(0,k.default)(()=>a.A(2).then(a=>a.Picker),{loadableGenerated:{modules:[2]},loading:()=>{return null}})",
      "(0,k.default)(()=>a.A(3).then(a=>a.Later),{loadableGenerated:{modules:[3]},ssr:!1})",
    ].join(";"),
  );
  for (const [, name] of parts) writeFileSync(path.join(chunks, `${name}.js`), chunk(5));
  writeFileSync(
    path.join(root, ".next/server/app/[lang]/faq/page/react-loadable-manifest.json"),
    JSON.stringify(Object.fromEntries(parts.map(([id, name]) => [id, { id, files: [`static/chunks/${name}.js`] }]))),
  );
  const [row] = JSON.parse(run(root, "--json", "--files").stdout) as { files: string[] }[];
  expect(row!.files).toEqual(expect.arrayContaining(["static/chunks/dock.js", "static/chunks/picker.js"]));
  expect(row!.files).not.toContain("static/chunks/later.js");
});

it("does not count the document of app/not-found, which no page loads, but does count a page's own not-found", () => {
  const root = buildOf(PLAIN, { "**": 100 });
  const manifest = path.join(root, ".next/server/app/[lang]/faq/page_client-reference-manifest.js");
  const entries = {
    "[project]/app/layout": ["static/chunks/shell.js"],
    "[project]/app/not-found": ["static/chunks/second-shell.js"],
    "[project]/app/[lang]/not-found": ["static/chunks/page.js"],
  };
  writeFileSync(path.join(root, ".next/static/chunks/second-shell.js"), chunk(40));
  writeFileSync(manifest, PLAIN(JSON.stringify(entries)));
  const [row] = JSON.parse(run(root, "--json", "--files").stdout) as { files: string[] }[];
  expect(row!.files).not.toContain("static/chunks/second-shell.js");
  expect(row!.files).toContain("static/chunks/page.js");
});
