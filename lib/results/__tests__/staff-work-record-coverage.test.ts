import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOTS = [
  "app/api/results",
  "app/api/staff-orders",
  "app/api/shop/orders/[id]/mp-config-link",
  "app/api/shop/orders/[id]/cancel",
  "app/api/shop/orders/[id]/route.ts",
  "app/api/mp-config/responses",
];

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const RECORDER = "recordResultWork";

const WRITING_GETS: Record<string, string> = {
  "app/api/results/[id]/card-request/route.ts GET": "Copy link renews the card request on the Result (renewCardRequest)",
};

type Helper = { name: string; file: string; reason: string };

const RECORDS_THROUGH: Record<string, Helper> = {
  "app/api/results/hold/route.ts POST": {
    name: "submitResult",
    file: "app/api/results/hold/submit.ts",
    reason: "the hold is saved by submitResult, which records Measured by set and the card request handover",
  },
};
const STAFF_GUARDS = new Set(["requireAdmin", "requireAnyAdmin", "requireAdminContext", "requireResultAccess", "getAdminContext"]);

type Exception =
  | { why: "customer"; reason: string }
  | { why: "existing"; reason: string; actions: string[]; auditIn?: string }
  | { why: "no result"; reason: string };

const EXCEPTIONS: Record<string, Exception> = {
  "app/api/results/[id]/accept/route.ts POST": {
    why: "customer",
    reason: "the customer accepts with their token or account; Staff never call it",
  },
  "app/api/results/[id]/decline/route.ts POST": {
    why: "customer",
    reason: "the customer declines with their token or account; Staff never call it",
  },
  "app/api/results/[id]/card-hold/route.ts POST": {
    why: "customer",
    reason: "the customer authorises their own card; Staff never call it",
  },
  "app/api/results/[id]/reorder/route.ts POST": {
    why: "customer",
    reason: "the customer reorders their own build; Staff never call it",
  },
  "app/api/results/[id]/cancel/route.ts POST": {
    why: "existing",
    reason: "records result.cancel on the Result as it did, and with recordResultWork on the Mbolster it cancels",
    actions: ["result.cancel"],
  },
  "app/api/results/[id]/filling-mix/route.ts POST": {
    why: "existing",
    reason: "already records result.filling_mix.save (entity mp_config_response), kept as it is",
    actions: ["result.filling_mix.save"],
  },
  "app/api/results/[id]/finish-order/route.ts POST": {
    why: "existing",
    reason: "already records result.finish_order (entity mp_config_response), kept as it is",
    actions: ["result.finish_order"],
  },
  "app/api/results/archive/route.ts POST": {
    why: "existing",
    reason: "already records result.archive / result.unarchive per Result, kept as it is",
    actions: ["result.archive", "result.unarchive"],
  },
  "app/api/mp-config/responses/[id]/route.ts DELETE": {
    why: "existing",
    reason: "records result.delete on the Result as it did, and result.cancel with recordResultWork on the Mbolster it cancels",
    actions: ["result.delete"],
  },
  "app/api/results/[id]/customer/route.ts POST": {
    why: "existing",
    reason: "already records result.customer_link per Result under entity result, which the link-marks backfill and the Customer timeline read",
    actions: ["CUSTOMER_LINK_ACTION"],
  },
  "app/api/results/[id]/customer/unlink/route.ts POST": {
    why: "existing",
    reason: "lib/results/customer-unlink.ts already records result.customer_unlink under entity result",
    actions: ["CUSTOMER_UNLINK_ACTION"],
    auditIn: "lib/results/customer-unlink.ts",
  },
  "app/api/results/sla-settings/route.ts PUT": {
    why: "no result",
    reason: "saves the SLA site settings, not a Result",
  },
  "app/api/staff-orders/route.ts POST": {
    why: "no result",
    reason: "makes a Staff order from Orders, which carries no Result",
  },
  "app/api/staff-orders/quote/route.ts POST": {
    why: "no result",
    reason: "prices a Staff order draft and writes nothing",
  },
  "app/api/staff-orders/[id]/send/route.ts POST": {
    why: "no result",
    reason: "re-sends an Order's Payment link; the Order changes, its Results do not (order.payment_link_send stays the record)",
  },
};

