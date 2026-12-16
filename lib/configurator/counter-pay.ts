import { isSelfCollectAddress } from "@/lib/shipping/self-collect";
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

export function counterPayBody(
  holdBody: Record<string, unknown>,
  choice: { fulfilment: Fulfilment; studioId: string | null },
): Record<string, unknown> {
  const body: Record<string, unknown> = { ...holdBody, pay: "link", fulfilment: choice.fulfilment };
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

export async function requestCounterPay(
  holdBody: Record<string, unknown>,
  choice: { fulfilment: Fulfilment; studioId: string | null },
  currency: string,
): Promise<{ pay: CounterPay } | { waitingOrderId: string }> {
  const res = await fetch(COUNTER_PAY_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(counterPayBody(holdBody, choice)),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 409 && typeof data.orderId === "string") return { waitingOrderId: data.orderId };
    throw new Error(getApiErrorMessage(data.error, "Could not make the order"));
  }
  if (typeof data.link?.url !== "string" || !data.order?.id) throw new Error("The order has no payment link");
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

export type CounterOrder = {
  status: string;
  paid_at: string | null;
  hand_over_on_payment: boolean | null;
  shipping_address: unknown;
};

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
