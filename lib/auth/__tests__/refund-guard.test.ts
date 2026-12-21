import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { applyRequires, isPermission, type Permission } from "@/lib/auth/permissions";
import { GUARD_KIND, refusalLeaves } from "./guard-use";
import { NOT_STAFF, ON_ANOTHER_KEY, STAFF_REFUND_PATHS, type StaffRefundPath } from "./refund-paths";

const ROOTS = ["app", "lib", "components"];
const SINKS = ["lib/stripe/refunds.ts#refundPayment", "lib/ecommerce/outside-refund.ts#recordOutsideRefund"];
const HTTP = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const RETURNING = new Set(["requireAdmin", "requireAnyAdmin"]);
const THROWING = new Set(["assertAdmin", "assertAnyAdmin", "requireAdminContext"]);
const ANY_OF = new Set(["requireAnyAdmin", "assertAnyAdmin"]);
const ENTRY_FILE = /\/(route|page|layout)\.tsx?$/;

type Target = { readonly file: string; readonly name: string };
type Mod = {
  readonly file: string;
  readonly sf: ts.SourceFile;
  readonly tops: Map<string, ts.Node>;
  readonly imports: Map<string, Target>;
  readonly exports: Map<string, string>;
  readonly reexports: Map<string, Target>;
  readonly stars: string[];
  readonly strings: Map<string, string>;
  readonly useServer: boolean;
  readonly isRoute: boolean;
};
type Site = { readonly node: ts.Node; readonly local?: string };
type Entry = { readonly id: string; readonly mod: Mod; readonly fn: ts.Node };
type GuardCall = { readonly call: ts.CallExpression; readonly fn: string; readonly keys: string[] };

const hasModifier = (n: ts.Node, kind: ts.SyntaxKind) =>
  ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === kind);

const unwrap = (e: ts.Expression | undefined): ts.Expression | undefined => {
  let x = e;
  while (x && (ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isParenthesizedExpression(x))) x = x.expression;
  return x;
};

const isFunctionLike = (n: ts.Node | undefined): n is ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression =>
  !!n && (ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n));

const bodyOf = (n: ts.Node): ts.Node => (isFunctionLike(n) && n.body ? n.body : n);

function startsWithUseServer(statements: readonly ts.Statement[]): boolean {
  for (const s of statements) {
    if (!ts.isExpressionStatement(s) || !ts.isStringLiteral(s.expression)) return false;
    if (s.expression.text === "use server") return true;
  }
  return false;
}

const contains = (outer: ts.Node, inner: ts.Node) => inner.getStart() >= outer.getStart() && inner.end <= outer.end;

const isReference = (n: ts.Identifier) => {
  const p = n.parent;
  if (ts.isShorthandPropertyAssignment(p)) return true;
  if (ts.isBindingElement(p) && p.propertyName === n) return false;
  return !("name" in p && (p as { name?: ts.Node }).name === n);
};

const isRefundsCreate = (n: ts.Node) =>
  ts.isCallExpression(n) &&
  ts.isPropertyAccessExpression(n.expression) &&
  n.expression.name.text === "create" &&
  ts.isPropertyAccessExpression(n.expression.expression) &&
  n.expression.expression.name.text === "refunds";

const reachesKey = (key: string, want: Permission) => isPermission(key) && applyRequires([key]).has(want);

const TRANSPARENT = (n: ts.Node) =>
  ts.isBlock(n) ||
  ts.isVariableStatement(n) ||
  ts.isVariableDeclarationList(n) ||
  ts.isVariableDeclaration(n) ||
  ts.isExpressionStatement(n) ||
  ts.isAwaitExpression(n) ||
  ts.isParenthesizedExpression(n) ||
  ts.isAsExpression(n) ||
  ts.isNonNullExpression(n);

const conjuncts = (e: ts.Expression): ts.Expression[] => {
  const x = unwrap(e)!;
  return ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
    ? [...conjuncts(x.left), ...conjuncts(x.right)]
    : [x];
};
const textOf = (e: ts.Node) => e.getText().replace(/\s+/g, " ");

