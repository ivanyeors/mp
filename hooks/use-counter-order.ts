"use client";

import { useEffect, useState } from "react";

import type { CounterOrder } from "@/lib/configurator/counter-pay";

export const COUNTER_ORDER_POLL_MS = 4000;

const settled = (order: CounterOrder | null) => Boolean(order && (order.paid_at || order.status === "cancelled"));

export function useCounterOrder(orderId: string | null): CounterOrder | null {
  const [seen, setSeen] = useState<{ id: string; order: CounterOrder } | null>(null);
  const order = orderId != null && seen?.id === orderId ? seen.order : null;
  const done = settled(order);

  useEffect(() => {
    if (!orderId || done) return;
    let live = true;
    const check = async () => {
      try {
        const res = await fetch(`/api/shop/orders/${encodeURIComponent(orderId)}`, { cache: "no-store" });
        const body = await res.json().catch(() => null);
        const row = body?.row;
        if (!live || !res.ok || !row) return;
        setSeen({
          id: orderId,
          order: {
            status: String(row.status ?? ""),
            paid_at: typeof row.paid_at === "string" ? row.paid_at : null,
            hand_over_on_payment: row.hand_over_on_payment === true,
            shipping_address: row.shipping_address ?? null,
            total: row.total == null ? null : Number(row.total),
            currency: typeof row.currency === "string" ? row.currency : null,
            points_spent: Number(row.points_spent ?? 0),
          },
        });
      } catch {}
    };
    void check();
    const timer = window.setInterval(() => void check(), COUNTER_ORDER_POLL_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [orderId, done]);

  return order;
}
