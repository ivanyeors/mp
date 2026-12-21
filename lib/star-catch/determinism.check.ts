import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { FIELD_IDS, FIELDS } from "./field";
import { KINDS, RULES, type Rules } from "./rules";
import { buildStars } from "./schedule";
import { FROZEN_SOURCE_SHA256, SIM_SOURCE_SHA256, SIM_VERSION } from "./version";

const DIR = join(process.cwd(), "lib/star-catch");
const CORE = ["field.ts", "prng.ts", "rules.ts", "schedule.ts", "path.ts", "round.ts"];
const VIEW = ["view.ts"];
const PLAIN = ["version.ts"];
const SERVER = ["server.ts", "plausible.ts", "audit.ts"];
const CLIENT = ["store.ts"];
const SKIPPED = ["determinism.check.ts"];
const CORE_MODULES = new Set(CORE.map((f) => `./${f.slice(0, -3)}`));

const MATH_ALLOWED = new Set(["floor", "imul", "min", "max"]);
const BANNED_IDENTIFIERS = new Set([
  "Date",
  "performance",
  "Intl",
  "crypto",
  "globalThis",
  "window",
  "document",
  "navigator",
  "process",
  "console",
  "fetch",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
  "Promise",
  "Symbol",
  "Number",
  "BigInt",
  "parseInt",
  "parseFloat",
  "JSON",
  "Object",
  "Reflect",
  "eval",
  "Function",
  "Infinity",
  "NaN",
  "require",
  "self",
  "global",
  "ArrayBuffer",
  "SharedArrayBuffer",
  "DataView",
]);
const TYPED_ARRAY = /^(Big)?(Int|Uint|Float)\d+(Clamped)?Array$/;
const BANNED_METHODS = new Set(["toFixed", "toPrecision", "toLocaleString", "localeCompare", "toString"]);
const BANNED_MEMBERS = new Set([
  "constructor",
  "prototype",
  "__proto__",
  "Math",
  "Date",
  "Function",
  "eval",
  "globalThis",
  "self",
  "global",
  "window",
  "performance",
  "crypto",
  "process",
  "Reflect",
  "Object",
  "JSON",
  "Number",
  "BigInt",
  "Intl",
  "Symbol",
  "Promise",
]);

type Kind = "core" | "view";

function unwrap(node: ts.Node): ts.Node {
  let n = node;
  while (n.parent && ts.isParenthesizedExpression(n.parent)) n = n.parent;
  return n;
}

function isWholeFloorArgument(node: ts.BinaryExpression): boolean {
  const outer = unwrap(node);
  const call = outer.parent;
  return (
    !!call &&
    ts.isCallExpression(call) &&
    call.arguments.length === 1 &&
    call.arguments[0] === outer &&
    ts.isPropertyAccessExpression(call.expression) &&
    ts.isIdentifier(call.expression.expression) &&
    call.expression.expression.text === "Math" &&
    call.expression.name.text === "floor"
  );
}

function isTypePosition(node: ts.Node): boolean {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isTypeNode(n) || ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) return true;
    if (ts.isExpression(n) || ts.isStatement(n)) return false;
  }
  return false;
}

function isPropertyName(node: ts.Identifier): boolean {
  const p = node.parent;
  if (ts.isPropertyAccessExpression(p) && p.name === node) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p)) && p.name === node) return true;
  if (ts.isBindingElement(p) && p.propertyName === node) return true;
  return false;
}

