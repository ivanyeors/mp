import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { AdminContext } from "@/lib/auth/admin";
import { adminActionRecorded } from "@/lib/auth/audit";
import { findOrCreateCustomerId, newCustomerFields } from "@/lib/crm/customisation-customer";
import { PILLOW_FOR_KEYS } from "@/lib/customer-pillow/pillow-for";
import { findCustomerByEmail, updateCustomerStats } from "@/lib/ecommerce/customers";
import { readMarketingEmailState } from "@/lib/marketing-consent/consent";
import type { MarketingEmailState } from "@/lib/marketing-consent/state";
import {
  CHANGED,
  CUSTOMER_LINK_ACTION,
  CUSTOMER_UNLINK_ACTION,
  inDropped,
  linkHistory,
  pairOf,
  pillowForFacts,
  RESULT_COLUMNS,
  storedAnswers,
  type AuditEntry,
  type ResultRow,
} from "@/lib/results/customer-link-rows";
import { LINK_MARKS, linkMarksOf, normaliseResultEmail } from "@/lib/results/owner";
import { productLabel } from "@/lib/results/queue-pairs";
import { customerDisplayName } from "@/lib/results/result-customer";
import { withPairedBuild } from "@/lib/results/staff-work-vocabulary";

const Before = z.object({
  customer_id: z.string().nullable(),
  customer_email: z.string().nullable(),
  customer_phone: z.string().nullable(),
  pillowFor: z.unknown().optional(),
  sleeperId: z.unknown().optional(),
  pillowForBy: z.unknown().optional(),
  linkedEmail: z.unknown().optional(),
  linkedPhone: z.unknown().optional(),
  account_marketing_email: z.string().nullable().optional(),
});
type Snapshot = z.infer<typeof Before>;

const After = z.object({
  customer_id: z.string(),
  customer_email: z.string().nullable().optional(),
  marketing_box: z.boolean().optional(),
  account_marketing_email: z.string().nullable().optional(),
});

type Undo =
  | { ok: true; account: string; snapshot: Snapshot; consentGiven: boolean }
  | { ok: false; why: "none" | "same" | "changed" | "no_record" };

function consentGiven(entry: AuditEntry): boolean {
  const before = Before.safeParse(entry.before);
  const after = After.safeParse(entry.after);
  if (!after.success || after.data.marketing_box !== true) return false;
  const was = before.success ? before.data.account_marketing_email : undefined;
  return was == null || was !== after.data.account_marketing_email;
}

type Chain = { account: string; snapshot: Snapshot; links: readonly AuditEntry[] };

function linkChain(entries: readonly AuditEntry[]): Chain | { why: "none" | "no_record" } {
  const latest = entries[0];
  if (!latest || latest.action !== CUSTOMER_LINK_ACTION) return { why: "none" };
  const after = After.safeParse(latest.after);
  if (!after.success) return { why: "no_record" };
  const account = after.data.customer_id;
  for (const [k, entry] of entries.entries()) {
    const before = Before.safeParse(entry.before);
    if (!before.success) return { why: "no_record" };
    const earlier = entries[k + 1];
    const earlierAfter = earlier?.action === CUSTOMER_LINK_ACTION ? After.safeParse(earlier.after) : null;
    const sameAccountBefore = before.data.customer_id === account && earlierAfter?.success && earlierAfter.data.customer_id === account;
    if (!sameAccountBefore) return { account, snapshot: before.data, links: entries.slice(0, k + 1) };
  }
  return { why: "no_record" };
}

function changedAccount({ account, snapshot, links }: Chain): boolean {
  if (snapshot.customer_id) return snapshot.customer_id !== account;
  const written = links.flatMap((entry) => {
    const after = After.safeParse(entry.after);
    return after.success && after.data.customer_email != null ? [after.data.customer_email] : [];
  })[0];
  return written !== undefined && normaliseResultEmail(snapshot.customer_email) !== normaliseResultEmail(written);
}

function undoable(member: ResultRow, entries: readonly AuditEntry[]): Undo {
  const chain = linkChain(entries);
  if ("why" in chain) return { ok: false, why: chain.why };
  if (member.customer_id !== chain.account) return { ok: false, why: "changed" };
  const linkedEmail = After.parse(entries[0]!.after).customer_email;
  if (linkedEmail !== undefined && normaliseResultEmail(member.customer_email) !== normaliseResultEmail(linkedEmail)) {
    return { ok: false, why: "changed" };
  }
  if (!changedAccount(chain)) return { ok: false, why: "same" };
  return { ok: true, account: chain.account, snapshot: chain.snapshot, consentGiven: chain.links.some(consentGiven) };
}