function project(texts: ReadonlyMap<string, string>) {
  const mods = new Map<string, Mod>();

  const resolve = (from: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith("@/")) base = spec.slice(2);
    else if (spec.startsWith(".")) base = posix.normalize(posix.join(posix.dirname(from), spec));
    else return null;
    for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) if (texts.has(base + ext)) return base + ext;
    return null;
  };

  const parse = (file: string): Mod => {
    const cached = mods.get(file);
    if (cached) return cached;
    const sf = ts.createSourceFile(file, texts.get(file) ?? "", ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const mod: Mod = {
      file,
      sf,
      tops: new Map(),
      imports: new Map(),
      exports: new Map(),
      reexports: new Map(),
      stars: [],
      strings: new Map(),
      useServer: startsWithUseServer(sf.statements),
      isRoute: /(^|\/)route\.tsx?$/.test(file),
    };
    for (const s of sf.statements) {
      if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.importClause && !s.importClause.isTypeOnly) {
        const from = resolve(file, s.moduleSpecifier.text);
        if (!from) continue;
        const c = s.importClause;
        if (c.name) mod.imports.set(c.name.text, { file: from, name: "default" });
        if (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) mod.imports.set(c.namedBindings.name.text, { file: from, name: "*" });
        if (c.namedBindings && ts.isNamedImports(c.namedBindings)) {
          for (const el of c.namedBindings.elements) {
            if (!el.isTypeOnly) mod.imports.set(el.name.text, { file: from, name: (el.propertyName ?? el.name).text });
          }
        }
      } else if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) {
        const local = s.name?.text ?? "default";
        mod.tops.set(local, s);
        if (hasModifier(s, ts.SyntaxKind.ExportKeyword)) {
          mod.exports.set(hasModifier(s, ts.SyntaxKind.DefaultKeyword) ? "default" : local, local);
        }
      } else if (ts.isVariableStatement(s)) {
        for (const d of s.declarationList.declarations) {
          if (!ts.isIdentifier(d.name)) continue;
          const init = unwrap(d.initializer);
          if (init) mod.tops.set(d.name.text, init);
          if (init && ts.isStringLiteralLike(init)) mod.strings.set(d.name.text, init.text);
          if (hasModifier(s, ts.SyntaxKind.ExportKeyword)) mod.exports.set(d.name.text, d.name.text);
        }
      } else if (ts.isExportDeclaration(s) && !s.isTypeOnly) {
        const from = s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) ? resolve(file, s.moduleSpecifier.text) : null;
        if (!s.exportClause) {
          if (from) mod.stars.push(from);
        } else if (ts.isNamedExports(s.exportClause)) {
          for (const el of s.exportClause.elements) {
            if (el.isTypeOnly) continue;
            const source = (el.propertyName ?? el.name).text;
            if (!s.moduleSpecifier) mod.exports.set(el.name.text, source);
            else if (from) mod.reexports.set(el.name.text, { file: from, name: source });
          }
        }
      } else if (ts.isExportAssignment(s) && !s.isExportEquals) {
        const e = unwrap(s.expression)!;
        if (ts.isIdentifier(e)) mod.exports.set("default", e.text);
        else {
          mod.tops.set("default", e);
          mod.exports.set("default", "default");
        }
      }
    }
    const dynamic = (n: ts.Node) => {
      if (ts.isVariableDeclaration(n) && ts.isObjectBindingPattern(n.name) && n.initializer) {
        const init = unwrap(n.initializer);
        const call = init && ts.isAwaitExpression(init) ? init.expression : init;
        if (call && ts.isCallExpression(call) && call.expression.kind === ts.SyntaxKind.ImportKeyword) {
          const arg = call.arguments[0];
          const from = arg && ts.isStringLiteral(arg) ? resolve(file, arg.text) : null;
          for (const el of from ? n.name.elements : []) {
            if (ts.isIdentifier(el.name)) {
              mod.imports.set(el.name.text, { file: from!, name: el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : el.name.text });
            }
          }
        }
      }
      ts.forEachChild(n, dynamic);
    };
    dynamic(sf);
    mods.set(file, mod);
    return mod;
  };

  const reaching = new Set<string>(SINKS);
  const names = new Set<string>(SINKS.map((s) => s.split("#")[1]));
  const busy = new Set<string>();

  const exportReaches = (t: Target): boolean => {
    if (t.name === "*" || !names.has(t.name) || !texts.has(t.file)) return false;
    const key = `${t.file}#${t.name}`;
    if (busy.has(key)) return false;
    busy.add(key);
    try {
      const m = parse(t.file);
      const local = m.exports.get(t.name);
      if (local !== undefined) {
        if (reaching.has(`${t.file}#${local}`)) return true;
        const imported = m.tops.has(local) ? undefined : m.imports.get(local);
        if (imported && exportReaches(imported)) return true;
      }
      const re = m.reexports.get(t.name);
      if (re && exportReaches(re)) return true;
      return m.stars.some((file) => exportReaches({ file, name: t.name }));
    } finally {
      busy.delete(key);
    }
  };

  const sitesIn = (m: Mod, root: ts.Node): Site[] => {
    const out: Site[] = [];
    const visit = (n: ts.Node) => {
      if (isRefundsCreate(n)) out.push({ node: n });
      else if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)) {
        const ns = m.imports.get(n.expression.text);
        if (ns?.name === "*" && exportReaches({ file: ns.file, name: n.name.text })) {
          out.push({ node: n });
          return;
        }
      } else if (ts.isIdentifier(n) && isReference(n)) {
        const top = m.tops.get(n.text);
        if (top) {
          if (top !== root && reaching.has(`${m.file}#${n.text}`)) out.push({ node: n, local: n.text });
        } else {
          const t = m.imports.get(n.text);
          if (t && exportReaches(t)) out.push({ node: n });
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(root);
    return out;
  };

  const wordsOf = () =>
    new RegExp(`\\b(${[...names].map((n) => n.replace(/[$]/g, "\\$")).join("|")})\\b|\\.refunds\\.create\\(|export \\*`);

  let changed = true;
  while (changed) {
    changed = false;
    const words = wordsOf();
    for (const [file, text] of texts) {
      if (!words.test(text)) continue;
      const m = parse(file);
      for (const [local, node] of m.tops) {
        const key = `${file}#${local}`;
        if (reaching.has(key) || sitesIn(m, node).length === 0) continue;
        reaching.add(key);
        changed = true;
        if (ENTRY_FILE.test(file)) continue;
        for (const [exported, loc] of m.exports) if (loc === local) names.add(exported);
      }
      for (const [exported, t] of m.reexports) {
        if (!names.has(exported) && exportReaches(t)) {
          names.add(exported);
          changed = true;
        }
      }
      for (const [exported, loc] of m.exports) {
        const t = m.tops.has(loc) ? undefined : m.imports.get(loc);
        if (!names.has(exported) && t && exportReaches(t)) {
          names.add(exported);
          changed = true;
        }
      }
    }
  }

  const entriesOf = (m: Mod): Entry[] => {
    const out: Entry[] = [];
    if (m.isRoute || m.useServer) {
      for (const [exported, local] of m.exports) {
        const node = m.tops.get(local);
        if (!isFunctionLike(node) || (m.isRoute && !HTTP.has(exported))) continue;
        out.push({ id: `${m.file} ${exported}`, mod: m, fn: node });
      }
    }
    if (!m.useServer) {
      const visit = (n: ts.Node) => {
        if (isFunctionLike(n) && n.body && ts.isBlock(n.body) && startsWithUseServer(n.body.statements)) {
          const named = n.name && ts.isIdentifier(n.name) ? n.name.text : null;
          const holder = ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name) ? n.parent.name.text : null;
          out.push({ id: `${m.file} ${named ?? holder ?? "(inline action)"}`, mod: m, fn: n });
        }
        ts.forEachChild(n, visit);
      };
      visit(m.sf);
    }
    return out;
  };

  const refundEntries = (): Entry[] => {
    const words = wordsOf();
    return [...texts]
      .filter(([file, text]) => ROOTS.some((r) => file.startsWith(`${r}/`)) && words.test(text))
      .flatMap(([file]) => entriesOf(parse(file)))
      .filter((e) => sitesIn(e.mod, e.fn).length > 0);
  };

  const literalKeys = (m: Mod, arg: ts.Expression | undefined): string[] => {
    const x = unwrap(arg);
    if (!x) return [];
    if (ts.isStringLiteralLike(x)) return [x.text];
    if (ts.isIdentifier(x) && m.strings.has(x.text)) return [m.strings.get(x.text)!];
    if (ts.isArrayLiteralExpression(x)) return x.elements.flatMap((e) => literalKeys(m, e));
    return [];
  };

  const guardCallsIn = (m: Mod, root: ts.Node): GuardCall[] => {
    const out: GuardCall[] = [];
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
        const fn = n.expression.text;
        if (RETURNING.has(fn) || THROWING.has(fn)) out.push({ call: n, fn, keys: literalKeys(m, n.arguments[0]) });
      }
      ts.forEachChild(n, visit);
    };
    visit(root);
    return out;
  };

  const allGuards = (m: Mod, fn: ts.Node, seen = new Set<ts.Node>()): GuardCall[] => {
    if (seen.has(fn)) return [];
    seen.add(fn);
    const out = guardCallsIn(m, bodyOf(fn));
    const visit = (n: ts.Node) => {
      if (ts.isIdentifier(n) && isReference(n)) {
        const local = m.tops.get(n.text);
        if (isFunctionLike(local)) out.push(...allGuards(m, local, seen));
      }
      ts.forEachChild(n, visit);
    };
    visit(bodyOf(fn));
    return out;
  };

  const holds = (g: GuardCall, want: Permission) =>
    g.keys.length > 0 && (ANY_OF.has(g.fn) ? g.keys.every((k) => reachesKey(k, want)) : g.keys.some((k) => reachesKey(k, want)));

  const enforced = (g: GuardCall, fn: ts.Node) => refusalLeaves(g.call, GUARD_KIND[g.fn], fn) !== null;

  const pathTerms = (site: ts.Node, body: ts.Node): Set<string> => {
    const out = new Set<string>();
    for (let a = site.parent; a && a !== body; a = a.parent) {
      if (ts.isIfStatement(a) && contains(a.thenStatement, site)) for (const t of conjuncts(a.expression)) out.add(textOf(t));
    }
    return out;
  };

  const branchesAllow = (g: ts.Node, site: ts.Node, body: ts.Node) => {
    const terms = pathTerms(site, body);
    let child: ts.Node = g;
    for (let a = g.parent; a !== body; child = a, a = a.parent) {
      if (!a) return false;
      if (contains(child, site)) return true;
      if (ts.isIfStatement(a) && child === a.thenStatement) {
        if (conjuncts(a.expression).every((t) => terms.has(textOf(t)))) continue;
        return false;
      }
      if (!TRANSPARENT(a)) return false;
    }
    return true;
  };

  const covered = (m: Mod, fn: ts.Node, site: ts.Node, want: Permission) => {
    const body = bodyOf(fn);
    return guardCallsIn(m, body).some(
      (g) => g.call.end <= site.getStart() && holds(g, want) && enforced(g, fn) && branchesAllow(g.call, site, body),
    );
  };

  const unguarded = (m: Mod, fn: ts.Node, want: Permission, seen = new Set<ts.Node>()): ts.Node[] => {
    if (seen.has(fn)) return [];
    seen.add(fn);
    return sitesIn(m, fn)
      .filter((s) => {
        const local = s.local ? m.tops.get(s.local) : undefined;
        if (local && unguarded(m, local, want, seen).length === 0) return false;
        return !covered(m, fn, s.node, want);
      })
      .map((s) => s.node);
  };

  const problems = (entry: Entry, path: Pick<StaffRefundPath, "edit" | "refund">): string[] => {
    const out: string[] = [];
    const guards = allGuards(entry.mod, entry.fn);
    if (!guards.some((g) => holds(g, path.edit))) out.push(`checks no key that reaches ${path.edit}`);
    const weak = guards.filter((g) => !holds(g, path.edit) && !holds(g, path.refund));
    for (const g of weak) out.push(`checks ${JSON.stringify(g.keys)}, which reaches neither ${path.edit} nor ${path.refund}`);
    const line = (n: ts.Node) => entry.mod.sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
    for (const s of unguarded(entry.mod, entry.fn, path.refund)) {
      out.push(`line ${line(s)} sends money back (${textOf(s).slice(0, 60)}) without ${path.refund} checked first on its branch`);
    }
    return out;
  };

  return { refundEntries, problems, allGuards };
}

