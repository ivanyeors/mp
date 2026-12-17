import type { SupabaseClient } from "@supabase/supabase-js";

import { getEmailTransport } from "@/lib/email";
import { loadEmailCopy } from "@/lib/email/copy-store";
import { PAYMENT_LINK_REMINDER_EMAIL_COPY, renderPaymentLinkReminderEmail } from "@/lib/email/payment-request";
import { getDefaultFromAddress } from "@/lib/email/transport";
import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import {
  planPaymentReminder,
  reminderStamp,
  type PaymentReminderSettings,
} from "@/lib/payment-reminders";
import { linkReminderState, type LinkReminderOrder, type LinkReminderRow } from "@/lib/payment-reminders/targets";
import { loadPayLinkForOrder, payLinkUrl, type LoadedPayLink } from "@/lib/staff-orders/link";
import { paymentRequestEmailData } from "@/lib/staff-orders/send";
import { PAYABLE_STATUSES, payLinkState } from "@/lib/staff-orders/shared";

export type LinkReminderSummary =
  | { ok: true; scanned: number; reminded: number; errors: string[] }
  | { ok: false; error: string };

type Candidate = LinkReminderRow & { order_id: string; orders: LinkReminderOrder };

// ponytail: one page of 500 unpaid links a day; page through if Staff ever keep more open at once.
const LIMIT = 500;

export async function runPaymentLinkReminders(
  admin: SupabaseClient,
  opts: { origin: string; now: Date; settings: PaymentReminderSettings },
): Promise<LinkReminderSummary> {
  const { origin, now, settings } = opts;
  if (!settings.enabled) return { ok: true, scanned: 0, reminded: 0, errors: [] };
  const { data, error } = await admin
    .from("order_payment_links")
    .select(
      "order_id, expires_at, last_sent_at, payment_reminder_count, payment_reminder_last_at, last_day_reminder_at, orders!inner(status, paid_at, email)",
    )
    .gt("expires_at", now.toISOString())
    .not("last_sent_at", "is", null)
    .is("orders.paid_at", null)
    .in("orders.status", [...PAYABLE_STATUSES])
    .order("expires_at", { ascending: true })
    .limit(LIMIT);
  if (error) return { ok: false, error: error.message };

  const rows = (data ?? []) as unknown as Candidate[];
  const summary = { ok: true as const, scanned: rows.length, reminded: 0, errors: [] as string[] };
  for (const row of rows) {
    const state = linkReminderState(row, row.orders, now);
    if (!state) continue;
    const plan = planPaymentReminder(state, settings, now);
    if (plan === "none") continue;

    let sentTo: string;
    try {
      const loaded = await loadPayLinkForOrder(admin, row.order_id);
      if (!loaded || !stillWaiting(row, loaded, now)) continue;
      const locale = isSupportedLocale(loaded.order.locale) ? loaded.order.locale : DEFAULT_LOCALE;
      const url = payLinkUrl(origin, loaded.link.token, locale);
      const data = await paymentRequestEmailData(admin, loaded, url);
      const copy = await loadEmailCopy(PAYMENT_LINK_REMINDER_EMAIL_COPY);
      sentTo = loaded.order.email;
      await getEmailTransport().send({
        to: sentTo,
        from: getDefaultFromAddress(),
        ...renderPaymentLinkReminderEmail({ ...data, lastDay: plan === "last_day", endsAt: loaded.link.expires_at }, copy),
      });
    } catch (e) {
      summary.errors.push(`${row.order_id}: payment link reminder ${e instanceof Error ? e.message : "failed"}`);
      continue;
    }

    const { data: stamped, error: markErr } = await admin
      .from("order_payment_links")
      .update(reminderStamp(plan, state.remindersSent, now))
      .eq("order_id", row.order_id)
      .eq("expires_at", row.expires_at)
      .select("order_id");
    if (markErr) {
      summary.errors.push(
        `${row.order_id}: payment link reminder sent but counter not advanced (${markErr.message}) — it will re-send`,
      );
      continue;
    }
    if (!stamped?.length) continue;
    summary.reminded += 1;
    await addOrderTimelineEvent(
      row.order_id,
      "payment_link_reminder",
      plan === "last_day"
        ? `Last-day Payment link reminder emailed to ${sentTo}.`
        : `Payment link reminder ${state.remindersSent + 1} of ${settings.maxReminders} emailed to ${sentTo}.`,
    ).catch(() => undefined);
  }
  return summary;
}

function stillWaiting(row: Candidate, loaded: LoadedPayLink, now: Date): boolean {
  return (
    Date.parse(loaded.link.expires_at) === Date.parse(row.expires_at) &&
    loaded.link.last_sent_at != null &&
    payLinkState(loaded.order, loaded.link, now) === "payable"
  );
}
