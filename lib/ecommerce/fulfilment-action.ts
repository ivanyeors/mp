import { isUnpaidOrderStatus } from "./sold-status";
import { isSelfCollectAddress } from "@/lib/shipping/self-collect";

export const COLLECTABLE_ORDER_STATUSES: readonly string[] = ["confirmed", "processing", "shipped", "partially_refunded"];

export type FulfilmentAction = "collect" | "ship" | "await_payment" | null;

export function fulfilmentAction(order: { status: string | null | undefined; shipping_address: unknown }): FulfilmentAction {
  if (isUnpaidOrderStatus(order.status)) return "await_payment";
  if (!isSelfCollectAddress(order.shipping_address)) return "ship";
  return order.status && COLLECTABLE_ORDER_STATUSES.includes(order.status) ? "collect" : null;
}