function readTree(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(join(process.cwd(), dir))) {
      if (name === "__tests__" || name === "node_modules" || name.startsWith(".")) continue;
      const child = `${dir}/${name}`;
      if (statSync(join(process.cwd(), child)).isDirectory()) walk(child);
      else if (/\.tsx?$/.test(name) && !/\.(test|spec|check)\.tsx?$/.test(name)) out.set(child, readFileSync(join(process.cwd(), child), "utf8"));
    }
  };
  for (const r of ROOTS) walk(r);
  return out;
}

const notStaff = (id: string) => NOT_STAFF.find((x) => id.startsWith(`${x.path}/`));

describe("every staff path that sends money back checks a Refund money key", () => {
  const repo = project(readTree());
  const found = repo.refundEntries();
  const byId = new Map(found.map((e) => [e.id, e]));

  it("finds exactly the staff paths listed in refund-paths.ts, through helpers too", () => {
    const staff = found.map((e) => e.id).filter((id) => !notStaff(id));
    expect(staff.sort(), "list a new path in lib/auth/__tests__/refund-paths.ts").toEqual(
      [...STAFF_REFUND_PATHS.map((p) => p.id), ...ON_ANOTHER_KEY.map((p) => p.id)].sort(),
    );
  });

  it.each(STAFF_REFUND_PATHS.map((p) => [p.id, p] as const))("%s", (_id, path) => {
    const entry = byId.get(path.id);
    expect(entry, `${path.id} (${path.what}) must still reach a refund`).toBeDefined();
    expect(repo.problems(entry!, path), path.what).toEqual([]);
  });

  it("leaves out only the named paths no Member drives, and they check no Admin Panel key", () => {
    for (const x of NOT_STAFF) {
      expect(existsSync(join(process.cwd(), x.path)), `${x.path} exists`).toBe(true);
      expect(x.why.length, x.path).toBeGreaterThan(20);
    }
    const left = found.filter((e) => notStaff(e.id));
    for (const e of left) expect(repo.allGuards(e.mod, e.fn).map((g) => g.keys), `${e.id}: ${notStaff(e.id)!.why}`).toEqual([]);
  });

  it("lets only the re-adjustment cancel refund on another key, so no Orders or Returns path can dodge Refund money there", () => {
    expect(ON_ANOTHER_KEY.map((p) => `${p.id} on ${p.key}`)).toEqual(["app/api/settings/readjustments/[id]/route.ts POST on appointments-edit"]);
  });

  it.each(ON_ANOTHER_KEY.map((p) => [p.id, p] as const))("%s refunds on its own Edit key, checked before every refund", (_id, path) => {
    expect(path.why.length).toBeGreaterThan(20);
    const entry = byId.get(path.id);
    expect(entry, `${path.id} must still reach a refund`).toBeDefined();
    expect(repo.problems(entry!, { edit: path.key, refund: path.key }), path.why).toEqual([]);
  });
});

