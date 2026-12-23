import { alterationBaseId, drawOnBases, madeWhenUsedRows, type StockItem } from "@/lib/inventory/alteration-stock";

type Row = Record<string, unknown>;
type Answer = { data: unknown; error: { message: string } | null };

type SaleRow = { item_id: number; quantity_signed: number; metadata?: Row };

function madeForSale(tables: Record<string, Row[]>, rows: readonly SaleRow[]) {
  const itemOf = (id: unknown) => (tables.items ?? []).find((i) => Number(i.id) === Number(id));
  const baseOf = (itemId: number) => {
    const item = itemOf(itemId);
    const baseId = item ? alterationBaseId(item as StockItem) : null;
    return baseId !== null && itemOf(baseId) ? baseId : null;
  };
  const onHand = (itemId: number) =>
    (tables.inventory_transactions ?? []).reduce(
      (sum, t) => (Number(t.item_id) === itemId ? sum + Number(t.quantity_signed) : sum),
      0,
    );
  const needs = new Map<number, number>();
  for (const r of rows) needs.set(Number(r.item_id), (needs.get(Number(r.item_id)) ?? 0) - r.quantity_signed);
  return drawOnBases(needs, onHand, baseOf).made.sort((a, b) => a.itemId - b.itemId);
}

export function fakeDeductOrderStock(tables: Record<string, Row[]>, args: Row): Answer {
  const orderId = args.p_order_id as string;
  const rows = args.p_rows as SaleRow[];
  const manual = args.p_manual as Array<{ variant_id: string; quantity: number }>;

  const order = (tables.orders ?? []).find((o) => o.id === orderId);
  if (!order) return { data: null, error: { message: `Order ${orderId} not found` } };
  if (order.inventory_deducted_at) return { data: "already_deducted", error: null };

  const ledger = (tables.inventory_transactions ??= []);
  const sold = ledger.some((t) => t.reason === "sale" && (t.metadata as Row | undefined)?.order_id === orderId);
  if (!sold && rows.some((r) => !r.quantity_signed)) {
    return { data: null, error: { message: "inventory_transactions_quantity_signed_check" } };
  }

  order.inventory_deducted_at = new Date().toISOString();
  if (sold) return { data: "already_deducted", error: null };
  const made = madeWhenUsedRows(madeForSale(tables, rows), { order_id: orderId });
  const sales = rows.map((r) => ({ ...r, reason: "sale", metadata: { ...r.metadata, order_id: orderId } }));
  for (const { item_id, quantity_signed, reason, metadata } of [...sales, ...made]) {
    ledger.push({
      id: `inventory_transactions-${ledger.length + 1}`,
      item_id,
      quantity_signed,
      reason,
      metadata,
      created_at: new Date().toISOString(),
    });
  }
  for (const m of manual) {
    const variant = (tables.product_variants ?? []).find((v) => v.id === m.variant_id);
    if (variant) variant.stock_quantity = Math.max(0, Number(variant.stock_quantity ?? 0) - m.quantity);
  }
  return { data: "deducted", error: null };
}
