import { randomUUID } from "node:crypto";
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
import { IN_CHUNK, selectAll, selectAllIn } from "@/lib/supabase/select-all";

const DAY_MS = 24 * 60 * 60 * 1000;
export const LOOKBACK_DAYS = 30;
export const CLICK_WINDOW_DAYS = 90;
export const MAX_ATTEMPTS = 5;
export const CLAIM_STALE_MS = 60 * 60 * 1000;
export const GAVE_UP = `gave up: no confirmed result after ${MAX_ATTEMPTS} attempts`;

export type PaidOrder = {
  id: string;
  order_number: string;
  customer_id: string | null;
  email: string | null;
  total: number | string;
  currency: string | null;
  paid_at: string;
};

export type UploadStatus = "pending" | "sent" | "failed" | "skipped";

export type UploadRow = { order_id: string; status: UploadStatus; attempts: number; claimed_at: string | null };

export type ClickVisit = {
  id: string;
  visitor_id: string;
  started_at: string;
  entry_click_id_kind: string | null;
  entry_click_id: string | null;
  converted_order_id: string | null;
};

export type GoogleClick = { kind: GoogleClickKind; id: string; visitId: string; at: string };

export type PlannedUpload = { order: PaidOrder; click: GoogleClick; prior: UploadRow | null };

export type UploadPlan = {
  send: PlannedUpload[];
  skip: (PlannedUpload & { reason: string })[];
};

export type UploadClaim = {
  order_id: string;
  click_id_kind: GoogleClickKind;
  prior: UploadRow | null;
  status: "pending" | "skipped";
  attempts: number;
  last_error: string | null;
};

export type UploadOutcome = {
  order_id: string;
  status: "sent" | "failed";
  last_error: string | null;
  sent_at: string | null;
};

export function retryable(row: UploadRow | null | undefined, now: Date): boolean {
  if (!row) return true;
  if (row.attempts >= MAX_ATTEMPTS) return false;
  if (row.status === "failed") return true;
  if (row.status !== "pending") return false;
  return !row.claimed_at || now.getTime() - Date.parse(row.claimed_at) > CLAIM_STALE_MS;
}

function googleClickOf(visit: ClickVisit): GoogleClick | null {
  const id = visit.entry_click_id?.trim();
  if (!isGoogleClickKind(visit.entry_click_id_kind) || !id) return null;
  return { kind: visit.entry_click_id_kind, id, visitId: visit.id, at: visit.started_at };
}

function orderNode(orderId: string): string {
  return `order:${orderId}`;
}

function tiedToSomeoneElse(visitor: VisitorPerson | undefined, order: PaidOrder): boolean {
  if (!visitor) return false;
  const email = visitor.email?.trim().toLowerCase();
  return (
    (!!visitor.customer_id && visitor.customer_id !== order.customer_id) ||
    (!!email && email !== normalizeVisitorEmail(order.email))
  );
}

function pushTo<T>(map: Map<string, T[]>, key: string, value: T) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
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
  const visitorById = new Map(input.visitors.map((v) => [v.id, v]));
  const paying = new Map<string, ClickVisit[]>();
  for (const v of input.payingVisits) if (v.converted_order_id) pushTo(paying, v.converted_order_id, v);

  const group = groupVisitorsByPerson([
    ...input.visitors,
    ...input.orders.map((o) => ({ id: orderNode(o.id), email: o.email, customer_id: o.customer_id })),
  ]);
  const visitsByPerson = new Map<string, ClickVisit[]>();
  const visitsByVisitor = new Map<string, ClickVisit[]>();
  for (const v of input.visits) {
    pushTo(visitsByVisitor, v.visitor_id, v);
    const person = group.get(v.visitor_id);
    if (person) pushTo(visitsByPerson, person, v);
  }

  const plan: UploadPlan = { send: [], skip: [] };
  for (const order of input.orders) {
    const paidAt = Date.parse(order.paid_at);
    if (!Number.isFinite(paidAt) || paidAt < since || paidAt > input.now.getTime()) continue;
    const prior = uploads.get(order.id) ?? null;
    if (!retryable(prior, input.now)) continue;
    const payingVisits = paying.get(order.id) ?? [];
    if (payingVisits.length === 0) continue;

    const personVisits = visitsByPerson.get(group.get(orderNode(order.id))!) ?? [];
    const payingVisitorVisits = payingVisits.flatMap((pv) =>
      tiedToSomeoneElse(visitorById.get(pv.visitor_id), order) ? [] : (visitsByVisitor.get(pv.visitor_id) ?? []),
    );
    const earlier = [...personVisits, ...payingVisitorVisits].filter((v) => Date.parse(v.started_at) <= paidAt);
    const click = [...payingVisits, ...earlier]
      .map(googleClickOf)
      .filter((c): c is GoogleClick => c !== null)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    if (!click) continue;

    const planned = { order, click, prior };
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
  visitorsWhere(column: "id" | "customer_id" | "email", values: string[]): Promise<VisitorPerson[]>;
  googleClickVisits(visitorIds: string[]): Promise<ClickVisit[]>;
  claim(claims: UploadClaim[], claim: { id: string; at: string }): Promise<Set<string>>;
  finish(outcomes: UploadOutcome[], claimId: string): Promise<void>;
  giveUpStaleClaims(staleBeforeIso: string): Promise<number>;
};