export async function staffLinkedIds(admin: SupabaseClient, ids: readonly string[]): Promise<Set<string>> {
  const linked = new Set<string>();
  for (let i = 0; i < ids.length; i += 150) {
    const history = await linkHistory(admin, ids.slice(i, i + 150));
    if ("error" in history) throw new Error(history.error);
    for (const [id, entries] of history) {
      const chain = linkChain(entries);
      if (!("why" in chain) && changedAccount(chain)) linked.add(id);
    }
  }
  return linked;
}

type CustomerRow = { id: string; email: string; first_name: string | null; last_name: string | null; phone: string | null };

const CUSTOMER_COLUMNS = "id, email, first_name, last_name, phone";

export type UnlinkPerson = { customerId: string | null; email: string; name: string | null };

export type UnlinkOrder = { id: string; orderNumber: string | null; paid: boolean; points: number; pointsKept: number };

export type UnlinkPreview = {
  account: { id: string; email: string; name: string | null };
  target: UnlinkPerson | null;
  order: UnlinkOrder | null;
  resultIds: string[];
  consentStays: boolean;
};

type Member = { row: ResultRow; snapshot: Snapshot; restoredCustomerId: string | null };

type Plan = UnlinkPreview & { members: Member[]; pairIds: string[] };

export type Refusal = { ok: false; status: number; error: string };

const refuse = (status: number, error: string): Refusal => ({ ok: false, status, error });

const nameOf = (c: CustomerRow) => customerDisplayName(c) ?? c.email;

type LedgerRow = { id: string; customer_id: string; kind: string; points: number; refund_id: string | null };

async function orderPoints(
  admin: SupabaseClient,
  orderId: string,
  accountId: string,
): Promise<{ points: number; kept: number; pointsApplied: boolean } | { error: string }> {
  const [entriesRes, pendingRes, balanceRes] = await Promise.all([
    admin.from("points_ledger").select("id, customer_id, kind, points, refund_id").eq("order_id", orderId),
    admin.from("points_order_candidates").select("customer_id, points").eq("order_id", orderId),
    admin.from("points_ledger").select("points").eq("customer_id", accountId),
  ]);
  const error = entriesRes.error ?? pendingRes.error ?? balanceRes.error;
  if (error) return { error: error.message };
  const entries = (entriesRes.data ?? []) as LedgerRow[];
  const takenBack = new Set(
    entries.filter((e) => e.kind === "clawback" && e.refund_id?.startsWith("unlink:")).map((e) => e.refund_id!.slice("unlink:".length)),
  );
  const mine = entries.filter((e) => e.customer_id === accountId);
  const refunded = mine
    .filter((e) => e.kind === "clawback" && !e.refund_id?.startsWith("unlink:"))
    .reduce((sum, e) => sum + Number(e.points), 0);
  const earn = mine.find((e) => e.kind === "earn" && !takenBack.has(e.id));
  const earned = earn ? Math.max(Number(earn.points) + refunded, 0) : 0;
  const pending = entries.some((e) => e.kind === "earn")
    ? 0
    : ((pendingRes.data ?? []) as { customer_id: string; points: number }[])
        .filter((c) => c.customer_id === accountId)
        .reduce((sum, c) => sum + Number(c.points), 0);
  const named = mine
    .filter((e) => e.kind === "pillow_named" && !takenBack.has(e.id))
    .reduce((sum, e) => sum + Number(e.points), 0);
  const available = Math.max(((balanceRes.data ?? []) as { points: number }[]).reduce((sum, e) => sum + Number(e.points), 0), 0);
  const owed = earned + pending + named;
  const points = Math.min(owed, available + pending);
  const pointsApplied = entries.some((e) => e.kind === "spend") && !entries.some((e) => e.kind === "spend_release");
  return { points, kept: owed - points, pointsApplied };
}

const ACCEPTING =
  "This Result's Order is being made right now: it was accepted and its Order isn't finished. Once it is (or Finish this Order has run), unlink it.";

