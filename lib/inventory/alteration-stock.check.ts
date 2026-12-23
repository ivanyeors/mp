import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_POUCHES_PER_PIECE,
  alterationBaseId,
  basePouchesFor,
  conversionPlan,
  drawOnBases,
  madeWhenUsedRows,
  stockInOrder,
  stockInRows,
  type StockInLine,
  type StockItem,
} from "./alteration-stock";

assert.equal(BASE_POUCHES_PER_PIECE, 1, "the owner fixed it at one base pouch per altered piece (2026-12-20)");

type Row = { item_id: number; quantity_signed: number; reason: string; metadata?: Record<string, unknown> };

const BASE: StockItem = { id: 67, category: "filling", alteration_of_item_id: null };
const FOLD: StockItem = { id: 73, category: "filling", alteration_of_item_id: 67 };
const CORNER: StockItem = { id: 72, category: "filling", alteration_of_item_id: 67 };
const COVER: StockItem = { id: 9, category: "cover", alteration_of_item_id: 67 };
const ALTERATIONS = [FOLD, CORNER];
const ITEMS = new Map([BASE, FOLD, CORNER, COVER].map((i) => [i.id, i]));
const baseOf = (itemId: number) => alterationBaseId(ITEMS.get(itemId)!);

const onHandIn = (rows: readonly Row[], itemId: number) =>
  rows.reduce((sum, r) => (r.item_id === itemId ? sum + r.quantity_signed : sum), 0);
const pouches = (rows: readonly Row[]) => [BASE, FOLD, CORNER].reduce((sum, i) => sum + onHandIn(rows, i.id), 0);

type Counters = { received: number; sold: number; converted: Map<number, number> };
type Op =
  | { kind: "stock in"; item: StockItem; n: number }
  | { kind: "sale"; uses: ReadonlyArray<{ item: StockItem; n: number }> }
  | { kind: "return"; item: StockItem; n: number };

function apply(rows: Row[], op: Op): { rows: Row[]; refused: boolean } {
  if (op.kind === "sale") {
    const needs = new Map(op.uses.map((u) => [u.item.id, u.n]));
    const { made } = drawOnBases(needs, (id) => onHandIn(rows, id), baseOf);
    const sold = op.uses.map((u) => ({ item_id: u.item.id, quantity_signed: -u.n, reason: "sale" }));
    return { rows: [...rows, ...sold, ...madeWhenUsedRows(made, { order_id: "an-order" })], refused: false };
  }
  if (op.kind === "return") return { rows: [...rows, { item_id: op.item.id, quantity_signed: op.n, reason: "receive" }], refused: false };
  try {
    return { rows: [...rows, ...stockInRows(op.item, op.n, onHandIn(rows, BASE.id))], refused: false };
  } catch {
    return { rows, refused: true };
  }
}

function checkSale(before: Row[], after: Row[], uses: ReadonlyArray<{ item: StockItem; n: number }>, model: Counters, path: string) {
  const added = after.slice(before.length);
  let madeInAll = 0;
  for (const { item, n } of uses) {
    const own = onHandIn(before, item.id);
    const sold = added.filter((r) => r.item_id === item.id && r.reason === "sale");
    assert.deepEqual(sold.map((r) => r.quantity_signed), [-n], `${path}: the sale row must stay on ${item.id}, for all ${n}`);
    if (item.id === BASE.id) {
      model.sold += n;
      continue;
    }
    const made = Math.min(n, Math.max(0, -(own - n)));
    const pair = added.filter((r) => r.reason === "assemble" && (r.item_id === item.id || r.metadata?.converted_to_item_id === item.id));
    assert.deepEqual(
      pair.map((r) => [r.item_id, r.quantity_signed, r.metadata?.made_when_used]),
      made === 0 ? [] : [[item.id, made, true], [BASE.id, -made, true]],
      `${path}: with ${own} of ${item.id} on hand, ${made} should be made from the base`,
    );
    assert.equal(onHandIn(after, item.id), own < 0 ? own : Math.max(0, own - n), `${path}: ${item.id} did not use its own count first`);
    if (made > 0) model.converted.set(item.id, (model.converted.get(item.id) ?? 0) + made);
    madeInAll += made;
  }
  const baseSold = uses.reduce((sum, u) => (u.item.id === BASE.id ? sum + u.n : sum), 0);
  assert.equal(onHandIn(after, BASE.id), onHandIn(before, BASE.id) - baseSold - madeInAll, `${path}: the base did not give one pouch per piece made`);
}