type FnBody = ts.ConciseBody | undefined;
type Handler = { name: string; line: number; body: FnBody; unreadable?: string };
type Parsed = {
  sf: ts.SourceFile;
  handlers: Handler[];
  locals: Map<string, FnBody>;
  exportedFns: Map<string, FnBody>;
  imports: Map<string, { from: string; name: string }>;
};

const isFunctionLike = (n: ts.Node | undefined): n is ts.ArrowFunction | ts.FunctionExpression =>
  !!n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n));

const exported = (n: ts.Node) =>
  ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

function parse(fileName: string, src: string): Parsed {
  const sf = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const isRoute = /^route\.ts$/.test(basename(fileName));
  const locals = new Map<string, FnBody>();
  const exportedFns = new Map<string, FnBody>();
  const imports = new Map<string, { from: string; name: string }>();
  const handlers: Handler[] = [];

  for (const s of sf.statements) {
    if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.importClause?.namedBindings) {
      const bindings = s.importClause.namedBindings;
      if (ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) {
          imports.set(el.name.text, { from: s.moduleSpecifier.text, name: (el.propertyName ?? el.name).text });
        }
      }
    }
    if (ts.isFunctionDeclaration(s) && s.name) {
      locals.set(s.name.text, s.body);
      if (exported(s)) exportedFns.set(s.name.text, s.body);
    }
    if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        let init = d.initializer;
        if (init && ts.isAsExpression(init)) init = init.expression;
        if (isFunctionLike(init)) {
          locals.set(d.name.text, init.body);
          if (exported(s)) exportedFns.set(d.name.text, init.body);
        }
      }
    }
  }

  if (isRoute) {
    const scanned = (method: string) =>
      WRITE_METHODS.has(method) || Object.hasOwn(WRITING_GETS, `${fileName} ${method}`);
    for (const s of sf.statements) {
      if (ts.isFunctionDeclaration(s) && exported(s) && s.name && scanned(s.name.text)) {
        handlers.push({ name: s.name.text, line: lineOf(s), body: s.body });
      } else if (ts.isVariableStatement(s) && exported(s)) {
        for (const d of s.declarationList.declarations) {
          if (!ts.isIdentifier(d.name) || !scanned(d.name.text)) continue;
          let init = d.initializer;
          if (init && ts.isAsExpression(init)) init = init.expression;
          if (isFunctionLike(init)) handlers.push({ name: d.name.text, line: lineOf(d), body: init.body });
          else handlers.push({ name: d.name.text, line: lineOf(d), body: undefined, unreadable: "not a function written in this file" });
        }
      } else if (ts.isExportDeclaration(s) && s.exportClause && ts.isNamedExports(s.exportClause)) {
        for (const spec of s.exportClause.elements) {
          if (!scanned(spec.name.text)) continue;
          const local = (spec.propertyName ?? spec.name).text;
          if (s.moduleSpecifier || !locals.has(local)) {
            handlers.push({ name: spec.name.text, line: lineOf(spec), body: undefined, unreadable: "re-exported; define the handler in this file" });
          } else handlers.push({ name: spec.name.text, line: lineOf(spec), body: locals.get(local) });
        }
      }
    }
  }
  return { sf, handlers, locals, exportedFns, imports };
}

function calledNames(p: Parsed, body: FnBody, seen = new Set<string>()): Set<string> {
  const out = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      const fn = n.expression.text;
      out.add(fn);
      if (p.locals.has(fn) && !seen.has(fn)) {
        seen.add(fn);
        for (const inner of calledNames(p, p.locals.get(fn), seen)) out.add(inner);
      }
    }
    ts.forEachChild(n, visit);
  };
  if (body) visit(body);
  return out;
}

type Source = (file: string) => string | null;

const diskSource: Source = (file) => {
  const full = join(process.cwd(), file);
  return existsSync(full) ? readFileSync(full, "utf8") : null;
};