const beingAccepted = (row: ResultRow) => row.status === "accepted";

const tiedOnAccount = (what: string) => (order: string, account: string) =>
  `${order} has ${what} on ${account}'s account, which would stay there without its Order, so it can't be unlinked. Ask the owner to move it by hand.`;

const ORDER_REFUSED: Record<string, (order: string, account: string) => string> = {
  order_moved: (order, account) => `${order} isn't on ${account}'s account any more, so Unlink can't move it. Reload and check the Order.`,
  other_lines: (order) => `${order} holds more than this Result, and an Order is never split, so it can't be unlinked.`,
  points_applied: (order, account) => `${account} put Points on ${order}, which isn't paid yet. Cancel the Order, or wait until it's paid, then unlink.`,
  returns: tiedOnAccount("a return request"),
  readjustments: tiedOnAccount("a readjustment booking"),
  reviews: tiedOnAccount("a Shop review"),
  review_requests: tiedOnAccount("a review request sent"),
};

async function tiedTo(
  admin: SupabaseClient,
  orderId: string,
  lineIds: readonly string[],
): Promise<keyof typeof ORDER_REFUSED | null | { error: string }> {
  const none = { data: [], error: null };
  const [returns, readjusted, feeFor, reviews, asked] = await Promise.all([
    admin.from("rma_requests").select("id").eq("order_id", orderId),
    lineIds.length > 0 ? admin.from("readjustment_bookings").select("id").in("order_item_id", [...lineIds]) : none,
    admin.from("readjustment_bookings").select("id").eq("fee_order_id", orderId),
    admin.from("product_reviews").select("id").eq("order_id", orderId),
    admin.from("customer_review_requests").select("customer_id").eq("order_id", orderId),
  ]);
  const error = returns.error ?? readjusted.error ?? feeFor.error ?? reviews.error ?? asked.error;
  if (error) return { error: error.message };
  if (returns.data?.length) return "returns";
  if (readjusted.data?.length || feeFor.data?.length) return "readjustments";
  if (reviews.data?.length) return "reviews";
  if (asked.data?.length) return "review_requests";
  return null;
}

