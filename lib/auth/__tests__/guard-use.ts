import ts from "typescript";

export type GuardKind = "throws" | "throws-response" | "response" | "ok" | { readonly field: string };

export const GUARD_KIND: Readonly<Record<string, GuardKind>> = {
  requireAdmin: "response",
  requireAnyAdmin: "response",
  requireBearerOrAdmin: "response",
  requireResultAccess: "ok",
  requireAdminContext: "throws-response",
  assertAdmin: "throws",
  assertAnyAdmin: "throws",
};

export type RefusalLeaves = "thrown" | "response" | "ended" | { readonly field: string };

export const kindOf = (leaves: RefusalLeaves): GuardKind | null =>
  leaves === "thrown" ? "throws" : leaves === "ended" ? null : leaves;

const enclosingFunction = (n: ts.Node): ts.Node | undefined => {
  for (let a = n.parent; a; a = a.parent) if (ts.isFunctionLike(a)) return a;
  return undefined;
};

const isWrapper = (n: ts.Node): n is ts.ParenthesizedExpression | ts.AsExpression | ts.SatisfiesExpression | ts.NonNullExpression =>
  ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n);

const outward = (n: ts.Node): ts.Node => {
  let x = n;
  while (isWrapper(x.parent)) x = x.parent;
  return x;
};

const inner = (n: ts.Expression): ts.Expression => (isWrapper(n) ? inner(n.expression) : n);

const isName = (n: ts.Expression | undefined, name: string): boolean => {
  const x = n && inner(n);
  return !!x && ts.isIdentifier(x) && x.text === name;
};

const isMember = (n: ts.Expression | undefined, name: string, member: string): boolean => {
  const x = n && inner(n);
  return !!x && ts.isPropertyAccessExpression(x) && x.name.text === member && isName(x.expression, name);
};

const isNot = (n: ts.Expression, test: (operand: ts.Expression) => boolean): boolean => {
  const x = inner(n);
  return ts.isPrefixUnaryExpression(x) && x.operator === ts.SyntaxKind.ExclamationToken && test(x.operand);
};

const isResponse = (n: ts.Expression, name: string): boolean => {
  const x = inner(n);
  return (
    ts.isBinaryExpression(x) &&
    x.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword &&
    isName(x.left, name) &&
    (isName(x.right, "NextResponse") || isName(x.right, "Response"))
  );
};

const onlyStatement = (s: ts.Statement): ts.Statement | undefined =>
  ts.isBlock(s) ? (s.statements.length === 1 ? onlyStatement(s.statements[0]) : undefined) : s;

const exitOf = (s: ts.Statement): ts.ReturnStatement | ts.ThrowStatement | undefined => {
  if (ts.isReturnStatement(s) || ts.isThrowStatement(s)) return s;
  if (ts.isBlock(s) && s.statements.length > 0) return exitOf(s.statements[s.statements.length - 1]);
  return undefined;
};

const hasReturn = (n: ts.Node): boolean =>
  ts.isReturnStatement(n) || (!ts.isFunctionLike(n) && !!ts.forEachChild(n, (c) => hasReturn(c) || undefined));

const handsBack = (statements: readonly ts.Statement[], caught: string): boolean => {
  const returnsIt = (s: ts.Statement | undefined) => !!s && ts.isReturnStatement(s) && isName(s.expression, caught);
  if (statements.length === 1) return returnsIt(statements[0]);
  const [check, rethrow] = statements;
  return (
    statements.length === 2 &&
    ts.isIfStatement(check) &&
    !check.elseStatement &&
    isResponse(check.expression, caught) &&
    returnsIt(onlyStatement(check.thenStatement)) &&
    ts.isThrowStatement(rethrow) &&
    isName(rethrow.expression, caught)
  );
};

function unlessCaught(awaited: ts.Node, fn: ts.Node, kind: GuardKind): RefusalLeaves | null {
  for (let a: ts.Node = awaited; a !== fn && a.parent; a = a.parent) {
    const t = a.parent;
    if (!ts.isTryStatement(t) || t.tryBlock !== a || !t.catchClause) continue;
    const block = t.catchClause.block;
    if (!exitOf(block)) return null;
    if (!hasReturn(block)) return unlessCaught(t, fn, kind);
    const caught = t.catchClause.variableDeclaration?.name;
    return kind === "throws-response" && caught && ts.isIdentifier(caught) && handsBack(block.statements, caught.text) ? "response" : "ended";
  }
  return "thrown";
}

const refusedWhen = (kind: GuardKind, name: string, test: ts.Expression): boolean => {
  if (kind === "response") return isName(test, name) || isResponse(test, name);
  if (kind === "ok") return isNot(test, (o) => isMember(o, name, "ok"));
  return typeof kind === "object" && isMember(test, name, kind.field);
};

const refusalIn = (kind: GuardKind, name: string, e: ts.Expression | undefined): boolean => {
  if (kind === "response") return isName(e, name);
  if (kind === "ok") return isMember(e, name, "response");
  return typeof kind === "object" && isMember(e, name, kind.field);
};

function passedOn(exit: ts.Statement, isRefusal: (e: ts.Expression | undefined) => boolean): RefusalLeaves | null {
  if (ts.isThrowStatement(exit)) return isRefusal(exit.expression) ? "thrown" : null;
  if (!ts.isReturnStatement(exit) || !exit.expression) return null;
  if (isRefusal(exit.expression)) return "response";
  const x = inner(exit.expression);
  if (!ts.isObjectLiteralExpression(x)) return null;
  for (const p of x.properties) {
    if (ts.isShorthandPropertyAssignment(p) && isRefusal(p.name)) return { field: p.name.text };
    if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && isRefusal(p.initializer)) return { field: p.name.text };
  }
  return null;
}

