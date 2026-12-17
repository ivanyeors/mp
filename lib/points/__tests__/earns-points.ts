import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Row = Record<string, unknown>;

export const STATUSES_THAT_NEVER_EARN = ["pending", "cancelled", "payment_failed", "disputed"] as const;

export function latestPendingPointsView(): string {
  const dir = join(process.cwd(), "supabase/migrations");
  const marker = /create (or replace )?view public\.points_order_candidates[\s\S]*?;\s*\n/;
  const latest = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8").match(marker)?.[0])
    .filter((v): v is string => Boolean(v))
    .at(-1);
  if (!latest) throw new Error("No migration creates points_order_candidates");
  return latest;
}

export function whyNotPendingPoints(order: Row, buyer: string): string[] {
  const reasons: string[] = [];
  if (order.customer_id !== buyer) reasons.push(`customer_id is ${String(order.customer_id)}, not the buyer ${buyer}`);
  if (!order.paid_at) reasons.push("paid_at is not set");
  if ((STATUSES_THAT_NEVER_EARN as readonly string[]).includes(String(order.status))) reasons.push(`status is ${String(order.status)}`);
  if (order.self_purchase_partner_id) reasons.push("it is a partner's self-purchase");
  if (!(Number(order.subtotal) - Number(order.discount_amount ?? 0) > 0)) reasons.push("nothing paid for products or services");
  return reasons;
}