export async function planUnlink(admin: SupabaseClient, id: string): Promise<({ ok: true } & Plan) | Refusal> {
  const { data: rowData, error: rowErr } = await admin.from("mp_config_responses").select(RESULT_COLUMNS).eq("id", id).maybeSingle();
  if (rowErr) return refuse(500, rowErr.message);
  if (!rowData) return refuse(404, "Not found");
  const pair = await pairOf(admin, rowData as ResultRow);
  if ("error" in pair) return refuse(500, pair.error);
  if (pair.length === 0) return refuse(409, CHANGED);
  if (pair.some(beingAccepted)) return refuse(409, ACCEPTING);
  const pairIds = pair.map((m) => m.id);

  const history = await linkHistory(admin, pairIds);
  if ("error" in history) return refuse(500, history.error);
  const undos = pair.map((row) => ({ row, undo: undoable(row, history.get(row.id) ?? []) }));
  if (undos.some(({ undo }) => !undo.ok && undo.why === "changed")) {
    return refuse(409, "This Result changed after it was linked, so Unlink can't tell what to put back.");
  }
  if (undos.some(({ undo }) => !undo.ok && undo.why === "no_record")) {
    return refuse(409, "There's no record of what this Result held before it was linked, so it can't be unlinked.");
  }
  const linked = undos.flatMap(({ row, undo }) => (undo.ok ? [{ row, ...undo }] : []));
  if (linked.length === 0) {
    return undos.some(({ undo }) => !undo.ok && undo.why === "same")
      ? refuse(409, "Its link didn't change whose Result it is, so there's nothing to unlink.")
      : refuse(409, "This Result wasn't linked to a customer by Staff, so there's nothing to unlink.");
  }
  const accountIds = [...new Set(linked.map((m) => m.account))];
  if (accountIds.length > 1) return refuse(409, "The builds of this pair are linked to different customers, so they can't be unlinked as one.");

  const earlierIds = [...new Set(linked.map((m) => m.snapshot.customer_id).filter((v): v is string => Boolean(v)))];
  const { data: customerData, error: customerErr } = await admin
    .from("customers")
    .select(CUSTOMER_COLUMNS)
    .in("id", [accountIds[0]!, ...earlierIds]);
  if (customerErr) return refuse(500, customerErr.message);
  const customers = new Map(((customerData ?? []) as CustomerRow[]).map((c) => [c.id, c]));
  const account = customers.get(accountIds[0]!);
  if (!account) return refuse(409, CHANGED);
  const accountName = nameOf(account);

  const targetOf = async (snapshot: Snapshot): Promise<UnlinkPerson | null> => {
    const known = snapshot.customer_id ? customers.get(snapshot.customer_id) : undefined;
    const email = normaliseResultEmail(snapshot.customer_email);
    if (known) return { customerId: known.id, email: email ?? normaliseResultEmail(known.email)!, name: nameOf(known) };
    if (!email) return null;
    const found = await findCustomerByEmail(email);
    return found ? { customerId: found.id, email, name: customerDisplayName(found) ?? found.email } : { customerId: null, email, name: null };
  };
  const members: (Member & { target: Awaited<ReturnType<typeof targetOf>> })[] = [];
  for (const m of linked) {
    const target = await targetOf(m.snapshot);
    if (target?.customerId === account.id) {
      return refuse(409, `This Result was already ${accountName}'s by its email before it was linked, so there's nowhere else to put it.`);
    }
    const restoredCustomerId = m.snapshot.customer_id && customers.has(m.snapshot.customer_id) ? m.snapshot.customer_id : null;
    members.push({ row: m.row, snapshot: m.snapshot, restoredCustomerId, target });
  }
  const anchor = members[0]!;

  const orderIds = [...new Set(pair.map((m) => m.order_id).filter((v): v is string => Boolean(v)))];
  if (orderIds.length > 1) return refuse(409, "The builds of this pair are on different Orders, so they can't be unlinked as one.");
  let order: UnlinkOrder | null = null;
  if (orderIds.length === 1) {
    const orderId = orderIds[0]!;
    const { data: orderData, error: orderErr } = await admin
      .from("orders")
      .select("id, order_number, customer_id, paid_at")
      .eq("id", orderId)
      .maybeSingle();
    if (orderErr) return refuse(500, orderErr.message);
    if (!orderData) return refuse(409, CHANGED);
    const o = orderData as { id: string; order_number: string | null; customer_id: string | null; paid_at: string | null };
    const named = `Order ${o.order_number ?? ""}`.trim();
    const notLinked = pair.find((m) => m.order_id === orderId && !members.some((l) => l.row.id === m.id));
    if (notLinked) {
      return refuse(409, `The ${productLabel(notLinked)} on the same Order wasn't linked to ${accountName}, so ${named} can't move.`);
    }
    if (members.some((m) => !m.target)) {
      return refuse(409, `This Result had no email before it was linked, and ${named} must keep one, so it stays with ${accountName}.`);
    }
    if (new Set(members.map((m) => `${m.target!.customerId ?? ""}|${m.target!.email}`)).size > 1) {
      return refuse(409, `The builds of this pair had different emails before the link, and ${named} can't go to both.`);
    }
    if (o.customer_id !== account.id) {
      return refuse(409, `${named} isn't on ${accountName}'s account any more, so Unlink can't move it. Reload and check the Order.`);
    }
    const { data: lineData, error: linesErr } = await admin
      .from("order_items")
      .select("id, kind, customization_snapshot")
      .eq("order_id", orderId);
    if (linesErr) return refuse(500, linesErr.message);
    const lines = (lineData ?? []) as { id: string; kind: string | null; customization_snapshot: unknown }[];
    const memberIds = members.map((m) => m.row.id);
    const otherLine = lines.some((l) => {
      if ((l.kind ?? "goods") === "service") return false;
      const resultId = (l.customization_snapshot as { result_id?: unknown } | null)?.result_id;
      return typeof resultId !== "string" || !memberIds.includes(resultId);
    });
    if (otherLine) return refuse(409, ORDER_REFUSED.other_lines!(named, accountName));
    const tied = await tiedTo(admin, orderId, lines.map((l) => l.id));
    if (tied !== null && typeof tied === "object") return refuse(500, tied.error);
    if (tied) return refuse(409, ORDER_REFUSED[tied]!(named, accountName));
    const points = await orderPoints(admin, orderId, account.id);
    if ("error" in points) return refuse(500, points.error);
    const paid = o.paid_at != null;
    if (!paid && points.pointsApplied) return refuse(409, ORDER_REFUSED.points_applied!(named, accountName));
    order = { id: o.id, orderNumber: o.order_number, paid, points: points.points, pointsKept: points.kept };
  }
  if (!order && members.some((m) => !m.target) && !pair.every(inDropped)) {
    return refuse(
      409,
      `This Result had no email before it was linked, and only a Result still in Dropped can go back to no one. It's past Dropped now, so it stays with ${accountName}.`,
    );
  }

  return {
    ok: true,
    account: { id: account.id, email: account.email, name: customerDisplayName(account) },
    target: anchor.target,
    order,
    resultIds: members.map((m) => m.row.id),
    consentStays: linked.some((m) => m.consentGiven),
    members,
    pairIds,
  };
}