export type ConversionUploadSummary = {
  ok: true;
  gaveUp: number;
  considered: number;
  claimedElsewhere: number;
  sent: number;
  failed: number;
  skipped: number;
  requests: number;
  errors: string[];
};

function unique(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))];
}

async function loadPeople(
  store: ConversionUploadStore,
  orders: PaidOrder[],
  payingVisitorIds: string[],
): Promise<VisitorPerson[]> {
  const asked = [
    ...(await store.visitorsWhere("customer_id", unique(orders.map((o) => o.customer_id)))),
    ...(await store.visitorsWhere("email", unique(orders.map((o) => normalizeVisitorEmail(o.email))))),
  ];
  const siblings = [
    ...(await store.visitorsWhere("customer_id", unique(asked.map((v) => v.customer_id)))),
    ...(await store.visitorsWhere("email", unique(asked.map((v) => v.email)))),
    ...(await store.visitorsWhere("id", unique(payingVisitorIds))),
  ];
  return [...new Map([...asked, ...siblings].map((v) => [v.id, v])).values()];
}

function messageOf(e: unknown): string {
  return scrubPersonalData(e instanceof Error ? e.message : "Data Manager upload failed");
}

function outcome(item: PlannedUpload, status: "sent" | "failed", at: string, error: string | null): UploadOutcome {
  return { order_id: item.order.id, status, last_error: error, sent_at: status === "sent" ? at : null };
}

async function sendBatch(
  client: DataManagerClient,
  batch: PlannedUpload[],
  at: string,
): Promise<{ outcomes: UploadOutcome[]; requests: number; errors: string[] }> {
  const ingest = (items: PlannedUpload[]) => client.ingestEvents(items.map((i) => toConversionEvent(i.order, i.click)));
  try {
    await ingest(batch);
    return { outcomes: batch.map((i) => outcome(i, "sent", at, null)), requests: 1, errors: [] };
  } catch (e) {
    const message = messageOf(e);
    const named = e instanceof DataManagerError ? new Set(e.eventIndexes) : new Set<number>();
    const rest = batch.filter((_, index) => !named.has(index));
    if (named.size === 0 || rest.length === 0 || rest.length === batch.length) {
      return { outcomes: batch.map((i) => outcome(i, "failed", at, message)), requests: 1, errors: [message] };
    }
    const rejected = batch.filter((_, index) => named.has(index)).map((i) => outcome(i, "failed", at, message));
    try {
      await ingest(rest);
      return { outcomes: [...rejected, ...rest.map((i) => outcome(i, "sent", at, null))], requests: 2, errors: [message] };
    } catch (retryError) {
      const retryMessage = messageOf(retryError);
      return {
        outcomes: [...rejected, ...rest.map((i) => outcome(i, "failed", at, retryMessage))],
        requests: 2,
        errors: [message, retryMessage],
      };
    }
  }
}

function claimOf(item: PlannedUpload, status: "pending" | "skipped", reason: string | null): UploadClaim {
  const attempts = item.prior?.attempts ?? 0;
  return {
    order_id: item.order.id,
    click_id_kind: item.click.kind,
    prior: item.prior,
    status,
    attempts: status === "pending" ? attempts + 1 : attempts,
    last_error: reason,
  };
}

export async function runConversionUpload(
  store: ConversionUploadStore,
  client: DataManagerClient,
  now: Date,
  claimId: string = randomUUID(),
): Promise<ConversionUploadSummary> {
  const nowIso = now.toISOString();
  const gaveUp = await store.giveUpStaleClaims(new Date(now.getTime() - CLAIM_STALE_MS).toISOString());
  const orders = await store.paidOrdersSince(new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS).toISOString());
  const uploads = await store.uploadsFor(orders.map((o) => o.id));
  const uploadOf = new Map(uploads.map((u) => [u.order_id, u]));
  const open = orders.filter((o) => retryable(uploadOf.get(o.id), now));
  const payingVisits = await store.payingVisits(open.map((o) => o.id));
  const paidThrough = new Set(payingVisits.map((v) => v.converted_order_id));
  const linked = open.filter((o) => paidThrough.has(o.id));
  const payingVisitorIds = unique(payingVisits.map((v) => v.visitor_id));
  const visitors = await loadPeople(store, linked, payingVisitorIds);
  const visits = await store.googleClickVisits(unique([...visitors.map((v) => v.id), ...payingVisitorIds]));

  const plan = planUploads({ orders: linked, uploads, payingVisits, visitors, visits, now });
  const claims = [
    ...plan.skip.map((s) => claimOf(s, "skipped", s.reason)),
    ...plan.send.map((s) => claimOf(s, "pending", null)),
  ];
  const won = claims.length > 0 ? await store.claim(claims, { id: claimId, at: nowIso }) : new Set<string>();
  const send = plan.send.filter((s) => won.has(s.order.id));
  const summary: ConversionUploadSummary = {
    ok: true,
    gaveUp,
    considered: claims.length,
    claimedElsewhere: claims.filter((c) => !won.has(c.order_id)).length,
    sent: 0,
    failed: 0,
    skipped: plan.skip.filter((s) => won.has(s.order.id)).length,
    requests: 0,
    errors: [],
  };

  for (let i = 0; i < send.length; i += MAX_EVENTS_PER_REQUEST) {
    const result = await sendBatch(client, send.slice(i, i + MAX_EVENTS_PER_REQUEST), nowIso);
    await store.finish(result.outcomes, claimId);
    summary.requests += result.requests;
    summary.errors.push(...result.errors);
    summary.sent += result.outcomes.filter((o) => o.status === "sent").length;
    summary.failed += result.outcomes.filter((o) => o.status === "failed").length;
  }
  return summary;
}

