import type { PaymentReminderView } from "@/lib/payment-reminders";
import { orderStatusLabel } from "@/lib/shop/order-display";
import { authExpiresAt } from "@/lib/sla-reminders";
import type { OrderStatus } from "@/lib/types/ecommerce";
import { dropReason } from "./drop-reason";
import { droppedMarketingLabel, type DroppedMarketing } from "./dropped-marketing";
import { holdClockStart } from "./hold-clock";
import { resultSourceKey } from "./draft-progress";
import {
  bucketFor,
  STUCK_REASON_LABELS,
  unpaidOrderReopened,
  unpaidOrderWait,
  UNPAID_ORDER_NOTE,
  type BucketOrder,
  type ResultStage,
  type StageBucket,
  type StuckReason,
} from "./result-stage";

export type QueueRowOrder = BucketOrder & {
  order_number?: string | null;
  total?: number | null;
  currency?: string | null;
  needs_attention?: boolean | null;
};

export type QueueRowFacts = {
  status?: string | null;
  source?: string | null;
  data?: unknown;
  payment_intent_id?: string | null;
  created_at: string;
  card_authorized_at?: string | null;
  assigned_at?: string | null;
  order_id?: string | null;
  customer_email?: string | null;
  authorized_amount?: number | string | null;
  final_amount?: number | string | null;
  currency?: string | null;
  order?: QueueRowOrder | null;
  reminders?: PaymentReminderView | null;
  has_payment_link?: boolean | null;
  dropped_marketing?: DroppedMarketing | null;
};

export type QueueRowInput = QueueRowFacts & { stage: ResultStage; stuckReason: StuckReason | null };

export type Tone = "plain" | "muted" | "urgent";

export type RowStatus = {
  text: string;
  tone: Tone;
  linksOrder: boolean;
  note: { text: string; tone: Tone } | null;
};

export type RowActionKind = "assign_build" | "open_order" | "request_payment" | "open";

export const ROW_ACTION_LABELS: Record<RowActionKind, string> = {
  assign_build: "Assign build",
  open_order: "Open order",
  request_payment: "Request payment",
  open: "Open",
};

const ORDER_ENDED = new Set(["refunded", "cancelled"]);

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

export function timeLeft(ms: number): string {
  if (ms < DAY_MS) return `in ${plural(Math.max(1, Math.ceil(ms / HOUR_MS)), "hour")}`;
  return `in ${plural(Math.ceil(ms / DAY_MS), "day")}`;
}

export function timeWaited(ms: number): string {
  if (ms < HOUR_MS) return "under an hour";
  if (ms < DAY_MS) return plural(Math.floor(ms / HOUR_MS), "hour");
  return plural(Math.floor(ms / DAY_MS), "day");
}

export function holdEndsAt(row: QueueRowFacts): Date | null {
  if (!row.payment_intent_id) return null;
  return authExpiresAt(new Date(holdClockStart(row.created_at, row.card_authorized_at)));
}

function waitText(row: QueueRowFacts, since: string, now: Date): { text: string; tone: Tone } {
  const end = holdEndsAt(row);
  if (!end) return { text: `Waiting ${timeWaited(now.getTime() - Date.parse(since))}`, tone: "plain" };
  const left = end.getTime() - now.getTime();
  if (left <= 0) return { text: "Hold ended", tone: "urgent" };
  return { text: `Hold ends ${timeLeft(left)}`, tone: left <= DAY_MS ? "urgent" : "plain" };
}

export function reminderText(view: PaymentReminderView | null | undefined, now: Date): string | null {
  if (!view) return null;
  if (!view.canRemind) return "No email: cannot be reminded";
  if (view.lastDaySentAt) return "Last-day reminder sent";
  const next = view.nextDueAt ? Date.parse(view.nextDueAt) - now.getTime() : null;
  const when = next == null ? null : next <= 0 ? "due now" : timeLeft(next);
  if (view.sent > 0) {
    const sent = `Reminder ${view.sent} of ${view.max} sent`;
    if (when == null) return sent;
    return `${sent} · ${view.nextIsLastDay ? "last-day reminder" : "next"} ${when}`;
  }
  if (when == null) return null;
  return `${view.nextIsLastDay ? "Last-day reminder" : "First reminder"} ${when}`;
}

function orderLineText(order: QueueRowOrder | null | undefined): string {
  if (!order) return "Paid";
  const status = order.status ? ` · ${orderStatusLabel(order.status as OrderStatus)}` : "";
  return `Order ${order.order_number ?? ""}${status}`.trim();
}

export function rowBucket(input: QueueRowInput, now: Date = new Date()): StageBucket {
  return bucketFor(
    {
      stage: input.stage,
      stuckReason: input.stuckReason,
      status: input.status ?? null,
      order_id: input.order_id ?? null,
      payment_intent_id: input.payment_intent_id ?? null,
      assigned_at: input.assigned_at ?? null,
      order: input.order ?? null,
    },
    now,
  );
}

