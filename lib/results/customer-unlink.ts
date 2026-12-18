import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { AdminContext } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { findOrCreateCustomerId, newCustomerFields } from "@/lib/crm/customisation-customer";
import { PILLOW_FOR_KEYS } from "@/lib/customer-pillow/pillow-for";
import { findCustomerByEmail, updateCustomerStats } from "@/lib/ecommerce/customers";
import { readMarketingEmailState } from "@/lib/marketing-consent/consent";
import type { MarketingEmailState } from "@/lib/marketing-consent/state";
import {
  CHANGED,
  CUSTOMER_LINK_ACTION,
  CUSTOMER_UNLINK_ACTION,
  pairOf,
  pillowForFacts,
  putBack,
  RESULT_COLUMNS,
  storedAnswers,
  writeGuarded,
  type ResultRow,
  type Written,
} from "@/lib/results/customer-link-rows";
import { normaliseResultEmail } from "@/lib/results/owner";
import { productLabel } from "@/lib/results/queue-pairs";
import { customerDisplayName } from "@/lib/results/result-customer";

const Before = z.object({
  customer_id: z.string().nullable(),
  customer_email: z.string().nullable(),
  customer_phone: z.string().nullable(),
  pillowFor: z.unknown().optional(),
  sleeperId: z.unknown().optional(),
  pillowForBy: z.unknown().optional(),
});
type Snapshot = z.infer<typeof Before>;

const After = z.object({ customer_id: z.string(), customer_email: z.string().nullable().optional() });

type AuditEntry = { entity_id: string; action: string; before: unknown; after: unknown; created_at: string };

async function linkHistory(admin: SupabaseClient, ids: readonly string[]): Promise<Map<string, AuditEntry[]> | { error: string }> {
  const { data, error } = await admin
    .from("admin_audit_log")
    .select("entity_id, action, before, after, created_at")
    .eq("entity_type", "result")
    .in("entity_id", [...ids])
    .in("action", [CUSTOMER_LINK_ACTION, CUSTOMER_UNLINK_ACTION])
    .order("created_at", { ascending: false });
  if (error) return { error: error.message };
  const byId = new Map<string, AuditEntry[]>();
  for (const entry of (data ?? []) as AuditEntry[]) byId.set(entry.entity_id, [...(byId.get(entry.entity_id) ?? []), entry]);
  return byId;
}

export async function staffLinkedIds(admin: SupabaseClient, ids: readonly string[]): Promise<Set<string>> {
  const linked = new Set<string>();
  for (let i = 0; i < ids.length; i += 150) {
    const history = await linkHistory(admin, ids.slice(i, i + 150));
    if ("error" in history) throw new Error(history.error);
    for (const [id, entries] of history) if (entries[0]?.action === CUSTOMER_LINK_ACTION) linked.add(id);
  }
  return linked;
}

type Undo = { ok: true; account: string; snapshot: Snapshot } | { ok: false; why: "none" | "changed" | "no_record" };

function undoable(member: ResultRow, entries: readonly AuditEntry[]): Undo {
  const latest = entries[0];
  if (!latest || latest.action !== CUSTOMER_LINK_ACTION) return { ok: false, why: "none" };
  const after = After.safeParse(latest.after);
  if (!after.success) return { ok: false, why: "no_record" };
  const account = after.data.customer_id;
  if (member.customer_id !== account) return { ok: false, why: "changed" };
  const linkedEmail = after.data.customer_email;
  if (linkedEmail !== undefined && normaliseResultEmail(member.customer_email) !== normaliseResultEmail(linkedEmail)) {
    return { ok: false, why: "changed" };
  }
  for (const [k, entry] of entries.entries()) {
    const before = Before.safeParse(entry.before);
    if (!before.success) return { ok: false, why: "no_record" };
    const earlier = entries[k + 1];
    const earlierAfter = earlier?.action === CUSTOMER_LINK_ACTION ? After.safeParse(earlier.after) : null;
    const sameAccountBefore = before.data.customer_id === account && earlierAfter?.success && earlierAfter.data.customer_id === account;
    if (!sameAccountBefore) return { ok: true, account, snapshot: before.data };
  }
  return { ok: false, why: "no_record" };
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
};