export function refusalLeaves(call: ts.CallExpression, kind: GuardKind, fn: ts.Node): RefusalLeaves | null {
  if (enclosingFunction(call) !== fn) return null;
  const top = outward(call);
  const awaited = ts.isAwaitExpression(top.parent) ? outward(top.parent) : undefined;
  const value = awaited ?? top;
  const at = value.parent;
  const throws = kind === "throws" || kind === "throws-response";

  if ((ts.isReturnStatement(at) && at.expression === value) || (ts.isArrowFunction(at) && at.body === value)) {
    if (throws) return awaited ? unlessCaught(awaited, fn, kind) : "thrown";
    return kind === "ok" ? null : kind;
  }
  if (throws) return awaited ? unlessCaught(awaited, fn, kind) : null;
  if (!awaited) return null;

  if (ts.isVariableDeclaration(at) && at.initializer === value && ts.isIdentifier(at.name)) {
    const name = at.name.text;
    const stmt = at.parent.parent;
    if (!ts.isVariableStatement(stmt) || !ts.isBlock(stmt.parent)) return null;
    const next = stmt.parent.statements[stmt.parent.statements.indexOf(stmt) + 1];
    if (!next || !ts.isIfStatement(next) || !refusedWhen(kind, name, next.expression)) return null;
    const exit = onlyStatement(next.thenStatement);
    return exit ? passedOn(exit, (e) => refusalIn(kind, name, e)) : null;
  }

  if (kind === "response" && ts.isIfStatement(at) && at.expression === value) {
    const exit = onlyStatement(at.thenStatement);
    if (exit && ts.isThrowStatement(exit)) return "thrown";
    if (exit && ts.isReturnStatement(exit)) return "ended";
  }
  return null;
}

const SHORT_CIRCUIT = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

const returnsIn = (n: ts.Node): ts.ReturnStatement[] =>
  ts.isReturnStatement(n) ? [n] : ts.isFunctionLike(n) ? [] : n.getChildren().flatMap(returnsIn);

const WRITE_VERBS = new Set(["insert", "update", "upsert", "delete", "rpc"]);
const PARSE = new Set(["json", "formData", "text"]);
const PARAMS = new Set(["params", "searchParams"]);
const SETTLE = new Set(["catch", "finally"]);

const nameOf = (e: ts.Expression): string | undefined => {
  const x = inner(e);
  return ts.isIdentifier(x) ? x.text : ts.isPropertyAccessExpression(x) ? x.name.text : undefined;
};

const chainOf = (e: ts.Expression): string[] => {
  const x = inner(e);
  if (ts.isCallExpression(x) || ts.isElementAccessExpression(x)) return chainOf(x.expression);
  if (ts.isPropertyAccessExpression(x)) return [x.name.text, ...chainOf(x.expression)];
  return [];
};

const settled = (e: ts.Expression): ts.Expression => {
  const x = inner(e);
  if (!ts.isCallExpression(x)) return x;
  const callee = inner(x.expression);
  const on = ts.isPropertyAccessExpression(callee) && SETTLE.has(callee.name.text) ? inner(callee.expression) : undefined;
  return on && ts.isCallExpression(on) ? settled(on) : x;
};

const mayWrite = (awaited: ts.AwaitExpression): boolean => {
  const x = settled(awaited.expression);
  if (!ts.isCallExpression(x)) return !PARAMS.has(nameOf(x) ?? "");
  const name = nameOf(x.expression) ?? "";
  if (GUARD_KIND[name] || PARSE.has(name) || /^(get|load)[A-Z]/.test(name)) return false;
  const chain = chainOf(x);
  return !(chain.includes("select") && !chain.some((n) => WRITE_VERBS.has(n)));
};

export function firstWrite(call: ts.Node, fn: ts.FunctionLikeDeclaration): ts.AwaitExpression | undefined {
  let found: ts.AwaitExpression | undefined;
  const visit = (n: ts.Node) => {
    if (found || ts.isFunctionLike(n) || n.getStart() >= call.getStart()) return;
    if (ts.isAwaitExpression(n) && n.end <= call.getStart() && mayWrite(n)) found = n;
    else ts.forEachChild(n, visit);
  };
  if (fn.body) ts.forEachChild(fn.body, visit);
  return found;
}

export function onEveryPath(call: ts.Node, fn: ts.FunctionLikeDeclaration): boolean {
  for (let child: ts.Node = call, a = call.parent; a !== fn; child = a, a = a.parent) {
    if (!a || ts.isFunctionLike(a) || ts.isIterationStatement(a, false) || ts.isCatchClause(a)) return false;
    if (ts.isIfStatement(a) && child !== a.expression) return false;
    if (ts.isSwitchStatement(a) && child !== a.expression) return false;
    if (ts.isConditionalExpression(a) && child !== a.condition) return false;
    if (ts.isBinaryExpression(a) && SHORT_CIRCUIT.has(a.operatorToken.kind) && child === a.right) return false;
    if (ts.isCallExpression(a) && a.questionDotToken) return false;
  }
  return true;
}

export const returnsBefore = (call: ts.Node, fn: ts.FunctionLikeDeclaration): boolean =>
  !!fn.body && returnsIn(fn.body).some((r) => r.end <= call.getStart());
