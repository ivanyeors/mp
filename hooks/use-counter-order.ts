"use client";

import type { CounterOrder } from "@/lib/configurator/counter-pay";
import { useOrderPaymentWatch, type OrderRow } from "./use-order-payment-watch";

const paidAt = (row: OrderRow) => (typeof row.paid_at === "string" ? row.paid_at : null);

const settled = (row: OrderRow) => Boolean(paidAt(row)) || String(row.status ?? "") === "cancelled";

function toCounterOrder(row: OrderRow): CounterOrder {
  return {
    status: String(row.status ?? ""),
    paid_at: paidAt(row),
    hand_over_on_payment: row.hand_over_on_payment === true,
    shipping_address: (row.shipping_address ?? null) as CounterOrder["shipping_address"],
    total: row.total == null ? null : Number(row.total),
    currency: typeof row.currency === "string" ? row.currency : null,
    points_spent: Number(row.points_spent ?? 0),
  };
}

export function useCounterOrder(orderId: string | null): CounterOrder | null {
  const { row } = useOrderPaymentWatch(orderId, settled);
  return row ? toCounterOrder(row) : null;
}
