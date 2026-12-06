import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createDataManagerClient,
  DataManagerError,
  getDataManagerConfig,
  GOOGLE_CLICK_KINDS,
  isGoogleClickKind,
  MAX_EVENTS_PER_REQUEST,
  scrubPersonalData,
  type ConversionEvent,
  type DataManagerClient,
  type GoogleClickKind,
} from "@/lib/google/data-manager";
import { groupVisitorsByPerson, type VisitorPerson } from "@/lib/analytics/journey/first-touch";
import { normalizeVisitorEmail } from "@/lib/analytics/journey/identity";
import { selectAll, selectAllIn } from "@/lib/supabase/select-all";

const DAY_MS = 24 * 60 * 60 * 1000;
export const LOOKBACK_DAYS = 30;
export const CLICK_WINDOW_DAYS = 90;
export const MAX_ATTEMPTS = 5;

export type PaidOrder = {
  id: string;
  order_number: string;
  customer_id: string | null;
  email: string | null;
  total: number | string;
  currency: string | null;
  paid_at: string;
};

export type UploadStatus = "sent" | "failed" | "skipped";

export type UploadRow = { order_id: string; status: UploadStatus; attempts: number };

export type ClickVisit = {
  id: string;
  visitor_id: string;
  started_at: string;
  entry_click_id_kind: string | null;
  entry_click_id: string | null;
  converted_order_id: string | null;
};

export type GoogleClick = { kind: GoogleClickKind; id: string; visitId: string; at: string };

export type UploadRecord = {
  order_id: string;
  platform: "google";
  click_id_kind: GoogleClickKind;
  status: UploadStatus;
  attempts: number;
  last_error: string | null;
  sent_at: string | null;
};

export type PlannedUpload = { order: PaidOrder; click: GoogleClick; attempts: number };

export type UploadPlan = {
  send: PlannedUpload[];
  skip: (PlannedUpload & { reason: string })[];
};

export function retryable(row: UploadRow | undefined): boolean {
  if (!row) return true;
  return row.status === "failed" && row.attempts < MAX_ATTEMPTS;
}

function googleClickOf(visit: ClickVisit): GoogleClick | null {
  const id = visit.entry_click_id?.trim();
  if (!isGoogleClickKind(visit.entry_click_id_kind) || !id) return null;
  return { kind: visit.entry_click_id_kind, id, visitId: visit.id, at: visit.started_at };
}

function orderNode(orderId: string): string {
  return `order:${orderId}`;
}

export function planUploads(input: {
  orders: PaidOrder[];
  uploads: UploadRow[];
  payingVisits: ClickVisit[];
  visitors: VisitorPerson[];
  visits: ClickVisit[];
  now: Date;
}): UploadPlan {
  const since = input.now.getTime() - LOOKBACK_DAYS * DAY_MS;
  const uploads = new Map(input.uploads.map((u) => [u.order_id, u]));
  const paying = new Map<string, ClickVisit[]>();
  for (const v of input.payingVisits) {
    if (!v.converted_order_id) continue;
    paying.set(v.converted_order_id, [...(paying.get(v.converted_order_id) ?? []), v]);
  }

  const group = groupVisitorsByPerson([
    ...input.visitors,
    ...input.orders.map((o) => ({ id: orderNode(o.id), email: o.email, customer_id: o.customer_id })),
  ]);
  const visitsByPerson = new Map<string, ClickVisit[]>();
  for (const v of input.visits) {
    const person = group.get(v.visitor_id);
    if (!person) continue;
    visitsByPerson.set(person, [...(visitsByPerson.get(person) ?? []), v]);
  }

  const plan: UploadPlan = { send: [], skip: [] };
  for (const order of input.orders) {
    const paidAt = Date.parse(order.paid_at);
    if (!Number.isFinite(paidAt) || paidAt < since || paidAt > input.now.getTime()) continue;
    const prior = uploads.get(order.id);
    if (!retryable(prior)) continue;
    const payingVisits = paying.get(order.id) ?? [];
    if (payingVisits.length === 0) continue;

    const person = group.get(orderNode(order.id))!;
    const personClicks = (visitsByPerson.get(person) ?? []).filter((v) => Date.parse(v.started_at) <= paidAt);
    const click = [...payingVisits, ...personClicks]
      .map(googleClickOf)
      .filter((c): c is GoogleClick => c !== null)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    if (!click) continue;

    const planned = { order, click, attempts: prior?.attempts ?? 0 };
    if (paidAt - Date.parse(click.at) > CLICK_WINDOW_DAYS * DAY_MS) {
      plan.skip.push({ ...planned, reason: `Paid more than ${CLICK_WINDOW_DAYS} days after the ad click` });
    } else if ((order.currency ?? "").toUpperCase() !== "SGD") {
      plan.skip.push({ ...planned, reason: `Order currency is ${order.currency ?? "not set"}, not SGD` });
    } else {
      plan.send.push(planned);
    }
  }
  return plan;
}

