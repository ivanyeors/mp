import type { OrderStatus } from "@/lib/types/ecommerce";
import { FREE_ORDER_METHOD } from "@/lib/ecommerce/outside-stripe";
import { isSelfCollectAddress } from "@/lib/shipping/self-collect";

export type JourneyPhase = "Payment" | "Fulfilment" | "Complete";
export type JourneyStepState = "done" | "current" | "upcoming" | "not_reached";
export type JourneyMarker = "start" | "final" | null;

export interface JourneyStep {
  status: OrderStatus;
  phase: JourneyPhase;
  marker: JourneyMarker;
  hint: string;
  state: JourneyStepState;
  at: string | null;
}

export interface JourneyExit {
  status: OrderStatus;
  hint: string;
  ended: boolean;
  afterStatus: OrderStatus;
}

export interface OrderJourney {
  steps: JourneyStep[];
  exit: JourneyExit | null;
  position: number;
  complete: boolean;
}

export interface JourneyOrder {
  status: OrderStatus;
  shipping_address: unknown;
  created_at?: string | null;
  paid_at?: string | null;
  payment_method?: string | null;
  shipped_at?: string | null;
  delivered_at?: string | null;
}

export const JOURNEY_STATUSES: readonly OrderStatus[] = ["pending", "confirmed", "processing", "shipped", "delivered"];
export const JOURNEY_START: OrderStatus = "pending";
export const JOURNEY_FINAL: OrderStatus = "delivered";

const ENDS_THE_JOURNEY: readonly OrderStatus[] = ["payment_failed", "cancelled", "refunded"];

const PHASE: Partial<Record<OrderStatus, JourneyPhase>> = {
  pending: "Payment",
  confirmed: "Fulfilment",
  processing: "Fulfilment",
  shipped: "Fulfilment",
  delivered: "Complete",
};

const EXIT_HINT: Partial<Record<OrderStatus, string>> = {
  payment_failed: "The payment did not go through. The customer never paid.",
  cancelled: "Stopped before the customer received it.",
  partially_refunded: "Part of the payment was returned.",
  refunded: "All of the payment was returned. The sale is undone.",
  disputed: "The customer's bank is contesting the charge.",
};

export function isJourneyStatus(status: OrderStatus): boolean {
  return JOURNEY_STATUSES.includes(status);
}

function stepHint(status: OrderStatus, selfCollect: boolean, free: boolean): string {
  switch (status) {
    case "pending":
      return "Order placed, waiting for payment.";
    case "confirmed":
      return free ? "Free, so nothing was paid and it is not a sale." : "Paid. This is when it counts as a sale.";
    case "processing":
      return "Being built or packed.";
    case "shipped":
      return "Handed to the courier.";
    default:
      return selfCollect ? "Collected by the customer. Nothing left to do." : "With the customer. Nothing left to do.";
  }
}

function stepTime(status: OrderStatus, order: JourneyOrder): string | null {
  switch (status) {
    case "pending":
      return order.created_at ?? null;
    case "confirmed":
      return order.paid_at ?? null;
    case "shipped":
      return order.shipped_at ?? null;
    case "delivered":
      return order.delivered_at ?? null;
    default:
      return null;
  }
}

function furthestReached(path: readonly OrderStatus[], order: JourneyOrder): number {
  if (order.delivered_at) return path.indexOf("delivered");
  if (order.shipped_at && path.includes("shipped")) return path.indexOf("shipped");
  if (order.paid_at) return path.indexOf("confirmed");
  return 0;
}

export function orderJourney(order: JourneyOrder): OrderJourney {
  const selfCollect = isSelfCollectAddress(order.shipping_address);
  const path = JOURNEY_STATUSES.filter((s) => !(selfCollect && s === "shipped" && order.status !== "shipped"));
  const onPath = path.includes(order.status);
  const position = onPath ? path.indexOf(order.status) : furthestReached(path, order);
  const ended = ENDS_THE_JOURNEY.includes(order.status);
  const complete = path[position] === JOURNEY_FINAL && !ended && order.status !== "disputed";

  const steps = path.map((status, i): JourneyStep => {
    const reached = i <= position;
    let state: JourneyStepState;
    if (onPath && i === position) state = "current";
    else if (reached) state = "done";
    else state = ended ? "not_reached" : "upcoming";
    return {
      status,
      phase: PHASE[status] ?? "Fulfilment",
      marker: status === JOURNEY_START ? "start" : status === JOURNEY_FINAL ? "final" : null,
      hint: stepHint(status, selfCollect, order.payment_method === FREE_ORDER_METHOD),
      state,
      at: reached ? stepTime(status, order) : null,
    };
  });

  const exit: JourneyExit | null = onPath
    ? null
    : { status: order.status, hint: EXIT_HINT[order.status] ?? "", ended, afterStatus: path[position] };

  return { steps, exit, position, complete };
}