export function violations(text: string, kind: Kind, name = "snippet.ts"): string[] {
  const sf = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: string[] = [];
  const at = (node: ts.Node, what: string) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    found.push(`${name}:${line + 1}: ${what}`);
  };

  for (const st of sf.statements) {
    if (ts.isVariableStatement(st) && !(st.declarationList.flags & ts.NodeFlags.Const)) at(st, "top-level let or var");
    if (ts.isExportAssignment(st)) at(st, "export default");
    if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) {
      if (st.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) at(st, "export default");
    }
    const spec =
      (ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)
        ? st.moduleSpecifier.text
        : null;
    if (spec !== null && !CORE_MODULES.has(spec)) at(st, `import from "${spec}": only ./ core files`);
    if (ts.isImportEqualsDeclaration(st)) at(st, "import =");
  }

  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && !isTypePosition(node)) {
      const t = node.text;
      if (!isPropertyName(node) && (BANNED_IDENTIFIERS.has(t) || TYPED_ARRAY.test(t))) at(node, `identifier ${t}`);
      if (t === "Math" && !isPropertyName(node)) {
        const p = node.parent;
        if (!(ts.isPropertyAccessExpression(p) && p.expression === node && MATH_ALLOWED.has(p.name.text))) {
          at(node, `Math member ${ts.isPropertyAccessExpression(p) ? p.name.text : "(not a plain member)"}`);
        }
      }
    }
    if (ts.isPropertyAccessExpression(node) && BANNED_METHODS.has(node.name.text)) at(node, `.${node.name.text}`);
    if (ts.isPropertyAccessExpression(node) && BANNED_MEMBERS.has(node.name.text) && !isTypePosition(node)) {
      at(node, `member .${node.name.text}`);
    }
    if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      const key = node.argumentExpression.text;
      if (BANNED_MEMBERS.has(key) || BANNED_METHODS.has(key) || BANNED_IDENTIFIERS.has(key)) at(node, `member ["${key}"]`);
    }
    if (ts.isMetaProperty(node)) at(node, "import.meta or new.target");
    if (node.kind === ts.SyntaxKind.ThisKeyword) at(node, "this");
    if (ts.isPrefixUnaryExpression(node)) {
      if (node.operator === ts.SyntaxKind.PlusToken) at(node, "unary +");
      const plain = ts.isNumericLiteral(node.operand) || ts.isIdentifier(node.operand) || ts.isPropertyAccessExpression(node.operand);
      if (node.operator === ts.SyntaxKind.MinusToken && !plain) at(node, "unary - on something other than a number literal, name or member");
    }
    if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) at(node, "dynamic import");
      const callee = node.expression;
      if (ts.isPropertyAccessExpression(callee) && (callee.name.text === "sort" || callee.name.text === "toSorted")) {
        if (node.arguments.length !== 1) at(node, `.${callee.name.text}( without exactly one comparator`);
      }
    }
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.PercentToken || op === ts.SyntaxKind.PercentEqualsToken) at(node, "%");
      if (op === ts.SyntaxKind.AsteriskAsteriskToken || op === ts.SyntaxKind.AsteriskAsteriskEqualsToken) at(node, "**");
      if (kind === "core") {
        if (op === ts.SyntaxKind.SlashEqualsToken) at(node, "/=");
        if (op === ts.SyntaxKind.SlashToken && !isWholeFloorArgument(node)) at(node, "/ outside Math.floor(a / b)");
      }
    }
    if (ts.isNumericLiteral(node) && kind === "core") {
      const raw = node.getText(sf).replace(/_/g, "");
      const decimal = !/^0[xob]/i.test(raw);
      if ((decimal && /[.eE]/.test(raw)) || !Number.isSafeInteger(Number(raw))) at(node, `non-integer literal ${raw}`);
    }
    if (node.kind === ts.SyntaxKind.BigIntLiteral) at(node, "bigint literal");
    if (node.kind === ts.SyntaxKind.AsyncKeyword) at(node, "async");
    if (ts.isAwaitExpression(node)) at(node, "await");
    if (ts.isYieldExpression(node)) at(node, "yield");
    if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isMethodDeclaration(node)) && node.asteriskToken) {
      at(node, "generator");
    }
    if (ts.isForInStatement(node)) at(node, "for...in");
    if (ts.isNewExpression(node)) at(node, "new");
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) at(node, "class");
    if (ts.isTryStatement(node)) at(node, "try");
    if (ts.isDeleteExpression(node)) at(node, "delete");
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) at(node, "regex literal");
    if (ts.isTaggedTemplateExpression(node)) at(node, "tagged template");
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