export function rowStatus(input: QueueRowInput, now: Date = new Date()): RowStatus {
  const bucket = rowBucket(input, now);
  const status = (text: string, tone: Tone, note: RowStatus["note"] = null, linksOrder = false): RowStatus => ({
    text,
    tone,
    linksOrder,
    note,
  });
  const reminder = reminderText(input.reminders, now);
  const reminderNote = reminder ? { text: reminder, tone: "muted" as const } : null;

  if (bucket === "done") {
    const attention = input.order?.needs_attention
      ? { text: STUCK_REASON_LABELS.needs_attention, tone: "urgent" as const }
      : null;
    const ended = ORDER_ENDED.has(input.order?.status ?? "");
    return status(orderLineText(input.order), ended ? "urgent" : "plain", attention, Boolean(input.order_id && input.order));
  }
  if (bucket === "dropped") {
    const marketing = input.dropped_marketing ? { text: droppedMarketingLabel(input.dropped_marketing), tone: "muted" as const } : null;
    return status(dropReason(input)?.label ?? "Not paid", "muted", marketing);
  }
  if (input.stage === "awaiting_payment") {
    const wait = unpaidOrderWait(input.order, now);
    if (wait !== "link_live") return status(UNPAID_ORDER_NOTE[wait], "urgent");
    const expires = input.order?.payment_link_expires_at;
    const left = expires ? Date.parse(expires) - now.getTime() : null;
    const ends = left != null && left > 0 ? ` · ends ${timeLeft(left)}` : "";
    return status(`${UNPAID_ORDER_NOTE.link_live}${ends}`, "plain", reminderNote);
  }
  if (bucket === "to_do" && input.stuckReason) {
    return status(STUCK_REASON_LABELS[input.stuckReason], "urgent");
  }
  if (bucket === "waiting") {
    const wait = waitText(input, input.assigned_at ?? input.created_at, now);
    return status(wait.text, wait.tone, reminderNote);
  }
  const wait = waitText(input, input.created_at, now);
  return status(wait.text, wait.tone);
}

export function rowAction(input: QueueRowInput, now: Date = new Date()): RowActionKind {
  const bucket = rowBucket(input, now);
  if (bucket === "done") return input.order_id ? "open_order" : "open";
  if (bucket === "dropped") return "open";
  if (input.stage === "awaiting_payment") return input.order_id ? "open_order" : "open";
  if (bucket === "to_do") {
    if (input.stage === "needs_assign") return "assign_build";
    return input.order_id ? "open_order" : "open";
  }
  return input.status === "assigned" && input.customer_email ? "request_payment" : "open";
}

export type Channel = "Online" | "Assist link" | "In store";

type ChannelFacts = Pick<
  QueueRowFacts,
  "source" | "status" | "data" | "order_id" | "payment_intent_id" | "assigned_at" | "has_payment_link"
>;

export function paidOnStaffDevice(row: ChannelFacts): boolean {
  if (row.status === "awaiting_payment") return true;
  if (row.status === "captured" && !row.payment_intent_id && Boolean(row.has_payment_link)) return true;
  return unpaidOrderReopened({
    stage: "measurement_only",
    status: row.status ?? null,
    order_id: row.order_id ?? null,
    payment_intent_id: row.payment_intent_id ?? null,
    assigned_at: row.assigned_at ?? null,
  });
}

export function rowChannel(row: ChannelFacts): Channel {
  const source = resultSourceKey(row);
  if (source === "staff_assisted") return "Assist link";
  if (paidOnStaffDevice(row)) return "In store";
  if (source === "online_purchase" || source === "online_customization") return "Online";
  return "In store";
}

export type RowAmount = {
  amount: number;
  currency: string | null;
  kind: "paid" | "quoted" | "held" | "refunded" | "cancelled";
};

const num = (v: number | string | null | undefined): number | null =>
  v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);

export function rowAmount(members: ReadonlyArray<QueueRowInput>, now: Date = new Date()): RowAmount | null {
  const lead = members[0];
  if (!lead) return null;
  const currency = lead.order?.currency ?? lead.currency ?? null;
  const orderTotal = num(lead.order?.total);
  if (lead.order_id && orderTotal != null) {
    const orderStatus = lead.order?.status ?? "";
    const kind = orderStatus === "refunded" ? "refunded" : orderStatus === "cancelled" ? "cancelled" : lead.order?.paid_at ? "paid" : "quoted";
    return { amount: orderTotal, currency, kind };
  }
  const each = members.map((m) => num(m.final_amount) ?? num(m.authorized_amount));
  if (each.every((v) => v == null)) return null;
  const amount = Math.round(each.reduce<number>((a, v) => a + (v ?? 0), 0) * 100) / 100;
  const quoted = members.some((m) => num(m.final_amount) != null);
  const held = !quoted && Boolean(lead.payment_intent_id) && rowBucket(lead, now) !== "dropped";
  return { amount, currency: lead.currency ?? null, kind: held ? "held" : "quoted" };
}
