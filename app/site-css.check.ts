import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const APP = path.join(ROOT, "app");
const ADMIN = path.join(APP, "[lang]", "settings") + path.sep;
const rel = (file: string) => path.relative(ROOT, file);

function sourceRules(sheet: string) {
  const css = readFileSync(sheet, "utf8");
  return [...css.matchAll(/^@source (not )?"([^"]+)";$/gm)].map(([, not, glob]) => {
    const abs = path.join(path.dirname(sheet), glob);
    const pattern = abs
      .replace(/[.+^$()|[\]\\]/g, "\\$&")
      .replace(/\{([^}]*)\}/g, (_, list: string) => `(?:${list.replaceAll(",", "|")})`)
      .replaceAll("**/", "\u0000")
      .replaceAll("*", "[^/]*")
      .replaceAll("\u0000", "(?:.*/)?")
      .replace(/\/$/, "");
    return { scan: !not, matches: new RegExp(`^${pattern}(?:/|$)`) };
  });
}

function scans(rules: ReturnType<typeof sourceRules>, file: string) {
  let scanned = false;
  for (const rule of rules) if (rule.matches.test(file)) scanned = rule.scan;
  return scanned;
}

const SUFFIXES = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", "/index.tsx", "/index.ts"];
function resolveImport(spec: string, from: string) {
  const base = spec.startsWith("@/")
    ? path.join(ROOT, spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(from), spec)
      : null;
  if (!base) return null;
  return SUFFIXES.map((s) => base + s).find((f) => existsSync(f) && statSync(f).isFile()) ?? null;
}

const imported = new Map<string, string[]>();
function importsOf(file: string) {
  const known = imported.get(file);
  if (known) return known;
  const found: string[] = [];
  if (/\.(tsx?|jsx?|mjs)$/.test(file)) {
    const kind = /x$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false, kind);
    const visit = (node: ts.Node) => {
      let spec: ts.Node | undefined;
      if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) spec = node.moduleSpecifier;
      else if (ts.isExportDeclaration(node) && !node.isTypeOnly) spec = node.moduleSpecifier;
      else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) spec = node.arguments[0];
      if (spec && ts.isStringLiteralLike(spec)) {
        const target = resolveImport(spec.text, file);
        if (target) found.push(target);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  imported.set(file, found);
  return found;
}

function reach(entries: string[]) {
  const via = new Map<string, string | null>(entries.map((e) => [e, null]));
  for (const file of via.keys()) for (const next of importsOf(file)) if (!via.has(next)) via.set(next, file);
  return via;
}

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
const entries = listFiles(APP).filter((f) =>
  /\/(page|layout|template|default|loading|error|not-found|global-error)\.tsx$/.test(f),
);
const publicEntries = entries.filter((f) => !f.startsWith(ADMIN));
assert.ok(publicEntries.length > 40, "found the public pages");

const site = sourceRules(path.join(APP, "site.css"));
const admin = sourceRules(path.join(ADMIN, "admin.css"));
assert.equal(scans(site, path.join(ADMIN, "layout.tsx")), false, "site.css leaves the Admin Panel out, or a pass below means nothing");
assert.equal(scans(site, path.join(ROOT, "components/block-editor/rich-text.tsx")), false);

const problems: string[] = [];
const publicFiles = reach(publicEntries);
for (const file of publicFiles.keys()) {
  if (!/\.(tsx?|jsx?|mjs)$/.test(file) || scans(site, file)) continue;
  const route = [rel(file)];
  for (let up = publicFiles.get(file); up; up = publicFiles.get(up)) route.push(rel(up));
  problems.push(
    `${rel(file)} is on a public page (${route.reverse().join(" > ")}) but app/site.css leaves it out: ` +
      `add an \`@source\` line for it after the \`@source not\` that covers it`,
  );
}
for (const file of reach(entries).keys()) {
  if (/\.(tsx?|jsx?|mjs)$/.test(file) && !scans(admin, file)) {
    problems.push(`${rel(file)}: app/[lang]/settings/admin.css must scan every file a page renders, because it loads last and settles the order of every utility`);
  }
}
assert.deepEqual(problems, []);
assert.doesNotMatch(
  readFileSync(path.join(APP, "globals.css"), "utf8"),
  /@layer utilities|@utility/,
  "utilities-layer rules belong in tailwind.css: here they reach the public sheet only, and lose their place in the order once the Admin Panel's sheet loads",
);

console.log(`site-css.check.ts: ok (${publicFiles.size} files behind ${publicEntries.length} public entries)`);