const CLICK_VISIT_COLUMNS = "id, visitor_id, started_at, entry_click_id_kind, entry_click_id, converted_order_id";
const UPLOADS = "ad_conversion_uploads";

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
        admin.from(UPLOADS).select("order_id, status, attempts, claimed_at").in("order_id", chunk).order("order_id"),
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
    async claim(claims, claim) {
      const won = new Set<string>();
      const row = (c: UploadClaim) => ({
        order_id: c.order_id,
        platform: "google",
        click_id_kind: c.click_id_kind,
        status: c.status,
        attempts: c.attempts,
        last_error: c.last_error,
        sent_at: null,
        claim_id: claim.id,
        claimed_at: claim.at,
      });
      const fresh = claims.filter((c) => !c.prior);
      if (fresh.length > 0) {
        const { data, error } = await admin
          .from(UPLOADS)
          .upsert(fresh.map(row), { onConflict: "order_id", ignoreDuplicates: true })
          .select("order_id");
        if (error) throw new Error(`${UPLOADS} claim: ${error.message}`);
        for (const r of data ?? []) won.add(r.order_id as string);
      }
      for (const c of claims) {
        if (!c.prior) continue;
        const { data, error } = await admin
          .from(UPLOADS)
          .update(row(c))
          .eq("order_id", c.order_id)
          .eq("status", c.prior.status)
          .eq("attempts", c.prior.attempts)
          .select("order_id");
        if (error) throw new Error(`${UPLOADS} claim: ${error.message}`);
        if (data && data.length > 0) won.add(c.order_id);
      }
      return won;
    },
    async finish(outcomes, claimId) {
      const groups = new Map<string, { patch: Omit<UploadOutcome, "order_id">; ids: string[] }>();
      for (const { order_id, ...patch } of outcomes) {
        const key = JSON.stringify(patch);
        const held = groups.get(key);
        if (held) held.ids.push(order_id);
        else groups.set(key, { patch, ids: [order_id] });
      }
      for (const { patch, ids } of groups.values()) {
        for (let i = 0; i < ids.length; i += IN_CHUNK) {
          const { error } = await admin
            .from(UPLOADS)
            .update(patch)
            .in("order_id", ids.slice(i, i + IN_CHUNK))
            .eq("claim_id", claimId)
            .eq("status", "pending");
          if (error) throw new Error(`${UPLOADS} finish: ${error.message}`);
        }
      }
    },
    async giveUpStaleClaims(staleBeforeIso) {
      const { data, error } = await admin
        .from(UPLOADS)
        .update({ status: "failed", last_error: GAVE_UP })
        .eq("status", "pending")
        .gte("attempts", MAX_ATTEMPTS)
        .lt("claimed_at", staleBeforeIso)
        .select("order_id");
      if (error) throw new Error(`${UPLOADS} give up: ${error.message}`);
      return data?.length ?? 0;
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

type LastUploadRow = { status: UploadStatus; sent_at: string | null; created_at: string; claimed_at: string | null };

function unconfirmed(row: LastUploadRow, now: Date): boolean {
  if (row.status === "failed") return true;
  return row.status === "pending" && (!row.claimed_at || now.getTime() - Date.parse(row.claimed_at) > CLAIM_STALE_MS);
}

export function summariseLastUpload(rows: LastUploadRow[], now: Date): LastUpload {
  const since = now.getTime() - LOOKBACK_DAYS * DAY_MS;
  const sentAts = rows.filter((r) => r.status === "sent" && r.sent_at).map((r) => r.sent_at!);
  return {
    lastSentAt: sentAts.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null,
    sent: sentAts.filter((at) => Date.parse(at) >= since).length,
    failed: rows.filter((r) => unconfirmed(r, now) && Date.parse(r.created_at) >= since).length,
  };
}

export async function loadLastUpload(admin: SupabaseClient, now: Date = new Date()): Promise<LastUpload> {
  const rows = await selectAll<LastUploadRow>(() =>
    admin.from(UPLOADS).select("status, sent_at, created_at, claimed_at").order("order_id"),
  );
  return summariseLastUpload(rows, now);
}