type Member = { row: ResultRow; snapshot: Snapshot; restoredCustomerId: string | null };

type Plan = UnlinkPreview & { members: Member[]; pairIds: string[]; targetPhone: string | null };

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

export async function planUnlink(admin: SupabaseClient, id: string): Promise<({ ok: true } & Plan) | Refusal> {
  const { data: rowData, error: rowErr } = await admin.from("mp_config_responses").select(RESULT_COLUMNS).eq("id", id).maybeSingle();
  if (rowErr) return refuse(500, rowErr.message);
  if (!rowData) return refuse(404, "Not found");
  const pair = await pairOf(admin, rowData as ResultRow);
  if ("error" in pair) return refuse(500, pair.error);
  if (pair.length === 0) return refuse(409, CHANGED);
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
  if (linked.length === 0) return refuse(409, "This Result wasn't linked to a customer by Staff, so there's nothing to unlink.");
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

  const targetOf = async (snapshot: Snapshot): Promise<(UnlinkPerson & { phone: string | null }) | null> => {
    const known = snapshot.customer_id ? customers.get(snapshot.customer_id) : undefined;
    const email = normaliseResultEmail(snapshot.customer_email);
    if (known) return { customerId: known.id, email: email ?? normaliseResultEmail(known.email)!, name: nameOf(known), phone: known.phone };
    if (!email) return null;
    const found = await findCustomerByEmail(email);
    return found
      ? { customerId: found.id, email, name: customerDisplayName(found) ?? found.email, phone: found.phone ?? null }
      : { customerId: null, email, name: null, phone: null };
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
    const { data: lines, error: linesErr } = await admin.from("order_items").select("kind, customization_snapshot").eq("order_id", orderId);
    if (linesErr) return refuse(500, linesErr.message);
    const otherLine = ((lines ?? []) as { kind: string | null; customization_snapshot: unknown }[]).some((l) => {
      if ((l.kind ?? "goods") === "service") return false;
      const resultId = (l.customization_snapshot as { result_id?: unknown } | null)?.result_id;
      return typeof resultId !== "string" || !pairIds.includes(resultId);
    });
    if (otherLine) return refuse(409, `${named} holds more than this Result, and an Order is never split, so it can't be unlinked.`);
    const points = await orderPoints(admin, orderId, account.id);
    if ("error" in points) return refuse(500, points.error);
    const paid = o.paid_at != null;
    if (!paid && points.pointsApplied) {
      return refuse(409, `${accountName} put Points on ${named}, which isn't paid yet. Cancel the Order, or wait until it's paid, then unlink.`);
    }
    order = { id: o.id, orderNumber: o.order_number, paid, points: points.points, pointsKept: points.kept };
  }

  const target = anchor.target;
  return {
    ok: true,
    account: { id: account.id, email: account.email, name: customerDisplayName(account) },
    target: target ? { customerId: target.customerId, email: target.email, name: target.name } : null,
    targetPhone: anchor.snapshot.customer_phone ?? target?.phone ?? null,
    order,
    resultIds: members.map((m) => m.row.id),
    members,
    pairIds,
  };
}

export function preview(plan: Plan): UnlinkPreview {
  return { account: plan.account, target: plan.target, order: plan.order, resultIds: plan.resultIds };
}

