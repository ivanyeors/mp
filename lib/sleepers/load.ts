import type { SupabaseClient } from "@supabase/supabase-js";

import type { Sleeper } from "@/lib/customer-pillow/people";
import { askedUnits, type AnswerRow, type AskedUnit, type HeldLine, type NamedProduct } from "./units";

export type AskedOrder = { id: string; orderNumber: string; paidAt: string };

export type CustomerUnits = { units: AskedUnit[]; sleepers: Sleeper[]; orders: AskedOrder[] };

export async function loadSleepers(admin: SupabaseClient, customerId: string): Promise<Sleeper[]> {
  const { data, error } = await admin
    .from("customer_sleepers")
    .select("id, name, created_at")
    .eq("customer_id", customerId)
    .order("created_at");
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; name: string }[]).map((s) => ({ id: String(s.id), name: String(s.name) }));
}

export async function loadCustomerUnits(
  admin: SupabaseClient,
  customerId: string,
  orderId?: string,
): Promise<CustomerUnits> {
  let lineQuery = admin
    .from("customer_purchase_lines")
    .select("order_id, order_item_id, paid_at, product_type")
    .eq("customer_id", customerId)
    .in("product_type", ["pillow", "bolster"]);
  if (orderId) lineQuery = lineQuery.eq("order_id", orderId);
  const [linesRes, sleepers] = await Promise.all([lineQuery, loadSleepers(admin, customerId)]);
  if (linesRes.error) throw new Error(linesRes.error.message);
  const lines = (linesRes.data ?? []) as { order_id: string; order_item_id: string; paid_at: string; product_type: NamedProduct }[];
  if (!lines.length) return { units: [], sleepers, orders: [] };

  const itemIds = [...new Set(lines.map((l) => String(l.order_item_id)))];
  const orderIds = [...new Set(lines.map((l) => String(l.order_id)))];
  const [itemsRes, ordersRes, answersRes] = await Promise.all([
    admin.from("order_items").select("id, product_title, quantity, returned_quantity").in("id", itemIds),
    admin.from("orders").select("id, order_number, paid_at").in("id", orderIds),
    admin
      .from("order_item_sleepers")
      .select("order_item_id, unit, sleeper_id, answered_by, removed_at, points_ledger_id")
      .in("order_item_id", itemIds),
  ]);
  if (itemsRes.error) throw new Error(itemsRes.error.message);
  if (ordersRes.error) throw new Error(ordersRes.error.message);
  if (answersRes.error) throw new Error(answersRes.error.message);

  const items = new Map(
    ((itemsRes.data ?? []) as { id: string; product_title: string | null; quantity: number; returned_quantity: number | null }[]).map(
      (i) => [String(i.id), i],
    ),
  );
  const held: HeldLine[] = lines.flatMap((l) => {
    const item = items.get(String(l.order_item_id));
    if (!item) return [];
    return [
      {
        orderId: String(l.order_id),
        orderItemId: String(l.order_item_id),
        productType: l.product_type,
        title: item.product_title ?? (l.product_type === "bolster" ? "Mbolster" : "Mpillow"),
        quantity: item.quantity,
        returnedQuantity: item.returned_quantity,
      },
    ];
  });
  const orders = ((ordersRes.data ?? []) as { id: string; order_number: string | null; paid_at: string | null }[]).flatMap((o) =>
    o.order_number && o.paid_at ? [{ id: String(o.id), orderNumber: String(o.order_number), paidAt: String(o.paid_at) }] : [],
  );
  return { units: askedUnits(held, (answersRes.data ?? []) as AnswerRow[], sleepers), sleepers, orders };
}
