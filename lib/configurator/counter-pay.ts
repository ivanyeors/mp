import { isSelfCollectAddress } from "@/lib/shipping/self-collect-address";
import { getApiErrorMessage } from "@/lib/utils";

export const COUNTER_PAY_PATH = "/api/staff-orders/from-result";

export type Fulfilment = "self_collect" | "ship";
export const DEFAULT_FULFILMENT: Fulfilment = "self_collect";

export type Studio = { id: string; name: string; address: string };

export function paysAtTheCounter(who: {
  staff: boolean;
  takesPayment: boolean;
  reopened: boolean;
  assistLink: boolean;
  partner: boolean;
}): boolean {
  return who.staff && who.takesPayment && !who.reopened && !who.assistLink && !who.partner;
}

export function shippedMethodsOnly<M extends { collect_location?: unknown }>(methods: {
  country: string;
  rows: M[];
}): { country: string; rows: M[] } {
  return { country: methods.country, rows: methods.rows.filter((m) => !m.collect_location) };
}

export function counterShippingAmount(fulfilment: Fulfilment, shipped: number | null): number | null {
  return fulfilment === "self_collect" ? 0 : shipped;
}

const NO_CARD_OR_PARTNER = ["handover", "deferred", "partnerAssistCode"] as const;
const NO_SHIPPING = ["shippingMethodId", "shippingAddress"] as const;

export type CounterPayMethod = "link" | "in_store";

export function counterPayBody(
  holdBody: Record<string, unknown>,
  choice: { fulfilment: Fulfilment; studioId: string | null },
  pay: CounterPayMethod,
): Record<string, unknown> {
  const body: Record<string, unknown> = { ...holdBody, pay, fulfilment: choice.fulfilment };
  for (const key of NO_CARD_OR_PARTNER) delete body[key];
  if (choice.fulfilment === "ship") return body;
  for (const key of NO_SHIPPING) delete body[key];
  return { ...body, ...(choice.studioId ? { collectLocationId: choice.studioId } : {}) };
}

export type CounterPay = {
  orderId: string;
  orderNumber: string;
  url: string;
  totalLabel: string;
  emailedTo: string | null;
  emailError: string | null;
};

export class CounterPayError extends Error {
  constructor(
    message: string,
    readonly resultSubmitted: boolean,
  ) {
    super(message);
  }
}

export type CounterPayOutcome =
  | { pay: CounterPay }
  | { inStoreOrderId: string }
  | { waitingOrderId: string };

export async function requestCounterPay(
  holdBody: Record<string, unknown>,
  choice: { fulfilment: Fulfilment; studioId: string | null },
  currency: string,
  method: CounterPayMethod,
): Promise<CounterPayOutcome> {
  const res = await fetch(COUNTER_PAY_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(counterPayBody(holdBody, choice, method)),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 409 && typeof data.orderId === "string") return { waitingOrderId: data.orderId };
    throw new CounterPayError(getApiErrorMessage(data.error, "Could not make the order"), typeof data.resultId === "string");
  }
  if (!data.order?.id) throw new Error("The order was not made");
  if (method === "in_store") return { inStoreOrderId: String(data.order.id) };
  if (typeof data.link?.url !== "string") throw new Error("The order has no payment link");
  return {
    pay: {
      orderId: String(data.order.id),
      orderNumber: String(data.order.order_number),
      url: data.link.url,
      totalLabel: `${currency} ${Number(data.order.total).toFixed(2)}`,
      emailedTo: data.emailed?.ok ? String(data.emailed.sentTo) : null,
      emailError: data.emailed && !data.emailed.ok ? String(data.emailed.error) : null,
    },
  };
}

const KEPT_FOR_THE_NEXT_CUSTOMER = ["partner", "assist"] as const;

export function freshCustomisationUrl(pathname: string, search: string): string {
  const current = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const kept = new URLSearchParams();
  for (const key of KEPT_FOR_THE_NEXT_CUSTOMER) {
    const value = current.get(key);
    if (value) kept.set(key, value);
  }
  const query = kept.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export type CounterOrder = {
  status: string;
  paid_at: string | null;
  hand_over_on_payment: boolean | null;
  shipping_address: unknown;
  total?: number | null;
  currency?: string | null;
  points_spent?: number | null;
};

export function counterPayTitle(pay: Pick<CounterPay, "totalLabel">, order: CounterOrder | null): string {
  const total = order?.total;
  if (total == null || !Number.isFinite(total)) return `Pay ${pay.totalLabel}`;
  return `Pay ${order?.currency || "SGD"} ${total.toFixed(2)}`;
}

export function counterPointsNote(order: CounterOrder | null): string | null {
  const spent = Number(order?.points_spent ?? 0);
  return spent > 0 ? `The customer used ${spent.toLocaleString("en-SG")} points, so the total went down.` : null;
}

export type CounterOrderState =
  | { kind: "waiting" }
  | { kind: "paid"; wording: string }
  | { kind: "closed"; wording: string };

export const PAID_HAND_OVER = "Paid. Hand over the pillow.";
export const PAID_COLLECT_LATER = "Paid. We'll tell the customer when it's ready to collect.";
export const PAID_SHIPPED = "Paid. This order will be shipped.";

export function counterOrderState(order: CounterOrder | null): CounterOrderState {
  if (!order) return { kind: "waiting" };
  if (order.paid_at) {
    if (order.hand_over_on_payment === true) return { kind: "paid", wording: PAID_HAND_OVER };
    if (isSelfCollectAddress(order.shipping_address)) return { kind: "paid", wording: PAID_COLLECT_LATER };
    return { kind: "paid", wording: PAID_SHIPPED };
  }
  if (order.status === "cancelled") {
    return { kind: "closed", wording: "This order was cancelled before it was paid." };
  }
  return { kind: "waiting" };
}
