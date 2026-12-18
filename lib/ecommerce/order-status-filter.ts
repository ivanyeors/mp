import type { OrderStatus } from "@/lib/types/ecommerce";

export const ORDER_FILTER_STATUSES: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
];

export type OrderStatusFilter = OrderStatus | "all";

export function parseOrderStatusFilter(value: string | null | undefined): OrderStatusFilter {
  return ORDER_FILTER_STATUSES.find((s) => s === value) ?? "all";
}

export const NEW_ORDER_STATUS = "confirmed" satisfies OrderStatus;

export const NEW_ORDERS_HREF = `/settings/orders?status=${NEW_ORDER_STATUS}`;