function restoredData(data: unknown, snapshot: Snapshot): Record<string, unknown> {
  const stored = storedAnswers(data);
  for (const key of PILLOW_FOR_KEYS) {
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

type OrderMove = { status: string; points_taken?: number; points_short?: number; entries?: unknown[] };

const ORDER_REFUSED: Record<string, (order: string, account: string) => string> = {
  order_moved: (order, account) => `${order} isn't on ${account}'s account any more, so Unlink can't move it. Reload and check the Order.`,
  other_lines: (order) => `${order} holds more than this Result, and an Order is never split, so it can't be unlinked.`,
  points_applied: (order, account) => `${account} put Points on ${order}, which isn't paid yet. Cancel the Order, or wait until it's paid, then unlink.`,
};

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
      }
    | { error: string; results?: UnlinkedResult[] };
};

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

  const results = (done: readonly Written[]): UnlinkedResult[] =>
    done.map(({ before, patch }) => ({
      id: before.id,
      customerId: (patch.customer_id as string | null) ?? null,
      email: (patch.customer_email as string | null) ?? null,
    }));

  const audit = async (done: readonly Written[], move: OrderMove | null) => {
    for (const { before, patch } of done) {
      const { data, ...contact } = patch;
      await recordAdminAction({
        actor: ctx,
        action: CUSTOMER_UNLINK_ACTION,
        entityType: "result",
        entityId: before.id,
        before: {
          customer_id: before.customer_id,
          customer_email: before.customer_email,
          customer_phone: before.customer_phone,
          ...pillowForFacts(before.data),
        },
        after: {
          ...contact,
          ...pillowForFacts(data),
          account: plan.account.id,
          customer: targetId,
          created,
          dropped: !plan.target,
          pair: plan.pairIds,
          order: plan.order
            ? {
                id: plan.order.id,
                order_number: plan.order.orderNumber,
                paid: plan.order.paid,
                moved: move?.status === "moved",
                from: plan.account.id,
                to: targetId,
                email: plan.target?.email ?? null,
              }
            : null,
          points: move?.status === "moved"
            ? { taken: move.points_taken ?? 0, short: move.points_short ?? 0, entries: move.entries ?? [] }
            : null,
        },
      });
    }
  };

  const written: Written[] = [];
  for (const member of plan.members) {
    const before = { ...member.row };
    const patch = restorePatch(member);
    const outcome = await writeGuarded(admin, member.row, patch);
    if (!outcome.ok) {
      const status = outcome.error ? 500 : 409;
      const stayed = await putBack(admin, written);
      if (stayed.length === 0) return { status, body: { error: outcome.error ?? CHANGED } };
      await audit(stayed, null);
      const kept = stayed.map(({ before }) => productLabel(before)).join(" and ");
      const missed = productLabel(member.row);
      const error = orderName
        ? `The ${kept} was unlinked, but the ${missed} wasn't, so ${orderName} stayed with ${accountName} with its Points. Tell the owner: ${orderName} still needs to move to ${plan.target?.email}.`
        : `The ${kept} was unlinked, but the ${missed} wasn't. Reload, then unlink the ${missed} again.`;
      return { status, body: { error, results: results(stayed) } };
    }
    written.push({ before, patch, updatedAt: outcome.updatedAt });
  }

  let move: OrderMove | null = null;
  if (plan.order && plan.target && targetId) {
    const { data, error } = await admin.rpc("unlink_result_order", {
      p_order_id: plan.order.id,
      p_from: plan.account.id,
      p_to: targetId,
      p_email: plan.target.email,
      p_phone: plan.targetPhone,
      p_result_ids: plan.pairIds,
      p_staff: ctx.email,
    });
    move = error ? null : ((data ?? null) as OrderMove | null);
    if (move?.status !== "moved") {
      const why = error?.message ?? ORDER_REFUSED[move?.status ?? ""]?.(orderName!, accountName) ?? `${orderName} couldn't move.`;
      const status = error || !move ? 500 : 409;
      const stayed = await putBack(admin, written);
      if (stayed.length === 0) return { status, body: { error: why } };
      await audit(stayed, move);
      const kept = stayed.map(({ before }) => productLabel(before)).join(" and ");
      return {
        status,
        body: {
          error: `The ${kept} was unlinked, but ${orderName} didn't move and no Points were taken back. ${why} Tell the owner: ${orderName} still needs to move to ${plan.target.email}.`,
          results: results(stayed),
        },
      };
    }
  }

  await audit(written, move);
  if (move) {
    for (const customerId of [plan.account.id, targetId]) {
      if (customerId) await updateCustomerStats(customerId).catch(() => undefined);
    }
  }
  const marketingEmail = targetId ? await readMarketingEmailState(admin, targetId).catch(() => null) : null;
  return {
    status: 200,
    body: {
      ok: true,
      results: results(written),
      customerId: targetId,
      email: plan.target?.email ?? null,
      created,
      marketingEmail,
      orderNumber: move ? (plan.order?.orderNumber ?? null) : null,
      pointsTaken: move?.points_taken ?? 0,
    },
  };
}