describe("the refund checker", () => {
  const LIB = {
    "lib/stripe/refunds.ts": "export async function refundPayment(o: unknown) { return getStripe().refunds.create(o); }",
    "lib/ecommerce/outside-refund.ts": "export async function recordOutsideRefund() { return 1; }",
    "lib/money/send-back.ts": `import { refundPayment } from "@/lib/stripe/refunds";
      export async function sendBack() { return refundPayment({}); }`,
    "lib/money/wrap.ts": `import { sendBack } from "./send-back";
      export const settle = async () => sendBack();
      export const nothing = async () => 1;`,
  };
  const ORDERS = { edit: "orders-edit", refund: "orders-refund" } as const;
  const route = (body: string, extra: Record<string, string> = {}) => {
    const p = project(new Map(Object.entries({ ...LIB, ...extra, "app/api/x/route.ts": body })));
    return { found: p.refundEntries().map((e) => e.id), problems: (path = ORDERS as Parameters<typeof p.problems>[1]) => p.refundEntries().flatMap((e) => p.problems(e, path)) };
  };
  const IMPORTS = `import { refundPayment } from "@/lib/stripe/refunds"; import { requireAdmin, assertAdmin } from "@/lib/auth/admin";`;

  it("passes a refund behind orders-refund, and fails one behind orders or orders-edit", () => {
    const ok = route(`${IMPORTS} export async function POST() { const d = await requireAdmin("orders-refund"); if (d) return d; await refundPayment({}); }`);
    expect(ok.found).toEqual(["app/api/x/route.ts POST"]);
    expect(ok.problems()).toEqual([]);
    for (const key of ["orders", "orders-edit"]) {
      const bad = route(`${IMPORTS} export async function POST() { const d = await requireAdmin("${key}"); if (d) return d; await refundPayment({}); }`);
      expect(bad.problems().join("\n")).toMatch(/without orders-refund/);
    }
  });

  it("fails the refund key checked on the branch that does not refund, or after the refund", () => {
    const wrongBranch = route(`${IMPORTS} export async function POST(req: Request) {
      const d = await requireAdmin("orders-edit"); if (d) return d;
      if (action === "reject") { const r = await requireAdmin("orders-refund"); if (r) return r; return ok(); }
      await refundPayment({}); }`);
    expect(wrongBranch.problems().join("\n")).toMatch(/line 4 sends money back/);
    const after = route(`${IMPORTS} export async function POST() {
      const d = await requireAdmin("orders-edit"); if (d) return d;
      await refundPayment({}); const r = await requireAdmin("orders-refund"); if (r) return r; }`);
    expect(after.problems().join("\n")).toMatch(/without orders-refund/);
  });

  it("passes the refund key checked inside the branch that refunds", () => {
    const paid = route(`${IMPORTS} export async function POST() {
      const d = await requireAdmin("orders-edit"); if (d) return d;
      if (isPaidOrder(order)) { const r = await requireAdmin("orders-refund"); if (r) return r; await refundPayment({}); return ok(); }
      return cancelUnpaid(); }`);
    expect(paid.problems()).toEqual([]);
  });

  it("fails a refund check whose answer is not acted on", () => {
    const ignored = route(`${IMPORTS} export async function POST() { await requireAdmin("orders-refund"); await refundPayment({}); }`);
    expect(ignored.problems().join("\n")).toMatch(/without orders-refund/);
    const thrown = route(`${IMPORTS} export async function POST() { await assertAdmin("orders-refund"); await refundPayment({}); }`);
    expect(thrown.problems()).toEqual([]);
    const kept = route(`${IMPORTS} export async function POST() { const ctx = await assertAdmin("orders-refund"); await refundPayment(ctx); }`);
    expect(kept.problems()).toEqual([]);
  });

  it("fails a refund check whose if is not taken on every refusal, or does not leave with the refusal", () => {
    for (const use of [
      `const d = await requireAdmin("orders-refund"); if (d?.status === 401) return d;`,
      `const d = await requireAdmin("orders-refund"); if (!d) return d;`,
      `const d = await requireAdmin("orders-refund"); if (d && mode === "owner") return ownerReply(d);`,
      `if ((await requireAdmin("orders-refund")) && !isDraft) return refused();`,
      `const d = await requireAdmin("orders-refund"); if (d) return answer(d);`,
      `const d = await requireAdmin("orders-refund"); if (d) { await audit(d); return d; }`,
    ]) {
      const bad = route(`${IMPORTS} export async function POST() { ${use} await refundPayment({}); }`);
      expect.soft(bad.problems().join("\n"), use).toMatch(/without orders-refund/);
    }
    for (const use of [
      `const d = await requireAdmin("orders-refund"); if (d) return d;`,
      `const d = await requireAdmin("orders-refund"); if (d) throw d;`,
    ]) {
      expect.soft(route(`${IMPORTS} export async function POST() { ${use} await refundPayment({}); }`).problems(), use).toEqual([]);
    }
  });

  it("fails a guard that is not awaited: its refusal would land after the refund, unhandled", () => {
    for (const call of [
      `assertAdmin("orders-refund");`,
      `void assertAdmin("orders-refund");`,
      `const p = assertAdmin("orders-refund");`,
      `const d = requireAdmin("orders-refund"); if (d) return d;`,
    ]) {
      const bad = route(`${IMPORTS} export async function POST() { ${call} await refundPayment({}); }`);
      expect(bad.problems().join("\n"), call).toMatch(/without orders-refund/);
    }
  });

  it("follows a refund through helpers in lib, a Stripe call made directly, and a recorded outside refund", () => {
    const helper = route(`import { settle, nothing } from "@/lib/money/wrap"; import { requireAdmin } from "@/lib/auth/admin";
      export async function POST() { const d = await requireAdmin("orders-edit"); if (d) return d; await nothing(); await settle(); }`);
    expect(helper.found).toEqual(["app/api/x/route.ts POST"]);
    expect(helper.problems().join("\n")).toMatch(/settle.*without orders-refund/);
    const quiet = route(`import { nothing } from "@/lib/money/wrap"; export async function POST() { await nothing(); }`);
    expect(quiet.found).toEqual([]);
    const direct = route(`export async function POST() { await getStripe().refunds.create({}); }`);
    expect(direct.found).toEqual(["app/api/x/route.ts POST"]);
    const recorded = route(`import { recordOutsideRefund } from "@/lib/ecommerce/outside-refund"; import { requireAdmin } from "@/lib/auth/admin";
      export async function POST() { const d = await requireAdmin("orders-edit"); if (d) return d; await recordOutsideRefund(); }`);
    expect(recorded.problems().join("\n")).toMatch(/recordOutsideRefund.*without orders-refund/);
  });

  it("takes a branch's condition as covering a later refund only when the refund's branch tests it too", () => {
    const src = (guardIf: string, siteIf: string) => `${IMPORTS} export async function POST() {
      const d = await requireAdmin("orders-edit"); if (d) return d;
      if (${guardIf}) { const r = await requireAdmin("orders-refund"); if (r) return r; }
      if (${siteIf}) { await refundPayment({}); } }`;
    expect(route(src(`action === "cancel"`, `action === "cancel" && moved`)).problems()).toEqual([]);
    expect(route(src(`action === "cancel" && mayRefund(b)`, `action === "cancel"`)).problems()).not.toEqual([]);
  });

  it("passes a form action that calls a guarded action, and fails one that calls an unguarded helper", () => {
    const actions = (refundGuard: string) => {
      const p = project(
        new Map(
          Object.entries({
            ...LIB,
            "app/x/actions.ts": `"use server"; ${IMPORTS}
              export async function issue() { await assertAdmin("${refundGuard}"); await refundPayment({}); }
              export async function issueForm() { await issue(); }`,
          }),
        ),
      );
      return p.refundEntries().map((e) => [e.id, p.problems(e, { edit: "returns-edit", refund: "returns-refund" }).length]);
    };
    expect(actions("returns-refund")).toEqual([["app/x/actions.ts issue", 0], ["app/x/actions.ts issueForm", 0]]);
    expect(actions("returns-edit")).toEqual([["app/x/actions.ts issue", 1], ["app/x/actions.ts issueForm", 1]]);
  });

  it("fails an any-of guard that lets a key without Refund money through, and a View-only guard on another branch", () => {
    const anyOf = route(`import { refundPayment } from "@/lib/stripe/refunds"; import { requireAnyAdmin } from "@/lib/auth/admin";
      export async function POST() { const d = await requireAnyAdmin(["orders-refund", "orders-edit"]); if (d) return d; await refundPayment({}); }`);
    expect(anyOf.problems().join("\n")).toMatch(/without orders-refund/);
    const view = route(`${IMPORTS} export async function POST() {
      if (reject) { const v = await requireAdmin("orders"); if (v) return v; return ok(); }
      const r = await requireAdmin("orders-refund"); if (r) return r; await refundPayment({}); }`);
    expect(view.problems()).toEqual([`checks ["orders"], which reaches neither orders-edit nor orders-refund`]);
  });
});
