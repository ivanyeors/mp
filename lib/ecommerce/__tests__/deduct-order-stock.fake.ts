type Row = Record<string, unknown>;
type Answer = { data: unknown; error: { message: string } | null };

export function fakeDeductOrderStock(tables: Record<string, Row[]>, args: Row): Answer {
  const orderId = args.p_order_id as string;
  const rows = args.p_rows as Array<{ item_id: number; quantity_signed: number; metadata?: Row }>;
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
  for (const r of rows) {
    ledger.push({
      id: `inventory_transactions-${ledger.length + 1}`,
      item_id: r.item_id,
      quantity_signed: r.quantity_signed,
      reason: "sale",
      metadata: { ...r.metadata, order_id: orderId },
      created_at: new Date().toISOString(),
    });
  }
  for (const m of manual) {
    const variant = (tables.product_variants ?? []).find((v) => v.id === m.variant_id);
    if (variant) variant.stock_quantity = Math.max(0, Number(variant.stock_quantity ?? 0) - m.quantity);
  }
  return { data: "deducted", error: null };
}
