import { holdClockStart } from "@/lib/results/hold-clock";
import { authExpiresAt } from "@/lib/sla-reminders";
import { PAY_LINK_LIFETIME_DAYS, payLinkState } from "@/lib/staff-orders/shared";
import type { PaymentReminderState } from "@/lib/payment-reminders";

export type ResultReminderRow = {
  status: string | null;
  customer_email: string | null;
  payment_intent_id: string | null;
  topup_paid_at: string | null;
  created_at: string;
  card_authorized_at?: string | null;
  assigned_at: string | null;
  payment_reminder_last_at: string | null;
  payment_reminder_count: number | null;
  last_day_reminder_at?: string | null;
};

const at = (iso: string | null | undefined) => (iso ? new Date(iso) : null);

export function resultAwaitsCustomer(row: Pick<ResultReminderRow, "status" | "topup_paid_at">): boolean {
  return row.status === "assigned" && !row.topup_paid_at;
}

export function resultReminderState(row: ResultReminderRow): PaymentReminderState | null {
  if (!resultAwaitsCustomer(row) || !row.customer_email) return null;
  const heldAt = new Date(holdClockStart(row.created_at, row.card_authorized_at));
  return {
    assignedAt: at(row.assigned_at) ?? heldAt,
    lastReminderAt: at(row.payment_reminder_last_at),
    remindersSent: row.payment_reminder_count ?? 0,
    lastDayReminderAt: at(row.last_day_reminder_at),
    notAfter: row.payment_intent_id ? authExpiresAt(heldAt) : null,
  };
}

export type LinkReminderRow = {
  expires_at: string;
  last_sent_at: string | null;
  payment_reminder_count: number | null;
  payment_reminder_last_at: string | null;
  last_day_reminder_at: string | null;
};

export type LinkReminderOrder = { status: string; paid_at: string | null; email: string | null };

export function linkIssuedAt(expiresAt: string): Date {
  return new Date(Date.parse(expiresAt) - PAY_LINK_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
}

function remindFrom(link: Pick<LinkReminderRow, "expires_at" | "last_sent_at">): Date {
  const issued = linkIssuedAt(link.expires_at);
  const sent = at(link.last_sent_at);
  return sent && sent.getTime() > issued.getTime() ? sent : issued;
}

export function linkAwaitsCustomer(
  link: Pick<LinkReminderRow, "expires_at" | "last_sent_at">,
  order: LinkReminderOrder,
  now: Date,
): boolean {
  return link.last_sent_at != null && payLinkState(order, link, now) === "payable";
}

export function linkReminderState(
  link: LinkReminderRow,
  order: LinkReminderOrder,
  now: Date,
): PaymentReminderState | null {
  if (!linkAwaitsCustomer(link, order, now) || !order.email) return null;
  return {
    assignedAt: remindFrom(link),
    lastReminderAt: at(link.payment_reminder_last_at),
    remindersSent: link.payment_reminder_count ?? 0,
    lastDayReminderAt: at(link.last_day_reminder_at),
    notAfter: new Date(link.expires_at),
  };
}
