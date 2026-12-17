import { Clock } from "lucide-react";

export function resultAwaitsPayment(row: { status?: string | null; order_id?: string | null }): boolean {
  return row.status === "awaiting_payment" && Boolean(row.order_id);
}

export const AWAITING_PAYMENT = "Awaiting payment";

export function AwaitingPaymentBadge() {
  return (
    <span className="rounded-full border border-blue-200 bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800 dark:border-blue-800 dark:bg-blue-900/40 dark:text-blue-200">
      {AWAITING_PAYMENT}
    </span>
  );
}

export function AwaitingPaymentNote({ orderHref, orderNumber }: { orderHref: string; orderNumber: string | null }) {
  const name = orderNumber ? `Order ${orderNumber}` : "its Order";
  return (
    <div
      className="mt-3 flex gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-100"
      data-awaiting-payment
    >
      <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p>
          This Result is paid through {name}. Nothing is charged, taken from stock or emailed until the Order is paid by
          its Payment link or marked paid.
        </p>
        <p className="text-xs text-blue-800/80 dark:text-blue-200/80">
          If the Order is cancelled or its link expires unpaid, this Result can be paid again.
        </p>
        <a
          href={orderHref}
          className="inline-flex font-medium underline underline-offset-4 active:opacity-60 max-md:min-h-11 max-md:items-center"
        >
          Open {orderNumber ? `order ${orderNumber}` : "the order"} to take payment
        </a>
      </div>
    </div>
  );
}