const BAD_CORE: [string, string][] = [
  ["float literal", "export const a = 0.5;"],
  ["float literal 1.0", "export const a = 1.0;"],
  ["exponent literal", "export const a = 1e-3;"],
  ["Math.sin", "export const a = Math.sin(1);"],
  ["Math.random", "export const a = Math.floor(Math.random() * 3);"],
  ["aliased Math", "const m = Math; export const a = m.floor(1);"],
  ["Math by index", 'export const a = Math["floor"](1);'],
  ["bare /", "export function f(b: number) { return b / 2; }"],
  ["/ inside a floor argument", "export function f(b: number) { return Math.floor(b / 2 + 1); }"],
  ["/=", "export function f(b: number) { b /= 2; return b; }"],
  ["Date", "export const a = Date.now();"],
  ["performance", "export const a = performance.now();"],
  ["%", "export function f(b: number) { return b % 2; }"],
  ["**", "export function f(b: number) { return b ** 2; }"],
  ["comparator-less sort", "export function f(xs: number[]) { return xs.sort(); }"],
  ["sort with two arguments", "export function f(xs: number[]) { return xs.sort((a, b) => a - b, 1 as never); }"],
  ["toFixed", "export function f(b: number) { return b.toFixed(2); }"],
  ["localeCompare", 'export const a = "a".localeCompare("b");'],
  ["Infinity", "export const a = Infinity;"],
  ["NaN", "export const a = NaN;"],
  ["Number", "export const a = Number.MAX_SAFE_INTEGER;"],
  ["JSON", "export const a = JSON.stringify(1);"],
  ["Object", "export const a = Object.keys({});"],
  ["typed array", "export const a = Float64Array.of(1);"],
  ["new", "export const a = new Map();"],
  ["class", "export class A {}"],
  ["async", "export async function f() { return 1; }"],
  ["generator", "export function* f() { yield 1; }"],
  ["for...in", "export function f(o: Record<string, number>) { for (const k in o) return k; }"],
  ["try", "export function f() { try { return 1; } finally { return 2; } }"],
  ["delete", "export function f(o: { a?: number }) { delete o.a; }"],
  ["regex", "export const a = /x/;"],
  ["tagged template", "export const a = String.raw`x`;"],
  ["outside import", 'import { x } from "../other"; export const a = x;'],
  ["view import", 'import { fitField } from "./view"; export const a = fitField;'],
  ["package import", 'import fc from "fast-check"; export const a = fc;'],
  ["dynamic import", 'export const a = import("./rules");'],
  ["export default", "export default 1;"],
  ["self.Math.random", "export const a = self.Math.random();"],
  ["self.Date.now", "export const a = self.Date.now();"],
  ["global", "export const a = global.x;"],
  ["constructor chain", 'export const a = [].constructor.constructor("return Date.now()")();'],
  ["constructor by index", 'export const a = ([] as never)["constructor"];'],
  ["__proto__", "export const a = ({}).__proto__;"],
  ["Date through an allowed object", "export function f(o: { Date: { now(): number } }) { return o.Date.now(); }"],
  ["Math through another object", "export function f(o: { Math: { random(): number } }) { return o.Math.random(); }"],
  ["import.meta", "export const a = import.meta.url;"],
  ["this", "export function f(this: { Date: number }) { return this; }"],
  ["unary + on a string", 'export const a = +"0.5";'],
  ["unary - on a string", 'export const a = -"0.5";'],
  ["unary - on a call", "export function f(g: () => number) { return -g(); }"],
  ["Number(", 'export const a = Number("0.5");'],
  ["parseInt", 'export const a = parseInt("5", 10);'],
  ["parseFloat", 'export const a = parseFloat("0.5");'],
  ["top-level let", "export let a = 1;"],
  ["top-level var", "var a = 1; export const b = a;"],
];