function checkStep(before: Row[], after: Row[], op: Op, refused: boolean, model: Counters, path: string) {
  const added = after.slice(before.length);
  const baseBefore = onHandIn(before, BASE.id);
  const converts = op.kind === "stock in" && op.item.category === "filling" && op.item.alteration_of_item_id !== null;

  if (op.kind === "sale") {
    assert.equal(refused, false, `${path}: a sale was refused`);
    checkSale(before, after, op.uses, model, path);
  } else if (converts) {
    assert.equal(refused, op.n > baseBefore, `${path}: refused a conversion the base could cover, or allowed one it could not`);
    if (refused) {
      assert.deepEqual(added, [], `${path}: a refused conversion wrote rows`);
    } else {
      assert.equal(added.length, 2, `${path}: a conversion is exactly one pair of rows`);
      assert.equal(added[0]!.quantity_signed + added[1]!.quantity_signed, 0, `${path}: a conversion created or lost pouches`);
      assert.equal(onHandIn(after, BASE.id), baseBefore - op.n, `${path}: the base did not drop by one per piece`);
      assert.ok(onHandIn(after, BASE.id) >= 0, `${path}: a conversion took the base below zero`);
      model.converted.set(op.item.id, (model.converted.get(op.item.id) ?? 0) + op.n);
    }
  } else {
    assert.equal(refused, false, `${path}: ${op.kind} was refused`);
    for (const r of added) assert.notEqual(r.reason, "assemble", `${path}: ${op.kind} converted stock`);
    if (op.item.id !== BASE.id) assert.equal(onHandIn(after, BASE.id), baseBefore, `${path}: ${op.kind} of ${op.item.id} moved the base`);
    if (op.kind === "stock in" && op.item.id === BASE.id) model.received += op.n;
  }

  const delta = pouches(after) - pouches(before);
  const expected =
    op.kind === "sale" ? -op.uses.reduce((sum, u) => sum + u.n, 0) : converts || op.item.id === COVER.id ? 0 : op.n;
  assert.equal(delta, expected, `${path}: pouches across base and alterations changed by ${delta}, expected ${expected}`);

  const assembled = after.filter((r) => r.reason === "assemble");
  assert.equal(assembled.reduce((s, r) => s + r.quantity_signed, 0), 0, `${path}: conversions do not net to zero`);
  for (const alt of ALTERATIONS) {
    const intoAlt = assembled.filter((r) => r.item_id === alt.id).reduce((s, r) => s + r.quantity_signed, 0);
    const outOfBase = assembled
      .filter((r) => r.item_id === BASE.id && r.metadata?.converted_to_item_id === alt.id)
      .reduce((s, r) => s - r.quantity_signed, 0);
    assert.equal(intoAlt, outOfBase, `${path}: ${alt.id} gained ${intoAlt} but the base gave it ${outOfBase}`);
    assert.equal(intoAlt, model.converted.get(alt.id) ?? 0, `${path}: ledger and model disagree on ${alt.id}`);
  }
  const convertedTotal = [...model.converted.values()].reduce((s, n) => s + n, 0);
  assert.equal(onHandIn(after, BASE.id), model.received - model.sold - convertedTotal, `${path}: base is not received − sold − converted`);
}

const QUANTITIES = [1, 2, 3];
const OPS: Op[] = [
  ...QUANTITIES.map((n): Op => ({ kind: "stock in", item: BASE, n })),
  ...QUANTITIES.map((n): Op => ({ kind: "stock in", item: FOLD, n })),
  ...QUANTITIES.map((n): Op => ({ kind: "stock in", item: CORNER, n })),
  ...QUANTITIES.map((n): Op => ({ kind: "sale", uses: [{ item: FOLD, n }] })),
  ...QUANTITIES.map((n): Op => ({ kind: "sale", uses: [{ item: BASE, n }] })),
  { kind: "sale", uses: [{ item: BASE, n: 1 }, { item: FOLD, n: 2 }, { item: CORNER, n: 2 }] },
  { kind: "return", item: FOLD, n: 1 },
  { kind: "stock in", item: COVER, n: 1 },
];
const DEPTH = 4;
let steps = 0;

function explore(rows: Row[], model: Counters, depth: number, path: string) {
  if (depth === DEPTH) return;
  for (const op of OPS) {
    const next: Counters = { ...model, converted: new Map(model.converted) };
    const { rows: after, refused } = apply(rows, op);
    const what = op.kind === "sale" ? op.uses : [op];
    const here = `${path} → ${op.kind} ${what.map((u) => `${u.n} of ${u.item.id}`).join(" + ")}`;
    checkStep(rows, after, op, refused, next, here);
    steps += 1;
    explore(after, next, depth + 1, here);
  }
}

for (const start of [0, 1, 2, 3]) {
  const rows = start > 0 ? stockInRows(BASE, start, 0) : [];
  explore(rows, { received: start, sold: 0, converted: new Map() }, 0, `base ${start}`);
}
const soldBeforeThis: Row = { item_id: FOLD.id, quantity_signed: -2, reason: "sale" };
explore([...stockInRows(BASE, 2, 0), soldBeforeThis], { received: 2, sold: 0, converted: new Map() }, 0, "base 2, fold already at -2");