export function preview(plan: Plan): UnlinkPreview {
  return { account: plan.account, target: plan.target, order: plan.order, resultIds: plan.resultIds, consentStays: plan.consentStays };
}

function restoredData(data: unknown, snapshot: Snapshot): Record<string, unknown> {
  const stored = storedAnswers(data);
  for (const key of [...PILLOW_FOR_KEYS, ...LINK_MARKS]) {
    if (snapshot[key] == null) delete stored[key];
    else stored[key] = snapshot[key];
  }
  return stored;
}

function restorePatch(member: Member): Record<string, unknown> {
  return {
    customer_id: member.restoredCustomerId,
    customer_email: member.snapshot.customer_email,
    customer_phone: member.snapshot.customer_phone,
    data: restoredData(member.row.data, member.snapshot),
  };
}

type Moved = { status: string; points_taken?: number; points_short?: number; entries?: unknown[] };

export type UnlinkedResult = { id: string; customerId: string | null; email: string | null };

export type UnlinkOutcome = {
  status: number;
  body:
    | {
        ok: true;
        results: UnlinkedResult[];
        customerId: string | null;
        email: string | null;
        created: boolean;
        marketingEmail: MarketingEmailState | null;
        orderNumber: string | null;
        pointsTaken: number;
        notice: string | null;
      }
    | { error: string };
};

const NOT_ANSWERED =
  "The database didn't answer, so it isn't known whether Unlink went through. Reload the Result and check it before trying again.";

async function wentThrough(admin: SupabaseClient, plan: Plan, targetId: string | null): Promise<Moved | false | null> {
  if (plan.order) {
    const [orderRes, ledgerRes] = await Promise.all([
      admin.from("orders").select("customer_id").eq("id", plan.order.id).maybeSingle(),
      admin.from("points_ledger").select("customer_id, kind, points, refund_id").eq("order_id", plan.order.id),
    ]);
    if (orderRes.error || !orderRes.data) return null;
    if ((orderRes.data as { customer_id: string | null }).customer_id !== targetId) return false;
    const taken = ledgerRes.error
      ? plan.order.points
      : -((ledgerRes.data ?? []) as LedgerRow[])
          .filter((e) => e.customer_id === plan.account.id && e.kind === "clawback" && e.refund_id?.startsWith("unlink:"))
          .reduce((sum, e) => sum + Number(e.points), 0);
    return { status: "unlinked", points_taken: taken };
  }
  const anchor = plan.members[0]!;
  const { data, error } = await admin.from("mp_config_responses").select("customer_id, customer_email").eq("id", anchor.row.id).maybeSingle();
  if (error || !data) return null;
  const now = data as { customer_id: string | null; customer_email: string | null };
  return now.customer_id === anchor.restoredCustomerId && now.customer_email === anchor.snapshot.customer_email
    ? { status: "unlinked", points_taken: 0 }
    : false;
}