function recordsWork(
  key: string,
  handler: Handler,
  p: Parsed,
  source: Source = diskSource,
  through: Record<string, Helper> = RECORDS_THROUGH,
): { records: boolean; via?: string } {
  const called = calledNames(p, handler.body);
  if (called.has(RECORDER)) return { records: true };
  const helper = through[key];
  if (!helper || !called.has(helper.name)) return { records: false };
  const src = source(helper.file);
  const other = src == null ? null : parse(helper.file, src);
  const body = other?.exportedFns.get(helper.name);
  return other && body && calledNames(other, body).has(RECORDER) ? { records: true, via: `${helper.file} ${helper.name}` } : { records: false };
}

function sourceFiles(dir: string): string[] {
  const full = join(process.cwd(), dir);
  if (!existsSync(full)) return [];
  if (!statSync(full).isDirectory()) return [dir];
  return readdirSync(full).flatMap((name) => {
    if (name === "__tests__" || name.startsWith(".")) return [];
    const child = join(dir, name);
    if (statSync(join(process.cwd(), child)).isDirectory()) return sourceFiles(child);
    return name === "route.ts" ? [child] : [];
  });
}

type Found = Handler & { file: string; key: string; parsed: Parsed };

const scan = (): Found[] =>
  ROOTS.flatMap(sourceFiles).flatMap((file) => {
    const parsed = parse(file, readFileSync(join(process.cwd(), file), "utf8"));
    return parsed.handlers.map((h) => ({ ...h, file, key: `${file} ${h.name}`, parsed }));
  });

describe("every Staff write path on a Result records Staff work", () => {
  const found = scan();
  const keys = found.map((f) => f.key);

  it("finds today's write paths, so a pass is not an empty scan", () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        "app/api/results/[id]/assign/route.ts POST",
        "app/api/results/[id]/reconfigure/route.ts POST",
        "app/api/results/[id]/request-payment/route.ts POST",
        "app/api/results/[id]/card-request/route.ts POST",
        "app/api/results/[id]/finish/route.ts POST",
        "app/api/results/[id]/paid-in-store/route.ts POST",
        "app/api/results/hold/route.ts POST",
        "app/api/staff-orders/from-result/route.ts POST",
        "app/api/staff-orders/[id]/mark-paid/route.ts POST",
        "app/api/shop/orders/[id]/mp-config-link/route.ts POST",
        "app/api/shop/orders/[id]/mp-config-link/route.ts DELETE",
        "app/api/shop/orders/[id]/cancel/route.ts POST",
        "app/api/mp-config/responses/route.ts POST",
        "app/api/mp-config/responses/[id]/route.ts DELETE",
        "app/api/shop/orders/[id]/route.ts PATCH",
        "app/api/results/[id]/card-request/route.ts GET",
      ]),
    );
    expect(keys.filter((k) => k.endsWith(" GET"))).toEqual(Object.keys(WRITING_GETS));
  });

  it("names no exception, writing GET or recording helper for a handler that is gone", () => {
    expect(Object.keys(EXCEPTIONS).filter((k) => !keys.includes(k))).toEqual([]);
    expect(Object.keys(WRITING_GETS).filter((k) => !keys.includes(k))).toEqual([]);
    expect(Object.keys(RECORDS_THROUGH).filter((k) => !keys.includes(k))).toEqual([]);
  });

  it.each(Object.entries(RECORDS_THROUGH))("%s records through a helper that still records", (key, helper) => {
    expect(helper.reason.length).toBeGreaterThan(10);
    const f = found.find((x) => x.key === key)!;
    expect(recordsWork(key, f, f.parsed).via, `${helper.file} ${helper.name} no longer calls recordResultWork`).toBe(
      `${helper.file} ${helper.name}`,
    );
  });

  it.each(found.filter((f) => !EXCEPTIONS[f.key]).map((f) => [`${f.file}:${f.line} ${f.name}`, f] as const))(
    "%s calls recordResultWork",
    (_label, f) => {
      expect(f.unreadable, `${f.key} is ${f.unreadable}`).toBeUndefined();
      expect(
        recordsWork(f.key, f, f.parsed).records,
        `${f.key} changes a Result but never calls recordResultWork (lib/results/staff-work-record.ts). ` +
          "Record the Staff work after the change succeeds, or add it to EXCEPTIONS with its reason.",
      ).toBe(true);
    },
  );

  it.each(found.filter((f) => EXCEPTIONS[f.key]).map((f) => [f.key, f, EXCEPTIONS[f.key]!] as const))(
    "%s is an exception that still holds",
    (_key, f, exception) => {
      expect(exception.reason.length).toBeGreaterThan(10);
      const called = calledNames(f.parsed, f.body);
      if (exception.why === "customer") {
        expect([...called].filter((fn) => STAFF_GUARDS.has(fn)), `${f.key} now has a Staff path: record it`).toEqual([]);
      } else if (exception.why === "existing") {
        const writer = exception.auditIn ?? f.file;
        const src = diskSource(writer) ?? "";
        expect(src, `${writer} no longer writes an audit row`).toMatch(/\b(recordAdminAction|adminActionRecorded)\(/);
        for (const action of exception.actions) expect(src, `${writer} no longer names ${action}`).toContain(action);
      } else {
        expect(readFileSync(join(process.cwd(), f.file), "utf8"), `${f.key} now writes a Result`).not.toContain("mp_config_responses");
      }
    },
  );
});

