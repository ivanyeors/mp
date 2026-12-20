import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { resultState } from "@/lib/account-home/tiles";
import { statusTitle } from "@/lib/results/customer-status";

const ROOT = process.cwd();
const HOME = join(ROOT, "components/account/home");
const HOME_LIB = join(ROOT, "lib/account-home");
const PAGE = join(ROOT, "app/[lang]/account/page.tsx");
const EXPLORE_CARD = join(ROOT, "components/explore/explore-card.tsx");
const MIGRATIONS = join(ROOT, "supabase/migrations");

const BANNED = [
  "sleepers?",
  "members?",
  "profiles?",
  "households?",
  "tiers?",
  "levels?",
  "status(?:es)?",
  "reward\\w*",
  "wallets?",
  "cashback",
  "expir\\w*",
  "refund\\w*",
  "money-back",
  "guarantee\\w*",
  "return(?:s|ed)?",
  "readjust\\w*",
  "streaks?",
  "missed",
  "overdue",
  "late",
  "games?",
  "scores?",
  "heal(?:s|ed|ing)?",
  "treat(?:s|ed|ing|ments?)?",
  "improve your sleep",
  "averages?",
  "targets?",
  "sleep quality",
  "quality of (?:your )?sleep",
  "(?:better|good|bad|poor|deep|restful) sleep",
  "sleep better",
  "clinical(?:ly)?",
  "doctors?",
  "money pillow",
  "he",
  "she",
  "his",
  "her",
];

const BANNED_RE = new RegExp(`\\b(?:${BANNED.join("|")})\\b`, "gi");

const NOT_COPY_ATTRIBUTES = new Set([
  "className",
  "id",
  "key",
  "href",
  "role",
  "type",
  "variant",
  "size",
  "name",
  "htmlFor",
  "method",
  "action",
  "target",
  "rel",
  "src",
  "as",
  "align",
  "side",
  "form",
  "aria-hidden",
  "aria-labelledby",
  "aria-controls",
  "aria-describedby",
  "aria-current",
  "autoComplete",
  "inputMode",
  "sizes",
]);

const CLASS_HELPERS = new Set(["cn", "clsx", "cva"]);
const QUERY_METHODS = new Set(["from", "select", "eq", "neq", "in", "gt", "gte", "lt", "lte", "not", "is", "order", "rpc"]);
const COMPARISONS = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

const isPath = (text: string) => /^[/#?][^\s]*$/.test(text);

function skipsSubtree(node: ts.Node): boolean {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isLiteralTypeNode(node)) return true;
  if (ts.isJsxAttribute(node)) {
    const name = node.name.getText();
    return NOT_COPY_ATTRIBUTES.has(name) || name.startsWith("data-");
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression.getText();
    return CLASS_HELPERS.has(callee) || callee === "require" || node.expression.kind === ts.SyntaxKind.ImportKeyword;
  }
  return false;
}

function isNotCopy(node: ts.StringLiteral | ts.NoSubstitutionTemplateLiteral): boolean {
  const parent = node.parent;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return true;
  if (ts.isElementAccessExpression(parent) && parent.argumentExpression === node) return true;
  if (ts.isBinaryExpression(parent) && COMPARISONS.has(parent.operatorToken.kind)) return true;
  if (ts.isCaseClause(parent)) return true;
  if (
    ts.isCallExpression(parent) &&
    parent.arguments.some((a) => a === node) &&
    ts.isPropertyAccessExpression(parent.expression) &&
    QUERY_METHODS.has(parent.expression.name.text)
  ) {
    return true;
  }
  if (ts.isExpressionStatement(parent)) return true;
  return isPath(node.text);
}

