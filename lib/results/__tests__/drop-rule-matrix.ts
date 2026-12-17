import type { DropRowFacts } from "@/lib/results/drop-reason";

const STATUSES = [null, "held", "assigned", "accepted", "captured", "awaiting_payment", "declined", "expired", "cancelled"];
const ODD_STATUSES = ["", "pending", "draft"];
const SOURCES = [null, "manual", "online_purchase", "staff_assisted", "online_customization"];

export function dropRuleMatrix(now: Date): DropRowFacts[] {
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const orders: (DropRowFacts["order"] | "missing")[] = [
    "missing",
    { status: "confirmed", delivered_at: null, needs_attention: false, paid_at: daysAgo(1) },
    { status: "pending", delivered_at: null, needs_attention: false, paid_at: null, payment_link_sent_at: daysAgo(1), payment_link_expires_at: daysAgo(-3) },
    { status: "pending", delivered_at: null, needs_attention: false, paid_at: null, payment_link_sent_at: daysAgo(9), payment_link_expires_at: daysAgo(2) },
    { status: "cancelled", delivered_at: null, needs_attention: false, paid_at: null },
    { status: "delivered", delivered_at: daysAgo(1), needs_attention: true, paid_at: daysAgo(5) },
  ];
  const rows: DropRowFacts[] = [];
  for (const status of [...STATUSES, ...ODD_STATUSES])
    for (const source of SOURCES)
      for (const payment_intent_id of [null, "pi_x"])
        for (const authorized_amount of [null, 320])
          for (const assigned_at of [null, daysAgo(2)])
            for (const topup_paid_at of [null, daysAgo(1)])
              for (const created_at of [daysAgo(1), daysAgo(30)])
                for (const order of [null, ...orders])
                  rows.push({
                    status,
                    source,
                    payment_intent_id,
                    authorized_amount,
                    assigned_at,
                    topup_paid_at,
                    created_at,
                    order_id: order ? "0d060000-0000-4000-8000-0000000000aa" : null,
                    order: order === "missing" ? null : order,
                  });
  return rows;
}
