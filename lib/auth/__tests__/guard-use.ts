import ts from "typescript";

export type GuardKind = "throws" | "returns";

export const GUARD_KIND: Readonly<Record<string, GuardKind>> = {
  requireAdmin: "returns",
  requireAnyAdmin: "returns",
  requireBearerOrAdmin: "returns",
  requireResultAccess: "returns",
  requireAdminContext: "throws",
  assertAdmin: "throws",
  assertAnyAdmin: "throws",
};

export type RefusalLeaves = "thrown" | "returned";

export const kindOf = (leaves: RefusalLeaves): GuardKind => (leaves === "thrown" ? "throws" : "returns");

const enclosingFunction = (n: ts.Node): ts.Node | undefined => {
  for (let a = n.parent; a; a = a.parent) if (ts.isFunctionLike(a)) return a;
  return undefined;
};

const outward = (n: ts.Node): ts.Node => {
  let x = n;
  while (
    ts.isParenthesizedExpression(x.parent) ||
    ts.isAsExpression(x.parent) ||
    ts.isSatisfiesExpression(x.parent) ||
    ts.isNonNullExpression(x.parent)
  ) {
    x = x.parent;
  }
  return x;
};

const mentions = (n: ts.Node, name: string): boolean =>
  (ts.isIdentifier(n) && n.text === name) || !!ts.forEachChild(n, (c) => mentions(c, name) || undefined);

const exitOf = (s: ts.Statement): ts.ReturnStatement | ts.ThrowStatement | undefined => {
  if (ts.isReturnStatement(s) || ts.isThrowStatement(s)) return s;
  if (ts.isBlock(s) && s.statements.length > 0) return exitOf(s.statements[s.statements.length - 1]);
  return undefined;
};

const leavesBy = (exit: ts.ReturnStatement | ts.ThrowStatement): RefusalLeaves =>
  ts.isThrowStatement(exit) ? "thrown" : "returned";

const hasReturn = (n: ts.Node): boolean =>
  ts.isReturnStatement(n) || (!ts.isFunctionLike(n) && !!ts.forEachChild(n, (c) => hasReturn(c) || undefined));

function unlessCaught(awaited: ts.Node, fn: ts.Node): RefusalLeaves | null {
  for (let a: ts.Node = awaited; a !== fn && a.parent; a = a.parent) {
    const t = a.parent;
    if (!ts.isTryStatement(t) || t.tryBlock !== a || !t.catchClause) continue;
    const exit = exitOf(t.catchClause.block);
    if (!exit) return null;
    if (hasReturn(t.catchClause.block)) return "returned";
    return unlessCaught(t, fn);
  }
  return "thrown";
}

export function refusalLeaves(call: ts.CallExpression, kind: GuardKind, fn: ts.Node): RefusalLeaves | null {
  if (enclosingFunction(call) !== fn) return null;
  const top = outward(call);
  const awaited = ts.isAwaitExpression(top.parent) ? outward(top.parent) : undefined;
  const value = awaited ?? top;
  const at = value.parent;

  if ((ts.isReturnStatement(at) && at.expression === value) || (ts.isArrowFunction(at) && at.body === value)) {
    if (kind === "returns") return "returned";
    return awaited ? unlessCaught(awaited, fn) : "thrown";
  }
  if (kind === "throws") return awaited ? unlessCaught(awaited, fn) : null;
  if (!awaited) return null;

  if (ts.isVariableDeclaration(at) && at.initializer === value && ts.isIdentifier(at.name)) {
    const name = at.name.text;
    const stmt = at.parent.parent;
    if (!ts.isVariableStatement(stmt) || !ts.isBlock(stmt.parent)) return null;
    const next = stmt.parent.statements[stmt.parent.statements.indexOf(stmt) + 1];
    if (!next || !ts.isIfStatement(next) || !mentions(next.expression, name)) return null;
    const exit = exitOf(next.thenStatement);
    return exit?.expression && mentions(exit.expression, name) ? leavesBy(exit) : null;
  }

  let test: ts.Node = value;
  while (ts.isBinaryExpression(test.parent) && test.parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
    test = outward(test.parent);
  }
  if (ts.isIfStatement(test.parent) && test.parent.expression === test) {
    const exit = exitOf(test.parent.thenStatement);
    return exit ? leavesBy(exit) : null;
  }
  return null;
}