export async function unlinkResult(admin: SupabaseClient, ctx: AdminContext, id: string): Promise<UnlinkOutcome> {
  const planned = await planUnlink(admin, id);
  if (!planned.ok) return { status: planned.status, body: { error: planned.error } };
  const plan = planned;
  const accountName = plan.account.name ?? plan.account.email;
  const orderName = plan.order ? `Order ${plan.order.orderNumber ?? ""}`.trim() : null;

  let targetId = plan.target?.customerId ?? null;
  let created = false;
  if (plan.target && !targetId) {
    try {
      const name = storedAnswers(plan.members[0]!.row.data).name;
      targetId = await findOrCreateCustomerId(
        plan.target.email,
        newCustomerFields({ name: typeof name === "string" ? name : null, phone: plan.members[0]!.snapshot.customer_phone }),
      );
      created = true;
    } catch (e) {
      return { status: 500, body: { error: e instanceof Error ? e.message : "Couldn't make the customer for the earlier email." } };
    }
  }

  const writes = plan.members.map((member) => ({
    id: member.row.id,
    pairedBuildId: member.row.paired_build_id,
    was: { status: member.row.status, customer_email: member.row.customer_email, updated_at: member.row.updated_at },
    set: restorePatch(member),
    seen: {
      customer_id: member.row.customer_id,
      customer_email: member.row.customer_email,
      customer_phone: member.row.customer_phone,
      ...pillowForFacts(member.row.data),
      ...linkMarksOf(member.row.data),
    },
  }));
  const { data, error } = await admin.rpc("unlink_result", {
    p_results: writes.map(({ id, was, set }) => ({ id, was, set })),
    p_account: plan.account.id,
    p_order_id: plan.order?.id ?? null,
    p_to: plan.order ? targetId : null,
    p_email: plan.order ? (plan.target?.email ?? null) : null,
    p_staff: ctx.email,
  });
  const notices: string[] = [];
  let moved = (data ?? null) as Moved | null;
  if (error) {
    const went = await wentThrough(admin, plan, targetId);
    if (went === null) return { status: 500, body: { error: NOT_ANSWERED } };
    if (!went) return { status: 500, body: { error: `Unlink didn't go through, and nothing changed: ${error.message}. Try again.` } };
    moved = went;
    notices.push(
      orderName
        ? `The database didn't confirm it, but it went through: ${orderName} is on ${plan.target?.email}'s account.`
        : "The database didn't confirm it, but it went through.",
    );
  }
  if (moved?.status !== "unlinked") {
    const why = moved?.status === "changed" ? CHANGED : moved?.status === "accepting" ? ACCEPTING : ORDER_REFUSED[moved?.status ?? ""]?.(orderName ?? "Its Order", accountName);
    return why ? { status: 409, body: { error: why } } : { status: 500, body: { error: "Unlink couldn't tell what happened. Reload the Result and check it." } };
  }

  let audited = true;
  for (const { id: entityId, pairedBuildId, set, seen } of writes) {
    const { data: answers, ...contact } = set;
    const recorded = await adminActionRecorded({
      actor: ctx,
      action: CUSTOMER_UNLINK_ACTION,
      entityType: "result",
      entityId,
      before: seen,
      after: withPairedBuild({
        ...contact,
        ...pillowForFacts(answers),
        account: plan.account.id,
        customer: targetId,
        created,
        dropped: !plan.target,
        pair: plan.pairIds,
        consent_kept: plan.consentStays,
        order: plan.order
          ? {
              id: plan.order.id,
              order_number: plan.order.orderNumber,
              paid: plan.order.paid,
              moved: true,
              from: plan.account.id,
              to: targetId,
              email: plan.target?.email ?? null,
            }
          : null,
        points: plan.order
          ? { taken: moved.points_taken ?? 0, short: moved.points_short ?? 0, entries: moved.entries ?? [] }
          : null,
      }, pairedBuildId),
    });
    audited &&= recorded;
  }
  if (!audited) {
    notices.push("Its Audit Log entry couldn't be written, so there's no record of who unlinked it. Tell the owner.");
  }
  if (plan.order) {
    for (const customerId of [plan.account.id, targetId]) {
      if (customerId) await updateCustomerStats(customerId).catch(() => undefined);
    }
  }
  const marketingEmail = targetId ? await readMarketingEmailState(admin, targetId).catch(() => null) : null;
  return {
    status: 200,
    body: {
      ok: true,
      results: writes.map(({ id: resultId, set }) => ({
        id: resultId,
        customerId: (set.customer_id as string | null) ?? null,
        email: (set.customer_email as string | null) ?? null,
      })),
      customerId: targetId,
      email: plan.target?.email ?? null,
      created,
      marketingEmail,
      orderNumber: plan.order?.orderNumber ?? null,
      pointsTaken: moved.points_taken ?? 0,
      notice: notices.length > 0 ? notices.join(" ") : null,
    },
  };
}