const GOOD_CORE: string[] = [
  'import { RULES } from "./rules";\nexport const a = RULES.durationMs;',
  "export function f(a: number, b: number) { return Math.floor((a * b) / 4294967296); }",
  "export function f(a: number, b: number) { return Math.floor(a / b); }",
  "export function f(xs: number[]) { return xs.slice().sort((p, q) => p - q || 0); }",
  "export function f(a: number) { let b = a >>> 0; b ^= Math.imul(b, 0x9e3779b1); return Math.max(0, Math.min(b, 10)); }",
  "export interface S { dateMs: number; windows: number }\nexport function f(s: S) { return s.windows + s.dateMs - -s.dateMs + -1; }",
  "export type T = Omit<{ a: number; b: number }, \"a\">;",
  "export function f() { for (;;) { let i = 0; i += 1; if (i > 2) break; } return 0; }",
];

const BAD_VIEW: [string, string][] = [
  ["Math.sqrt", "export const a = Math.sqrt(2);"],
  ["Date", "export const a = Date.now();"],
  ["comparator-less sort", "export function f(xs: number[]) { return xs.sort(); }"],
  ["outside import", 'import * as THREE from "three"; export const a = THREE;'],
];
const GOOD_VIEW: string[] = [
  "export function f(a: number, b: number) { return (a / b) * 0.5 + 0.25; }",
  'import { FIELDS } from "./field";\nexport const w = FIELDS.wide.w / 2;',
];

for (const [label, code] of BAD_CORE) assert.notDeepEqual(violations(code, "core"), [], `core should reject (${label}): ${code}`);
for (const code of GOOD_CORE) assert.deepEqual(violations(code, "core"), [], `core should accept: ${code}`);
for (const [label, code] of BAD_VIEW) assert.notDeepEqual(violations(code, "view"), [], `view should reject (${label}): ${code}`);
for (const code of GOOD_VIEW) assert.deepEqual(violations(code, "view"), [], `view should accept: ${code}`);

function listFiles(dir = DIR): string[] {
  return readdirSync(dir).filter((f) => !statSync(join(dir, f)).isDirectory());
}

const unclassified = listFiles().filter((f) => ![...CORE, ...VIEW, ...PLAIN, ...SERVER, ...CLIENT, ...SKIPPED].includes(f));
assert.deepEqual(
  unclassified,
  [],
  `lib/star-catch has files the determinism check cannot classify: ${unclassified.join(", ")}. ` +
    "Add each to CORE (deterministic, hashed), VIEW (floats allowed, never imported by core) or another list here, with its rules.",
);

const folders = readdirSync(DIR).filter((f) => statSync(join(DIR, f)).isDirectory() && f !== "__tests__");
assert.deepEqual(
  folders.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
  Object.keys(FROZEN_SOURCE_SHA256).map((v) => `v${v}`),
  "lib/star-catch has a folder that is not a frozen simulation version named in FROZEN_SOURCE_SHA256 (version.ts).",
);

const read = (f: string, dir = DIR) => readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n");
const broken: string[] = [];
for (const f of [...CORE, ...PLAIN]) broken.push(...violations(read(f), "core", f));
for (const f of VIEW) broken.push(...violations(read(f), "view", f));
for (const v of Object.keys(FROZEN_SOURCE_SHA256)) {
  const dir = join(DIR, `v${v}`);
  for (const f of CORE) broken.push(...violations(read(f, dir), "core", `v${v}/${f}`));
}
assert.deepEqual(
  broken,
  [],
  `The simulation must give the same result on every engine, so its core is integer-only and reads no clock, randomness or ` +
    `environment. Rewrite these without the banned construct:\n${broken.join("\n")}`,
);

function sourceHash(dir: string): string {
  const hash = createHash("sha256");
  for (const f of CORE) hash.update(`${f}\n${read(f, dir)}\n`);
  return hash.digest("hex");
}