export function copyIn(source: string, fileName = "probe.tsx"): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const copy: string[] = [];
  const visit = (node: ts.Node) => {
    if (skipsSubtree(node)) return;
    if (ts.isJsxText(node)) {
      const text = node.text.trim();
      if (text) copy.push(text);
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!isNotCopy(node)) copy.push(node.text);
    } else if (ts.isTemplateExpression(node)) {
      copy.push(node.head.text, ...node.templateSpans.map((s) => s.literal.text));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return copy;
}

export function bannedIn(source: string, fileName?: string): string[] {
  return copyIn(source, fileName).flatMap((text) => [...text.matchAll(BANNED_RE)].map((m) => `${m[0]} (in "${text}")`));
}

assert.deepEqual(bannedIn(`export const A = () => <h2>Your status</h2>;`), [`status (in "Your status")`]);
assert.deepEqual(bannedIn(`export const A = () => <button aria-label={"Your status"} />;`).length, 1);
assert.deepEqual(bannedIn(`export const A = (n: string) => \`\${n}'s status\`;`).length, 1);
assert.deepEqual(bannedIn(`export const A = () => <p>Book a readjustment</p>;`).length, 1);
assert.deepEqual(bannedIn(`export const A = () => <p>Points never expire.</p>;`).length, 1);
assert.deepEqual(bannedIn(`export const A = () => <p>Book a re-adjustment</p>;`), []);
assert.deepEqual(bannedIn(`export const A = () => <p>Your sleep quality, against your average and an 8 h target</p>;`).length, 3);
assert.deepEqual(bannedIn(`export const A = () => <p>Log a night of good sleep</p>;`).length, 1);
assert.deepEqual(bannedIn(`export const A = () => <p>Later in 2027, the theme and the shell</p>;`), []);
assert.deepEqual(bannedIn(`const q = admin.from("readjustment_bookings").select("status, tier").eq("status", "booked");`), []);
assert.deepEqual(bannedIn(`const q = rows.map((r) => r.status === "x" ? "Your status" : "");`).length, 1);
assert.deepEqual(
  bannedIn(
    `import { status } from "./status";
     const S: Record<string, string> = { Expired: "Closed" };
     export const A = (b: { kind: string }) =>
       b.kind === "readjustment" ? <a href="/appointments?type=readjustment" className={cn("status")} data-tile="status">Book</a> : null;`,
  ),
  [],
);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|check)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const files = [...sources(HOME), ...sources(HOME_LIB), PAGE, EXPLORE_CARD];
assert.ok(files.length > 5, `the copy check found only ${files.length} files to read`);
assert.ok(files.some((f) => f.endsWith("lib/account-home/tiles.ts")), "the copy check must read lib/account-home/tiles.ts");

const hits = files.flatMap((path) => bannedIn(readFileSync(path, "utf8"), path).map((hit) => `${relative(ROOT, path)}: ${hit}`));
assert.deepEqual(hits, [], `the account home uses words its copy rules ban (PRD account-home, Copy rules):\n${hits.join("\n")}`);

function resultStatusesInSchema(): (string | null)[] {
  const newest = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(MIGRATIONS, f), "utf8"))
    .filter((sql) => /add constraint mp_config_responses_status_check/i.test(sql))
    .at(-1);
  const list = newest?.match(/add constraint mp_config_responses_status_check[\s\S]*?status in \(([^)]*)\)/i)?.[1];
  assert.ok(list, "could not find the result statuses in the mp_config_responses status check");
  return [null, ...[...list.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? "")];
}

const statuses = resultStatusesInSchema();
assert.ok(statuses.includes("expired"), "the result statuses read from the schema should include expired");
const stateHits = statuses.flatMap((status) => {
  const state = resultState(statusTitle(status));
  return [...state.matchAll(BANNED_RE)].map((m) => `result ${status ?? "draft"} shows as "${state}": ${m[0]}`);
});
assert.deepEqual(stateHits, [], `Your customisations shows a result state its copy rules ban:\n${stateHits.join("\n")}`);

console.log(`copy.check.ts: ok (${files.length} files, ${statuses.length} result states)`);
