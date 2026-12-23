import assert from "node:assert/strict";
import { alterationBaseId, drawOnBases, madeWhenUsedRows, type StockItem } from "@/lib/inventory/alteration-stock";
import { psqlJson, runPsql, sqlJsonLiteral, sqlLiteral } from "@/lib/crm/__tests__/sql-check";

const url = process.env.STOCK_CHECK_DATABASE_URL;
assert.ok(url, "run ./scripts/check-deduct-order-stock-sql.sh, which starts a throwaway Postgres and sets STOCK_CHECK_DATABASE_URL");

type Line = { item_id: number; quantity_signed: number };
type Case = { orderId: string; items: StockItem[]; onHand: Map<number, number>; sale: Line[] };

const cases: Case[] = [];
function add(make: (id: number) => { items: StockItem[]; onHand: Array<[number, number]>; uses: Array<[number, number]> }) {
  const n = cases.length;
  const { items, onHand, uses } = make(2_000_000 + n * 10);
  const sale = uses.filter(([, quantity]) => quantity > 0).map(([item_id, quantity]) => ({ item_id, quantity_signed: -quantity }));
  cases.push({ orderId: `de0a0000-0000-4000-8000-${String(n).padStart(12, "0")}`, items, onHand: new Map(onHand), sale });
}

const item = (id: number, alteration_of_item_id: number | null = null, category = "filling"): StockItem => ({ id, category, alteration_of_item_id });

for (const base of [-1, 0, 3])
  for (const fold of [-4, 0, 1, 2])
    for (const corner of [0, 1])
      for (const useBase of [0, 1])
        for (const useFold of [0, 1, 2, 3])
          for (const foldAgain of [0, 1])
            for (const useCorner of [0, 2])
              add((id) => ({
                items: [item(id), item(id + 1, id), item(id + 2, id), item(id + 3, id, "cover")],
                onHand: [[id, base], [id + 1, fold], [id + 2, corner]],
                uses: [[id + 3, 1], [id + 2, useCorner], [id + 1, useFold], [id, useBase], [id + 1, foldAgain]],
              }));

for (const [first, second, third] of [[0, 1, 2], [2, 1, 0], [1, 0, 2]] as const)
  for (const middle of [0, 1, 3])
    for (const use of [0, 1, 2])
      add((id) => ({
        items: [item(id + first), item(id + second, id + first), item(id + third, id + second)],
        onHand: [[id + first, 5], [id + second, middle], [id + third, 0]],
        uses: [[id + third, 2], [id + second, use]],
      }));

function expected({ orderId, items, onHand, sale }: Case) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const needs = new Map<number, number>();
  for (const l of sale) needs.set(l.item_id, (needs.get(l.item_id) ?? 0) - l.quantity_signed);
  const { made } = drawOnBases(needs, (id) => onHand.get(id) ?? 0, (id) => alterationBaseId(byId.get(id)!));
  return [
    ...sale.map((l) => ({ ...l, reason: "sale", metadata: { order_id: orderId } })),
    ...madeWhenUsedRows(made, { order_id: orderId }),
  ];
}

const items = cases.flatMap((c) => c.items);
const stock = cases.flatMap((c) => [...c.onHand].filter(([, quantity]) => quantity !== 0));
const results = runPsql(
  url,
  `begin;
insert into public.items (id, name, category) values ${items.map((i) => `(${i.id}, 'DC-${i.id}', ${sqlLiteral(i.category)})`).join(", ")};
update public.items i set alteration_of_item_id = v.base
  from (values ${items.filter((i) => i.alteration_of_item_id !== null).map((i) => `(${i.id}, ${i.alteration_of_item_id})`).join(", ")}) v(id, base)
 where i.id = v.id;
insert into public.inventory_transactions (item_id, quantity_signed, reason)
  values ${stock.map(([id, quantity]) => `(${id}, ${quantity}, 'adjustment')`).join(", ")};
insert into public.orders (id, order_number, email, status, subtotal, total, shipping_address)
  values ${cases.map((c, n) => `(${sqlLiteral(c.orderId)}, 'DC-R${n}', 'r${n}@example.com', 'confirmed', 1, 1, '{}')`).join(", ")};
set local role service_role;
${cases.map((c) => `select public.deduct_order_stock(${sqlLiteral(c.orderId)}, ${sqlJsonLiteral(c.sale)});`).join("\n")}
select '@@wrote@@'::text || jsonb_object_agg(order_id, rows) from (
  select metadata->>'order_id' as order_id,
         jsonb_agg(jsonb_build_object('item_id', item_id, 'quantity_signed', quantity_signed, 'reason', reason, 'metadata', metadata)) as rows
    from public.inventory_transactions where metadata->>'order_id' like 'de0a0000-%' group by 1
) w;
rollback;
`,
);
const wrote = psqlJson<Record<string, unknown[]>>(results, "wrote");

const sorted = (rows: unknown[]) =>
  rows
    .map((r) => JSON.stringify(r, ["item_id", "quantity_signed", "reason", "metadata", "order_id", "made_when_used", "converted_from_item_id", "converted_to_item_id"]))
    .sort();
let conversions = 0;
for (const c of cases) {
  const want = expected(c);
  const label = `items ${c.items.map((i) => `${i.id}<-${i.alteration_of_item_id}`)}, on hand ${[...c.onHand.values()]}, sale ${JSON.stringify(c.sale)}`;
  assert.deepEqual(sorted(wrote[c.orderId] ?? []), sorted(want), `${label}: the SQL and drawOnBases disagree`);
  conversions += want.filter((r) => r.reason === "assemble").length / 2;
}
assert.ok(conversions > 300, `only ${conversions} conversions: the grid no longer tests the rule`);
console.log(`agrees with drawOnBases: ok (${cases.length} sales, ${conversions} conversions)`);