for (const [v, sha] of Object.entries(FROZEN_SOURCE_SHA256)) {
  const dir = join(DIR, `v${v}`);
  assert.deepEqual(listFiles(dir).sort(), [...CORE].sort(), `v${v}/ holds exactly the core files of sim version ${v}.`);
  assert.equal(
    sourceHash(dir),
    sha,
    `v${v}/ is the frozen core of sim version ${v}, which stored runs are re-derived with. Its source must not change: restore it.`,
  );
  assert.ok(Number(v) < SIM_VERSION, `frozen version ${v} must be older than SIM_VERSION ${SIM_VERSION}.`);
}

const TWO_53 = 9007199254740992;
const TWO_20 = 1048576;
const sp = RULES.spawn;
const sky = RULES.sky;

function bounds(rules: Rules) {
  const maxLife = Math.max(sp.star.lifeMs[1], sp.gold.lifeMs[1], sp.rainbow.lifeMs[1], sp.turquoise.lifeMs[1]);
  let maxCoord = 0;
  let maxBelow = 0;
  let maxD2 = 0;
  let maxDepth = 0;
  for (const field of FIELD_IDS) {
    const { w, h } = FIELDS[field];
    const hz = sky.horizon[field];
    const maxRadius = Math.max(...KINDS.map((k) => rules.kinds[k].radius[field]));
    maxCoord = Math.max(maxCoord, w + maxRadius, h + maxRadius);
    maxD2 = Math.max(maxD2, (w + 2 * maxRadius) ** 2 + (h + 2 * maxRadius) ** 2);
    maxDepth = Math.max(maxDepth, (100 - sky.farPct) * hz, maxRadius * 100, 100 * w);
    const pctOf = (n: number, p: number) => Math.floor((n * p) / 100);
    const spread = sp.star.lifeMs[1] - sp.star.lifeMs[0];
    const spans = [
      Math.floor(spread / 2) + 1,
      spread - Math.floor(spread / 2) + 1,
      sp.star.jitter[1] - sp.star.jitter[0] + 1,
      sp.gold.lifeMs[1] - sp.gold.lifeMs[0] + 1,
      sp.rainbow.lifeMs[1] - sp.rainbow.lifeMs[0] + 1,
      sp.turquoise.lifeMs[1] - sp.turquoise.lifeMs[0] + 1,
      ...sp.gold.windows.map(([a, b]) => b - a),
      ...sp.rainbow.windows.map(([a, b]) => b - a),
      ...sp.turquoise.windows.map(([a, b]) => b - a),
      sky.starts.side + sky.starts.top + sky.starts.high,
      2,
      pctOf(w, sky.bandPct[1]) - pctOf(w, sky.bandPct[0]) + 1,
      pctOf(w, sky.bandPct[1]) - pctOf(w, sky.reachPct) + 1,
      pctOf(hz, sky.sidePct[1]) - pctOf(hz, sky.sidePct[0]) + 1,
      pctOf(hz, sky.highPct[1]) - pctOf(hz, sky.highPct[0]) + 1,
      sky.turnPct[1] - sky.turnPct[0] + 1,
      sky.dropPct[1] - sky.dropPct[0] + 1,
    ];
    maxBelow = Math.max(maxBelow, ...spans);
  }
  return { maxLife, maxCoord, maxBelow, maxD2, maxDepth };
}