export function toConversionEvent(order: PaidOrder, click: GoogleClick): ConversionEvent {
  return {
    clickKind: click.kind,
    clickId: click.id,
    transactionId: order.order_number,
    eventTimestamp: new Date(order.paid_at).toISOString(),
    conversionValue: Number(order.total),
    currency: "SGD",
    email: order.email,
  };
}

export type ConversionUploadStore = {
  paidOrdersSince(sinceIso: string): Promise<PaidOrder[]>;
  uploadsFor(orderIds: string[]): Promise<UploadRow[]>;
  payingVisits(orderIds: string[]): Promise<ClickVisit[]>;
  visitorsWhere(column: "customer_id" | "email", values: string[]): Promise<VisitorPerson[]>;
  googleClickVisits(visitorIds: string[]): Promise<ClickVisit[]>;
  record(rows: UploadRecord[]): Promise<void>;
};

export type ConversionUploadSummary = {
  ok: true;
  considered: number;
  sent: number;
  failed: number;
  skipped: number;
  requests: number;
  errors: string[];
};

function unique(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))];
}

async function loadPeople(store: ConversionUploadStore, orders: PaidOrder[]): Promise<VisitorPerson[]> {
  const asked = [
    ...(await store.visitorsWhere("customer_id", unique(orders.map((o) => o.customer_id)))),
    ...(await store.visitorsWhere("email", unique(orders.map((o) => normalizeVisitorEmail(o.email))))),
  ];
  const siblings = [
    ...(await store.visitorsWhere("customer_id", unique(asked.map((v) => v.customer_id)))),
    ...(await store.visitorsWhere("email", unique(asked.map((v) => v.email)))),
  ];
  return [...new Map([...asked, ...siblings].map((v) => [v.id, v])).values()];
}

function record(item: PlannedUpload, status: UploadStatus, at: string, error: string | null): UploadRecord {
  return {
    order_id: item.order.id,
    platform: "google",
    click_id_kind: item.click.kind,
    status,
    attempts: status === "skipped" ? item.attempts : item.attempts + 1,
    last_error: error,
    sent_at: status === "sent" ? at : null,
  };
}

function messageOf(e: unknown): string {
  return scrubPersonalData(e instanceof Error ? e.message : "Data Manager upload failed");
}

async function sendBatch(
  client: DataManagerClient,
  batch: PlannedUpload[],
  at: string,
): Promise<{ records: UploadRecord[]; requests: number; errors: string[] }> {
  const ingest = (items: PlannedUpload[]) => client.ingestEvents(items.map((i) => toConversionEvent(i.order, i.click)));
  try {
    await ingest(batch);
    return { records: batch.map((i) => record(i, "sent", at, null)), requests: 1, errors: [] };
  } catch (e) {
    const message = messageOf(e);
    const named = e instanceof DataManagerError ? new Set(e.eventIndexes) : new Set<number>();
    const rest = batch.filter((_, index) => !named.has(index));
    if (named.size === 0 || rest.length === 0 || rest.length === batch.length) {
      return { records: batch.map((i) => record(i, "failed", at, message)), requests: 1, errors: [message] };
    }
    const rejected = batch.filter((_, index) => named.has(index)).map((i) => record(i, "failed", at, message));
    try {
      await ingest(rest);
      return { records: [...rejected, ...rest.map((i) => record(i, "sent", at, null))], requests: 2, errors: [message] };
    } catch (retryError) {
      const retryMessage = messageOf(retryError);
      return {
        records: [...rejected, ...rest.map((i) => record(i, "failed", at, retryMessage))],
        requests: 2,
        errors: [message, retryMessage],
      };
    }
  }
}