describe("recordsWork", () => {
  const route = "app/api/results/[id]/x/route.ts";
  const records = (src: string, others: Record<string, string> = {}, through: Record<string, Helper> = {}) => {
    const p = parse(route, src);
    const source: Source = (f) => others[f] ?? null;
    return p.handlers.map((h) => [h.name, h.unreadable ?? recordsWork(`${route} ${h.name}`, h, p, source, through).records]);
  };

  it("fails a write handler that never records, passes one that does", () => {
    expect(records(`export async function POST() { await admin.from("mp_config_responses").update({}); }`)).toEqual([["POST", false]]);
    expect(records(`export async function POST() { await recordResultWork({ ctx, resultIds: [id], action: "result.assign" }); }`)).toEqual([
      ["POST", true],
    ]);
  });

  it("checks each handler on its own and ignores reads that are not listed as writing", () => {
    const src = `
      export async function GET() { await recordResultWork({}); }
      export async function POST() { await recordResultWork({}); }
      export async function DELETE() { return null; }`;
    expect(records(src)).toEqual([["POST", true], ["DELETE", false]]);
  });

  it("follows a local helper", () => {
    expect(records(`async function note() { await recordResultWork({}); } export async function POST() { await note(); }`)).toEqual([
      ["POST", true],
    ]);
  });

  it("follows an imported recorder only where RECORDS_THROUGH names it for that handler", () => {
    const submit = `export async function submitResult() { await recordResultWork({}); }`;
    const handler = `import { submitResult } from "lib/x"; export async function POST() { await submitResult(); }`;
    const listed = { [`${route} POST`]: { name: "submitResult", file: "lib/x", reason: "saves and records the hold" } };
    expect(records(handler, { "lib/x": submit })).toEqual([["POST", false]]);
    expect(records(handler, { "lib/x": submit }, listed)).toEqual([["POST", true]]);
    expect(records(handler, { "lib/x": `export async function submitResult() { return 1; }` }, listed)).toEqual([["POST", false]]);
    const other = { [`${route} POST`]: { name: "saveHold", file: "lib/x", reason: "a different helper entirely" } };
    expect(records(handler, { "lib/x": submit }, other)).toEqual([["POST", false]]);
  });

  it("reads const handlers, and refuses what it cannot read", () => {
    expect(records(`export const POST = async () => { await recordResultWork({}); };`)).toEqual([["POST", true]]);
    expect(records(`export { POST } from "./shared";`)).toEqual([["POST", "re-exported; define the handler in this file"]]);
    expect(records(`export const PATCH = makeHandler();`)).toEqual([["PATCH", "not a function written in this file"]]);
  });
});