const b = bounds(RULES);
assert.ok(
  b.maxLife * b.maxLife * b.maxCoord * 4 < TWO_53,
  `maxLifeMs² x maxCoord x 4 = ${b.maxLife * b.maxLife * b.maxCoord * 4} is not below 2^53: path products would lose precision.`,
);
assert.ok(b.maxBelow <= TWO_20, `a below(n) has n = ${b.maxBelow} > 2^20: next() x n could pass 2^52.`);
assert.ok(b.maxD2 * 4 * RULES.nearFactor ** 2 < TWO_53, "a squared tap distance or reach could pass 2^53.");
assert.ok(b.maxDepth < TWO_53, "a depth or control-point product could pass 2^53.");
assert.ok(
  sp.star.lifeMs[1] * sp.star.paceBase < TWO_53 && Math.floor(RULES.durationMs / sp.star.paceDiv) < sp.star.paceBase,
  "the pace factor must stay positive and its product safe.",
);
const maxMult = RULES.combo.steps.length + 1;
const maxValue = Math.max(...KINDS.map((k) => RULES.kinds[k].value));
assert.ok(
  RULES.maxTaps * maxValue * maxMult * RULES.rush.times + RULES.bonus.sweep * 2 + RULES.bonus.steadyPer * 100 < TWO_53,
  "the largest possible score could pass 2^53.",
);
assert.ok(RULES.durationMs + RULES.rush.ms + RULES.combo.emptyLockMs < TWO_53);
for (const k of KINDS) for (const f of FIELD_IDS) assert.ok(Number.isSafeInteger(RULES.kinds[k].radius[f]));
for (const k of KINDS) {
  const hits = RULES.kinds[k].hits;
  assert.ok(Number.isSafeInteger(hits) && hits >= 1, `${k}: a star is caught after a whole number of taps, at least one.`);
}

assert.ok(sky.farPct > 0 && sky.farPct <= 100, "farPct is a share of the size at the top.");
assert.ok(sky.turnPct[0] >= 0 && sky.turnPct[1] <= 100 && sky.dropPct[0] >= 0 && sky.dropPct[1] < 100, "control points stay between start and end.");
for (const field of FIELD_IDS) {
  const hz = sky.horizon[field];
  assert.ok(Number.isSafeInteger(hz) && hz > 0 && hz <= FIELDS[field].h, `the ${field} horizon is a line inside the field.`);
  for (let seed = 0; seed < 300; seed += 1) {
    for (const s of buildStars(RULES, seed * 2654435761 >>> 0, field)) {
      const at = `seed ${seed} ${field} star ${s.index}`;
      assert.equal(s.y2, hz, `${at}: ends on the horizon`);
      assert.ok(s.y0 <= s.y1 && s.y1 <= s.y2, `${at}: never moves upward`);
      assert.ok(Math.min(s.x0, s.x2) <= s.x1 && s.x1 <= Math.max(s.x0, s.x2), `${at}: never turns back sideways`);
      assert.ok(s.y0 < Math.floor((hz * 41) / 100), `${at}: starts in the upper sky`);
      assert.ok(s.endMs <= RULES.durationMs, `${at}: ends by the end of the round`);
    }
  }
}

assert.equal(
  sourceHash(DIR),
  SIM_SOURCE_SHA256,
  `The simulation's core source changed (SHA-256 ${sourceHash(DIR)}, version.ts says ${SIM_SOURCE_SHA256}). ` +
    `Stored runs are re-scored with the code of their version, so unless no result for any input can change, ` +
    `freeze the old core (copy the core files to v<old version>/ and add its hash to FROZEN_SOURCE_SHA256), ` +
    `bump SIM_VERSION (now ${SIM_VERSION}), regenerate __tests__/golden.json, and then set SIM_SOURCE_SHA256 to the new hash.`,
);

const golden = JSON.parse(readFileSync(join(DIR, "__tests__/golden.json"), "utf8")) as { sim: number; sourceSha256: string };
assert.equal(golden.sim, SIM_VERSION, "__tests__/golden.json was written for another SIM_VERSION: regenerate it.");
assert.equal(golden.sourceSha256, sourceHash(DIR), "__tests__/golden.json was written from other core source: regenerate it.");
for (const [v, sha] of Object.entries(FROZEN_SOURCE_SHA256)) {
  const frozen = JSON.parse(readFileSync(join(DIR, `__tests__/golden-v${v}.json`), "utf8")) as { sim: number; sourceSha256: string };
  assert.equal(frozen.sim, Number(v), `__tests__/golden-v${v}.json is the golden file of sim version ${v}.`);
  assert.equal(frozen.sourceSha256, sha, `__tests__/golden-v${v}.json was written from the frozen v${v}/ core.`);
}

console.log("determinism.check.ts: ok");