export async function runConversionUpload(
  store: ConversionUploadStore,
  client: DataManagerClient,
  now: Date,
): Promise<ConversionUploadSummary> {
  const nowIso = now.toISOString();
  const orders = await store.paidOrdersSince(new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS).toISOString());
  const ids = orders.map((o) => o.id);
  const uploads = await store.uploadsFor(ids);
  const open = orders.filter((o) => retryable(uploads.find((u) => u.order_id === o.id)));
  const payingVisits = await store.payingVisits(open.map((o) => o.id));
  const linked = open.filter((o) => payingVisits.some((v) => v.converted_order_id === o.id));
  const visitors = await loadPeople(store, linked);
  const visits = await store.googleClickVisits(visitors.map((v) => v.id));

  const plan = planUploads({ orders: linked, uploads, payingVisits, visitors, visits, now });
  const summary: ConversionUploadSummary = {
    ok: true,
    considered: plan.send.length + plan.skip.length,
    sent: 0,
    failed: 0,
    skipped: plan.skip.length,
    requests: 0,
    errors: [],
  };

  const records = plan.skip.map((s) => record(s, "skipped", nowIso, s.reason));
  for (let i = 0; i < plan.send.length; i += MAX_EVENTS_PER_REQUEST) {
    const result = await sendBatch(client, plan.send.slice(i, i + MAX_EVENTS_PER_REQUEST), nowIso);
    records.push(...result.records);
    summary.requests += result.requests;
    summary.errors.push(...result.errors);
  }
  summary.sent = records.filter((r) => r.status === "sent").length;
  summary.failed = records.filter((r) => r.status === "failed").length;

  if (records.length > 0) await store.record(records);
  return summary;
}

const CLICK_VISIT_COLUMNS = "id, visitor_id, started_at, entry_click_id_kind, entry_click_id, converted_order_id";

export function createSupabaseConversionStore(admin: SupabaseClient): ConversionUploadStore {
  return {
    paidOrdersSince(sinceIso) {
      return selectAll<PaidOrder>(() =>
        admin
          .from("orders")
          .select("id, order_number, customer_id, email, total, currency, paid_at")
          .not("paid_at", "is", null)
          .gte("paid_at", sinceIso)
          .order("paid_at"),
      );
    },
    uploadsFor(orderIds) {
      return selectAllIn<UploadRow, string>(orderIds, (chunk) =>
        admin.from("ad_conversion_uploads").select("order_id, status, attempts").in("order_id", chunk).order("order_id"),
      );
    },
    payingVisits(orderIds) {
      return selectAllIn<ClickVisit, string>(orderIds, (chunk) =>
        admin.from("analytics_visits").select(CLICK_VISIT_COLUMNS).in("converted_order_id", chunk).order("id"),
      );
    },
    visitorsWhere(column, values) {
      return selectAllIn<VisitorPerson, string>(values, (chunk) =>
        admin.from("analytics_visitors").select("id, email, customer_id").in(column, chunk).order("id"),
      );
    },
    googleClickVisits(visitorIds) {
      return selectAllIn<ClickVisit, string>(visitorIds, (chunk) =>
        admin
          .from("analytics_visits")
          .select(CLICK_VISIT_COLUMNS)
          .in("visitor_id", chunk)
          .in("entry_click_id_kind", [...GOOGLE_CLICK_KINDS])
          .not("entry_click_id", "is", null)
          .order("id"),
      );
    },
    async record(rows) {
      const { error } = await admin.from("ad_conversion_uploads").upsert(rows, { onConflict: "order_id" });
      if (error) throw new Error(`ad_conversion_uploads upsert: ${error.message}`);
    },
  };
}

export async function runConversionUploadFromEnv(
  admin: SupabaseClient,
  now: Date = new Date(),
): Promise<ConversionUploadSummary | { ok: true; skipped: string }> {
  const config = getDataManagerConfig();
  if (!config) return { ok: true, skipped: "Google Ads conversion upload env not set" };
  try {
    return await runConversionUpload(createSupabaseConversionStore(admin), createDataManagerClient(config), now);
  } catch (e) {
    throw new Error(messageOf(e));
  }
}

export type LastUpload = { lastSentAt: string | null; sent: number; failed: number };

type LastUploadRow = { status: UploadStatus; sent_at: string | null; created_at: string };

export function summariseLastUpload(rows: LastUploadRow[], now: Date): LastUpload {
  const since = now.getTime() - LOOKBACK_DAYS * DAY_MS;
  const sentAts = rows.filter((r) => r.status === "sent" && r.sent_at).map((r) => r.sent_at!);
  return {
    lastSentAt: sentAts.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null,
    sent: sentAts.filter((at) => Date.parse(at) >= since).length,
    failed: rows.filter((r) => r.status === "failed" && Date.parse(r.created_at) >= since).length,
  };
}

export async function loadLastUpload(admin: SupabaseClient, now: Date = new Date()): Promise<LastUpload> {
  const rows = await selectAll<LastUploadRow>(() =>
    admin.from("ad_conversion_uploads").select("status, sent_at, created_at").order("order_id"),
  );
  return summariseLastUpload(rows, now);
}
