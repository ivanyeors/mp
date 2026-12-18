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

export const IN_PROGRESS = "in_progress";

export const IN_PROGRESS_ORDER_STATUSES = ["pending", "confirmed", "processing", "shipped"] as const satisfies readonly OrderStatus[];

export const IN_PROGRESS_LABEL = "Pending to Shipped";

export type OrderStatusFilter = OrderStatus | typeof IN_PROGRESS | "all";

export function parseOrderStatusFilter(value: string | null | undefined): OrderStatusFilter {
  if (value === IN_PROGRESS) return IN_PROGRESS;
  return ORDER_FILTER_STATUSES.find((s) => s === value) ?? "all";
}

export const ORDERS_IN_PROGRESS_HREF = `/settings/orders?status=${IN_PROGRESS}`;
