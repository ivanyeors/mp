import { isUnpaidOrderStatus } from "./sold-status";
import { isSelfCollectAddress } from "@/lib/shipping/self-collect";

export const COLLECTABLE_ORDER_STATUSES: readonly string[] = ["confirmed", "processing", "shipped"];
export const PARTIALLY_REFUNDED = "partially_refunded";

type CollectableOrder = { status: string | null | undefined; delivered_at?: string | null };

export function isCollectable(order: CollectableOrder): boolean {
  if (!order.status) return false;
  if (order.status === PARTIALLY_REFUNDED) return !order.delivered_at;
  return COLLECTABLE_ORDER_STATUSES.includes(order.status);
}

export type FulfilmentAction = "collect" | "ship" | "await_payment" | null;

export function fulfilmentAction(order: CollectableOrder & { shipping_address: unknown }): FulfilmentAction {
  if (isUnpaidOrderStatus(order.status)) return "await_payment";
  if (!isSelfCollectAddress(order.shipping_address)) return "ship";
  return isCollectable(order) ? "collect" : null;
}
