import { z } from "zod";
import { getLocations, type ResolvedLocation } from "@/lib/locations";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getSiteSettings } from "@/lib/site-settings";
import {
  PAYMENT_REMINDER_SETTING_KEYS,
  parsePaymentReminderSettings,
  paymentReminderView,
  type PaymentReminderView,
} from "@/lib/payment-reminders";
import {
  linkAwaitsCustomer,
  linkReminderState,
  resultAwaitsCustomer,
  resultReminderState,
  type LinkReminderRow,
  type ResultReminderRow,
} from "@/lib/payment-reminders/targets";
import { isCompanion } from "@/lib/results/paired-build";

const ListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export interface LinkedOrderSummary {
  id: string;
  order_number: string | null;
  status: string | null;
  total: number | null;
  currency: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  tracking_number: string | null;
  needs_attention: boolean | null;
  payment_link_sent_at: string | null;
  payment_link_expires_at: string | null;
}

export interface MpConfigResponseListRow extends Record<string, unknown> {
  id: string;
  order_id: string | null;
  order_number: string | null;
  order: LinkedOrderSummary | null;
  reminders: PaymentReminderView | null;
  has_payment_link: boolean;
  created_at: string;
  updated_at: string;
}

export interface MpConfigResponsesListPayload {
  ok: true;
  rows: MpConfigResponseListRow[];
  locations: ResolvedLocation[];
  count: number | null;
  limit: number;
  offset: number;
}

export type MpConfigResponsesListResult =
  | { status: 200; body: MpConfigResponsesListPayload }
  | { status: 400; body: { error: unknown } }
  | { status: 500; body: { error: string } };

export async function listMpConfigResponses(params: {
  limit?: string | null;
  offset?: string | null;
} = {}): Promise<MpConfigResponsesListResult> {
  const parsedQuery = ListQuerySchema.safeParse({
    limit: params.limit ?? "50",
    offset: params.offset ?? "0",
  });
  if (!parsedQuery.success) {
    return { status: 400, body: { error: parsedQuery.error.flatten() } };
  }

  const { limit, offset } = parsedQuery.data;
  const admin = supabaseAdmin();
  const [listResult, locations, storedReminderSettings] = await Promise.all([
    admin
      .from("mp_config_responses")
      .select("id,data,is_final,measured_by_type,measured_by_staff_id,source,location_id,order_id,created_at,updated_at,status,product_type,paired_build_id,suggested_size,suggested_tier,suggested_length,assigned_size,assigned_tier,assigned_length,customer_email,payment_intent_id,authorized_amount,topup_paid_at,payment_reminder_count,payment_reminder_last_at,last_day_reminder_at,assigned_at,card_authorized_at,archived_at,final_amount,currency", { count: "exact" })
      .order("updated_at", { ascending: false })
      .range(offset, offset + limit - 1),
    getLocations(),
    getSiteSettings([...PAYMENT_REMINDER_SETTING_KEYS]),
  ]);
  const reminderSettings = parsePaymentReminderSettings(storedReminderSettings);
  const { data, error, count } = listResult;

  const orderIds = (data ?? []).map((r) => r.order_id).filter(Boolean) as string[];
  let orderMap = new Map<string, LinkedOrderSummary>();
  const orderEmail = new Map<string, string | null>();
  const linkByOrder = new Map<string, LinkReminderRow>();
  if (orderIds.length > 0) {
    const [{ data: orders, error: ordersError }, { data: links, error: linksError }] = await Promise.all([
      admin
        .from("orders")
        .select(
          "id, order_number, status, total, currency, paid_at, shipped_at, delivered_at, tracking_number, needs_attention, email",
        )
        .in("id", orderIds),
      admin
        .from("order_payment_links")
        .select("order_id, expires_at, last_sent_at, payment_reminder_count, payment_reminder_last_at, last_day_reminder_at")
        .in("order_id", orderIds),
    ]);
    if (ordersError) return { status: 500, body: { error: ordersError.message } };
    if (linksError) return { status: 500, body: { error: linksError.message } };
    for (const l of links ?? []) linkByOrder.set(l.order_id as string, l as LinkReminderRow);
    for (const o of orders ?? []) orderEmail.set(o.id, o.email ?? null);
    orderMap = new Map(
      (orders ?? []).map((o) => [
        o.id,
        {
          id: o.id,
          order_number: o.order_number ?? null,
          status: o.status ?? null,
          total: o.total != null ? Number(o.total) : null,
          currency: o.currency ?? null,
          paid_at: o.paid_at ?? null,
          shipped_at: o.shipped_at ?? null,
          delivered_at: o.delivered_at ?? null,
          tracking_number: o.tracking_number ?? null,
          needs_attention: o.needs_attention ?? null,
          payment_link_sent_at: linkByOrder.get(o.id)?.last_sent_at ?? null,
          payment_link_expires_at: linkByOrder.get(o.id)?.expires_at ?? null,
        } satisfies LinkedOrderSummary,
      ]),
    );
  }

  const now = new Date();
  const remindersOf = (r: Record<string, unknown>): PaymentReminderView | null => {
    const row = r as unknown as ResultReminderRow & { order_id: string | null };
    if (resultAwaitsCustomer(row)) {
      return paymentReminderView("payment_reminder", resultReminderState(row), reminderSettings);
    }
    const order = row.order_id ? orderMap.get(row.order_id) : null;
    const link = row.order_id ? linkByOrder.get(row.order_id) : null;
    if (!order || !link) return null;
    const linkOrder = { status: order.status ?? "", paid_at: order.paid_at, email: orderEmail.get(order.id) ?? null };
    if (!linkAwaitsCustomer(link, linkOrder, now)) return null;
    return paymentReminderView("payment_link_reminder", linkReminderState(link, linkOrder, now), reminderSettings);
  };
  const ownReminders = new Map((data ?? []).map((r) => [r.id as string, remindersOf(r)]));

  const rows = (data ?? []).map((r) => {
    const order = r.order_id ? orderMap.get(r.order_id) ?? null : null;
    const reminders = isCompanion(r) ? ownReminders.get(r.paired_build_id as string) ?? null : ownReminders.get(r.id) ?? null;
    return {
      ...r,
      order,
      order_number: order?.order_number ?? null,
      reminders,
      has_payment_link: Boolean(r.order_id && linkByOrder.has(r.order_id as string)),
    };
  }) as MpConfigResponseListRow[];

  if (error) return { status: 500, body: { error: error.message } };

  return {
    status: 200,
    body: {
      ok: true,
      rows,
      locations,
      count: typeof count === "number" ? count : null,
      limit,
      offset,
    },
  };
}
