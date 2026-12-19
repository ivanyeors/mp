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
import { staffLinkedIds } from "@/lib/results/customer-unlink";
import { isCompanion } from "@/lib/results/paired-build";
import { rowDropReason, type DropRowFacts } from "@/lib/results/drop-reason";
import { droppedMarketing, type DroppedMarketing } from "@/lib/results/dropped-marketing";
import { DRAFT_REMINDERS } from "@/lib/draft-reminders";
import { normaliseResultEmail } from "@/lib/results/owner";
import type { MarketingEmailState } from "@/lib/marketing-consent/state";

export const QUEUE_COLUMNS =
  "id,data,is_final,measured_by_type,measured_by_staff_id,source,location_id,order_id,created_at,updated_at,status,product_type,paired_build_id,suggested_size,suggested_tier,suggested_length,assigned_size,assigned_tier,assigned_length,customer_email,payment_intent_id,authorized_amount,topup_paid_at,payment_reminder_count,payment_reminder_last_at,last_day_reminder_at,assigned_at,card_authorized_at,archived_at,final_amount,currency,customer_id,attribution_source";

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
  dropped_marketing: DroppedMarketing | null;
  has_payment_link: boolean;
  staff_linked: boolean;
  created_at: string;
  updated_at: string;
}

export type QueueSourceRow = Record<string, unknown> & {
  id: string;
  order_id: string | null;
  customer_id: string | null;
  paired_build_id: string | null;
  created_at: string;
  updated_at: string;
};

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
      .select(QUEUE_COLUMNS, { count: "exact" })
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + limit - 1),
    getLocations(),
    getSiteSettings([...PAYMENT_REMINDER_SETTING_KEYS]),
  ]);
  const { data, error, count } = listResult;
  if (error) return { status: 500, body: { error: error.message } };
  const queued = await withQueueFacts(admin, data ?? [], parsePaymentReminderSettings(storedReminderSettings));
  if (!queued.ok) return { status: 500, body: { error: queued.error } };

  return {
    status: 200,
    body: {
      ok: true,
      rows: queued.rows,
      locations,
      count: typeof count === "number" ? count : null,
      limit,
      offset,
    },
  };
}

export async function withQueueFacts(
  admin: ReturnType<typeof supabaseAdmin>,
  data: readonly QueueSourceRow[],
  reminderSettings: ReturnType<typeof parsePaymentReminderSettings>,
): Promise<{ ok: true; rows: MpConfigResponseListRow[] } | { ok: false; error: string }> {
  const orderIds = data.map((r) => r.order_id).filter(Boolean) as string[];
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
    if (ordersError) return { ok: false, error: ordersError.message };
    if (linksError) return { ok: false, error: linksError.message };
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
  const ownReminders = new Map(data.map((r) => [r.id as string, remindersOf(r)]));

  const marketingResult = await readDroppedMarketing(
    admin,
    data as unknown as MarketingSourceRow[],
    (orderId) => orderMap.get(orderId) ?? null,
  );
  if (!marketingResult.ok) return { ok: false, error: marketingResult.error };
  const marketing = marketingResult.byId;

  const withCustomer = data.filter((r) => r.customer_id).map((r) => r.id as string);
  const staffLinked = await staffLinkedIds(admin, withCustomer).catch((e: unknown) => {
    console.error("[results] Staff links not read:", e instanceof Error ? e.message : e);
    return new Set<string>();
  });

  const rows = data.map((r) => {
    const order = r.order_id ? orderMap.get(r.order_id) ?? null : null;
    const reminders = isCompanion(r) ? ownReminders.get(r.paired_build_id as string) ?? null : ownReminders.get(r.id) ?? null;
    return {
      ...r,
      order,
      order_number: order?.order_number ?? null,
      reminders,
      dropped_marketing: marketing.get(r.id as string) ?? null,
      has_payment_link: Boolean(r.order_id && linkByOrder.has(r.order_id as string)),
      staff_linked: staffLinked.has(r.id as string),
    };
  }) as MpConfigResponseListRow[];
  return { ok: true, rows };
}

type MarketingSourceRow = Omit<DropRowFacts, "order"> & {
  id: string;
  customer_id: string | null;
  customer_email: string | null;
};

const DROPPED_MARKETING_CHUNK = 150;

async function readInChunks<T>(
  values: readonly string[],
  build: (chunk: string[]) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<{ rows: T[]; error: string | null }> {
  const rows: T[] = [];
  for (let i = 0; i < values.length; i += DROPPED_MARKETING_CHUNK) {
    const { data, error } = await build(values.slice(i, i + DROPPED_MARKETING_CHUNK));
    if (error) return { rows, error: error.message };
    rows.push(...((data ?? []) as T[]));
  }
  return { rows, error: null };
}

async function readDroppedMarketing(
  admin: ReturnType<typeof supabaseAdmin>,
  rows: readonly MarketingSourceRow[],
  orderOf: (orderId: string) => LinkedOrderSummary | null,
): Promise<{ ok: true; byId: Map<string, DroppedMarketing | null> } | { ok: false; error: string }> {
  const dropped = rows.filter((r) => rowDropReason({ ...r, order: r.order_id ? orderOf(r.order_id) : null }) !== null);
  const byId = new Map<string, DroppedMarketing | null>();
  if (!dropped.length) return { ok: true, byId };

  const ids = [...new Set(dropped.map((r) => r.customer_id).filter((v): v is string => Boolean(v)))];
  const emails = [
    ...new Set(dropped.filter((r) => !r.customer_id).map((r) => normaliseResultEmail(r.customer_email)).filter((v): v is string => Boolean(v))),
  ];
  type ConsentRow = { id: string; email: string; marketing_email: MarketingEmailState | null };
  const [byIdRead, byEmailRead, ledgerRead] = await Promise.all([
    readInChunks<ConsentRow>(ids, (chunk) => admin.from("customers").select("id, email, marketing_email").in("id", chunk)),
    readInChunks<ConsentRow>(emails, (chunk) => admin.from("customers").select("id, email, marketing_email").in("email", chunk)),
    readInChunks<{ entity_id: string; template: string }>(
      dropped.map((r) => r.id),
      (chunk) =>
        admin
          .from("customer_emails")
          .select("entity_id, template")
          .in("entity_id", chunk)
          .in("template", DRAFT_REMINDERS.map((r) => r.template))
          .eq("status", "sent"),
    ),
  ]);
  const error = byIdRead.error ?? byEmailRead.error ?? ledgerRead.error;
  if (error) return { ok: false, error };

  const consentById = new Map(byIdRead.rows.map((c) => [c.id, c.marketing_email]));
  const consentByEmail = new Map(byEmailRead.rows.map((c) => [c.email.trim().toLowerCase(), c.marketing_email]));
  const sentTemplates = new Map<string, Set<string>>();
  for (const l of ledgerRead.rows) {
    const set = sentTemplates.get(l.entity_id) ?? new Set<string>();
    set.add(l.template);
    sentTemplates.set(l.entity_id, set);
  }

  for (const r of dropped) {
    const email = normaliseResultEmail(r.customer_email);
    const consent = r.customer_id ? consentById.get(r.customer_id) : email ? consentByEmail.get(email) : undefined;
    byId.set(
      r.id,
      droppedMarketing({
        email,
        customerId: r.customer_id,
        consent: consent ?? null,
        remindersSent: sentTemplates.get(r.id)?.size ?? 0,
      }),
    );
  }
  return { ok: true, byId };
}