function runsOut(needs: ReadonlyMap<number, number>, stock: ReadonlyMap<number, number>): boolean {
  const left = new Map(stock);
  for (const [id, need] of needs) {
    for (let i = 0; i < need; i++) {
      const from = left.get(id)! > 0 ? id : baseOf(id);
      if (from === null || left.get(from)! <= 0) return true;
      left.set(from, left.get(from)! - 1);
    }
  }
  return false;
}
let builds = 0;
for (let base = -1; base <= 5; base++) {
  for (const fold of [-4, 0, 1, 2]) {
    for (const corner of [0, 1]) {
      for (const needBase of [0, 1, 3]) {
        for (const needFold of [0, 1, 2, 3]) {
          for (const needCorner of [0, 1, 2]) {
            const stock = new Map([[BASE.id, base], [FOLD.id, fold], [CORNER.id, corner]]);
            const needs = new Map([[BASE.id, needBase], [FOLD.id, needFold], [CORNER.id, needCorner]]);
            const { onShelf } = drawOnBases(needs, (id) => stock.get(id)!, baseOf);
            const short = [...onShelf].filter(([id, quantity]) => quantity > stock.get(id)!).map(([id]) => id);
            const label = `stock ${[...stock.values()]}, needs ${[...needs.values()]}`;
            assert.deepEqual(short, runsOut(needs, stock) ? [BASE.id] : [], `${label}: wrong shortage`);
            builds += 1;
          }
        }
      }
    }
  }
}

let plans = 0;
for (let onHand = -2; onHand <= 5; onHand++) {
  for (const received of [0, 1, 3]) {
    for (const fold of [0, 1, 2, 4]) {
      for (const corner of [0, 1, 3]) {
        const lines: StockInLine[] = [
          { item: FOLD, quantity: fold },
          { item: BASE, quantity: received },
          { item: CORNER, quantity: corner },
        ].filter((l) => l.quantity > 0);
        const plan = conversionPlan(lines, (id) => (id === BASE.id ? onHand : 0)).get(BASE.id);
        let rows: Row[] = onHand === 0 ? [] : [{ item_id: BASE.id, quantity_signed: onHand, reason: "receive" }];
        let refusedAny = false;
        for (const line of stockInOrder(lines)) {
          try {
            rows = [...rows, ...stockInRows(line.item, line.quantity, onHandIn(rows, BASE.id))];
          } catch {
            refusedAny = true;
          }
        }
        const label = `on hand ${onHand}, receiving ${received}, fold ${fold}, corner ${corner}`;
        if (fold + corner === 0) {
          assert.equal(plan, undefined, `${label}: planned a conversion with nothing to convert`);
          continue;
        }
        assert.equal(plan!.short, refusedAny, `${label}: the drawer and the server disagree on whether it fits`);
        if (!refusedAny) assert.equal(onHandIn(rows, BASE.id), plan!.after, `${label}: the drawer showed a different base after`);
        plans += 1;
      }
    }
  }
}

for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
  assert.throws(() => basePouchesFor(bad), /whole number of pieces/, `basePouchesFor(${bad}) did not refuse`);
  assert.throws(() => stockInRows(FOLD, bad, 10), /whole number of pieces/, `stockInRows(${bad}) did not refuse`);
  assert.throws(() => stockInRows(BASE, bad, 10), /whole number of pieces/, `a plain stock in of ${bad} was allowed`);
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "__tests__" || name.startsWith(".")) return [];
    if (statSync(path).isDirectory()) return filesUnder(path);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|check)\.tsx?$/.test(name) ? [path] : [];
  });
}
const root = process.cwd();
const HERE = join("lib", "inventory", "alteration-stock.ts");
const STOCK_IN = join("app", "[lang]", "settings", "inventory", "actions.ts");

const MAY_CONVERT = [STOCK_IN];
const MAY_CONVERT_IN_SQL = ["deduct_order_stock"];

const WRITES_CONVERSION = /\b(?:stockInRows|madeWhenUsedRows)\(|\breason["']?\s*:\s*["'`]assemble["'`]/;
const converters = [...filesUnder(join(root, "app")), ...filesUnder(join(root, "lib"))]
  .filter((f) => WRITES_CONVERSION.test(readFileSync(f, "utf8")))
  .map((f) => f.slice(root.length + 1))
  .filter((f) => f !== HERE);
assert.deepEqual(converters.sort(), [...MAY_CONVERT].sort(), "the list of files that write a conversion changed: a return, restock or refund that converts would move the base twice");

const MIGRATIONS = join(root, "supabase", "migrations");
for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql"))) {
  const sql = readFileSync(join(MIGRATIONS, file), "utf8").replace(/--.*$/gm, "");
  const [outside, ...functions] = `\n${sql}`.split(/(?=create\s+(?:or\s+replace\s+)?function\s)/i);
  assert.doesNotMatch(outside!.replace(/check\s*\(reason in \([^)]*\)\)/gi, ""), /'assemble'/i, `${file}: writes a conversion outside a function`);
  for (const fn of functions.filter((f) => /'assemble'/i.test(f))) {
    const name = /function\s+(?:public\.)?"?(\w+)/i.exec(fn)?.[1] ?? "?";
    assert.ok(MAY_CONVERT_IN_SQL.includes(name), `${file}: ${name} may not write a conversion`);
  }
}

const actions = readFileSync(join(root, STOCK_IN), "utf8");
assert.match(actions, /\.insert\(stockInRows\(/, "a conversion's two rows must go in one insert, so neither lands alone");

console.log(
  `alteration-stock: ok (${steps} stock moves over every sequence of ${DEPTH}, ${builds} builds, ${plans} drawer plans)`,
);
