import { linkAwaitsCustomer } from "@/lib/payment-reminders/targets";

export type ResultStage =
  | "measurement_only"
  | "needs_assign"
  | "awaiting_customer"
  | "awaiting_payment"
  | "to_build"
  | "building"
  | "shipped"
  | "handed_over"
  | "closed"
  | "stuck";

export type StuckReason =
  | "abandoned_checkout"
  | "measurement_residue"
  | "hold_rotting"
  | "topup_unsettled"
  | "order_mismatch"
  | "needs_attention"
  | "accept_interrupted";

export interface StageInput {
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  created_at: string | null;
  order_id: string | null;
  topup_paid_at?: string | null;
  authorized_amount: number | null;
  order?: {
    status: string | null;
    delivered_at: string | null;
    needs_attention?: boolean | null;
  } | null;
}

export interface StageResult {
  stage: ResultStage;
  stuckReason: StuckReason | null;
}

const ASSIGNED_ROT_DAYS = 6;

const TERMINAL = new Set(["declined", "expired", "cancelled"]);

const QUEUE_SOURCES = new Set(["online_purchase", "staff_assisted"]);

function ageInDays(iso: string | null, now: Date): number {
  if (!iso) return 0;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 0;
  return (now.getTime() - then) / 86_400_000;
}

function stuckReason(input: StageInput, now: Date): StuckReason | null {
  const { status, source, payment_intent_id, order_id, order } = input;

  if (order?.needs_attention) return "needs_attention";

  if (order_id && status !== "captured" && status !== "awaiting_payment") return "order_mismatch";

  // ponytail: a live accept also matches for its few seconds, which is harmless.
  if (status === "accepted" && !order_id) return "accept_interrupted";

  if (input.topup_paid_at && status === "assigned") return "topup_unsettled";

  if (status === "held" && !payment_intent_id) {
    if (input.authorized_amount != null) return "abandoned_checkout";
    if (QUEUE_SOURCES.has(source ?? "")) return null;
    return "measurement_residue";
  }

  if (status === "assigned" && payment_intent_id) {
    if (ageInDays(input.created_at, now) >= ASSIGNED_ROT_DAYS) return "hold_rotting";
  }

  return null;
}

export function resultStage(input: StageInput, now: Date = new Date()): StageResult {
  const reason = stuckReason(input, now);
  if (reason) return { stage: "stuck", stuckReason: reason };

  const { status, payment_intent_id, order } = input;

  if (status && TERMINAL.has(status)) return { stage: "closed", stuckReason: null };

  if (status === "captured") {
    const orderStatus = order?.status ?? null;
    if (orderStatus === "delivered" || order?.delivered_at) {
      return { stage: "handed_over", stuckReason: null };
    }
    if (orderStatus === "shipped") return { stage: "shipped", stuckReason: null };
    if (orderStatus === "processing") return { stage: "building", stuckReason: null };
    if (orderStatus === "cancelled" || orderStatus === "refunded") {
      return { stage: "closed", stuckReason: null };
    }
    return { stage: "to_build", stuckReason: null };
  }

  if (status === "assigned") return { stage: "awaiting_customer", stuckReason: null };

  if (status === "awaiting_payment") return { stage: "awaiting_payment", stuckReason: null };

  if (status === "held") {
    if (payment_intent_id || QUEUE_SOURCES.has(input.source ?? "")) {
      return { stage: "needs_assign", stuckReason: null };
    }
    return { stage: "measurement_only", stuckReason: null };
  }

  return { stage: "measurement_only", stuckReason: null };
}

export const STUCK_REASON_LABELS: Record<StuckReason, string> = {
  abandoned_checkout: "Awaiting card — customer has not authorised yet",
  measurement_residue: "Measurement only — never purchased",
  hold_rotting: "Hold expiring — customer has not accepted",
  topup_unsettled: "Top-up paid — not settled into an Order",
  order_mismatch: "Linked to an Order without capture",
  needs_attention: "Order needs attention",
  accept_interrupted: "Accept interrupted — check Stripe and Orders",
};

export const STAGE_BUCKETS = ["to_do", "waiting", "done", "dropped"] as const;

export type StageBucket = (typeof STAGE_BUCKETS)[number];

export const BUCKET_LABELS: Record<StageBucket, string> = {
  to_do: "To do",
  waiting: "Waiting on customer",
  done: "Done",
  dropped: "Dropped",
};

export interface BucketOrder {
  status: string | null;
  paid_at?: string | null;
  payment_link_sent_at?: string | null;
  payment_link_expires_at?: string | null;
}

export interface BucketInput {
  stage: ResultStage;
  stuckReason?: StuckReason | null;
  status?: string | null;
  order_id?: string | null;
  payment_intent_id?: string | null;
  assigned_at?: string | null;
  order?: BucketOrder | null;
}

export function isPaid(input: Pick<BucketInput, "status" | "order">): boolean {
  return input.status === "captured" || Boolean(input.order?.paid_at);
}

export function unpaidOrderReopened(input: BucketInput): boolean {
  return input.status === "held" && !input.order_id && !input.payment_intent_id && Boolean(input.assigned_at);
}

export type UnpaidOrderWait = "link_live" | "link_expired" | "link_not_sent";

export function unpaidOrderWait(order: BucketOrder | null | undefined, now: Date): UnpaidOrderWait {
  if (!order?.payment_link_sent_at) return "link_not_sent";
  const link = { last_sent_at: order.payment_link_sent_at, expires_at: order.payment_link_expires_at ?? "" };
  const payable = { status: order.status ?? "", paid_at: order.paid_at ?? null, email: null };
  return linkAwaitsCustomer(link, payable, now) ? "link_live" : "link_expired";
}

export const UNPAID_ORDER_NOTE: Record<UnpaidOrderWait, string> = {
  link_live: "Payment link sent",
  link_expired: "Payment link expired: Mark as paid on its Order, or send the link again",
  link_not_sent: "Awaiting payment: Mark as paid on its Order, or send the Payment link",
};

const STUCK_BUCKET: Record<StuckReason, StageBucket> = {
  topup_unsettled: "to_do",
  order_mismatch: "to_do",
  accept_interrupted: "to_do",
  hold_rotting: "waiting",
  needs_attention: "done",
  abandoned_checkout: "dropped",
  measurement_residue: "dropped",
};

export function bucketFor(input: BucketInput, now: Date = new Date()): StageBucket {
  if (unpaidOrderReopened(input)) return "dropped";
  const { stage } = input;
  switch (stage) {
    case "needs_assign":
      return "to_do";
    case "awaiting_customer":
      return "waiting";
    case "awaiting_payment":
      if (isPaid(input)) return "done";
      return unpaidOrderWait(input.order, now) === "link_live" ? "waiting" : "to_do";
    case "to_build":
    case "building":
    case "shipped":
    case "handed_over":
      return "done";
    case "closed":
      return isPaid(input) ? "done" : "dropped";
    case "measurement_only":
      return "dropped";
    case "stuck": {
      const bucket = input.stuckReason ? STUCK_BUCKET[input.stuckReason] : "to_do";
      if (bucket === "done" && !isPaid(input)) return "to_do";
      return bucket;
    }
  }
}
