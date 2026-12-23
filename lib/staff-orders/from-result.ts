import type { SupabaseClient } from "@supabase/supabase-js";

import { round2 } from "@/lib/commissions";
import { findOrCreateCustomerId, newCustomerFields } from "@/lib/crm/customisation-customer";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { transitionResult } from "@/lib/result-lifecycle";
import { ASSIGNED_BUILD_COLUMNS, loadAssignedBuild, type AssignedBuildOk } from "@/lib/results/assigned-build";
import { hasAssignedBuild } from "@/lib/results/dropped-assignment";
import { normaliseResultEmail } from "@/lib/results/owner";
import { isCompanion } from "@/lib/results/paired-build";
import { hasEnded } from "@/lib/results/queue-pairs";
import { collectionAddress, isSelfCollectAddress, type CollectLocation } from "@/lib/shipping/self-collect";
import { MIN_CHARGE, discountsNote, PAYABLE_STATUSES, payLinkExpiry } from "@/lib/staff-orders/shared";
import { insertResultOrderItems, type ResultOrderMember } from "@/lib/staff-orders/result-lines";

export type FromResultActor = { userId: string; email: string };

export type OrderFromResult = {
  orderId: string;
  orderNumber: string;
  token: string;
  expiresAt: string;
  total: number;
  locale: Locale;
  resultIds: string[];
  handOverOnPayment: boolean;
};

export type FromResultOutcome =
  | ({ ok: true } & OrderFromResult)
  | { ok: false; status: number; error: string; orderId?: string };

export type FromResultOptions = {
  collectAt?: CollectLocation;
  from?: "review_step" | "dropped_result";
  expectedTotal?: number;
  releasedHold?: string | null;
  carries?: readonly string[];
};

export type Refusal = Extract<FromResultOutcome, { ok: false }>;

export const FROM_RESULT_COLUMNS =
  `${ASSIGNED_BUILD_COLUMNS}, status, source, suggested_size, suggested_tier, suggested_length, payment_intent_id, authorized_amount, order_id, customer_id, customer_email, customer_phone, coupon_id, coupon_code, attribution_source, is_pre_order, data, assigned_at, archived_at, final_amount` as const;

export type FromResultRow = {
  id: string;
  product_type: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  filling_template_id: number | null;
  preference_lines: unknown;
  addon_lines: unknown;
  shipping_method: string | null;
  shipping_address: unknown;
  shipping_rate: number | string | null;
  currency: string | null;
  measured_by_type: string | null;
  coupon_terms: unknown;
  paired_build_id: string | null;
  status: string | null;
  source: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
  payment_intent_id: string | null;
  authorized_amount: number | string | null;
  order_id: string | null;
  customer_id: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  coupon_id: string | null;
  coupon_code: string | null;
  attribution_source: string | null;
  is_pre_order: boolean | null;
  data: unknown;
  assigned_at: string | null;
  archived_at?: string | null;
  final_amount?: number | string | null;
};

const refuse = (status: number, error: string, orderId?: string): Refusal => ({
  ok: false,
  status,
  error,
  ...(orderId ? { orderId } : {}),
});

const liveHoldOf = (row: FromResultRow, opts: FromResultOptions): string | null =>
  row.payment_intent_id && !(opts.from === "dropped_result" && hasEnded(row) && row.payment_intent_id === opts.releasedHold)
    ? row.payment_intent_id
    : null;

export function whyNotPayableInPerson(row: FromResultRow, opts: FromResultOptions = {}): Refusal | null {
  const from = opts.from ?? "review_step";
  const hold = liveHoldOf(row, opts);
  if (row.order_id) return refuse(409, "This customisation already has an order.", row.order_id);
  if (hold) return refuse(409, "This customisation has a card hold, so it is paid by Accept.");
  if (row.source === "staff_assisted") return refuse(409, "An Assisted customisation is paid by its customer from the finish page.");
  if (row.attribution_source === "assist") return refuse(409, "A Partner-assisted customisation keeps its card hold.");
  if (row.authorized_amount != null && from === "review_step") {
    return refuse(409, "A card hold was started for this customisation. Wait for it, or cancel it first.");
  }
  if (hasEnded(row) && from === "review_step") {
    return refuse(409, "This customisation has ended. Record its in-store payment from Dropped on the Results page.");
  }
  const life = transitionResult(
    { status: row.status as "held", filling_template_id: row.filling_template_id, payment_intent_id: hold },
    { action: "order" },
  );
  if (!life.ok) return refuse(409, `This customisation can't be paid at the counter now: ${life.error}.`);
  return null;
}

function recipientOf(row: FromResultRow): string {
  const name = (row.data as { name?: unknown } | null)?.name;
  if (typeof name === "string" && name.trim()) return name.trim();
  return normaliseResultEmail(row.customer_email) ?? "Customer";
}

function collectedAt(row: FromResultRow, at: CollectLocation, recipient: string): FromResultRow {
  return { ...row, shipping_method: null, shipping_rate: null, shipping_address: collectionAddress(at, recipient) };
}

function asBuilt(row: FromResultRow, from: FromResultOptions["from"]): FromResultRow {
  if (from === "dropped_result" && hasAssignedBuild(row)) return row;
  const bolster = row.product_type === "bolster";
  return {
    ...row,
    assigned_size: bolster ? null : row.suggested_size,
    assigned_tier: bolster ? null : row.suggested_tier,
    assigned_length: bolster ? row.suggested_length : null,
  };
}

export function resultOrderTotals(members: ReadonlyArray<{ build: Pick<AssignedBuildOk, "pricing"> }>) {
  const sum = (pick: (p: AssignedBuildOk["pricing"]) => number) =>
    round2(members.reduce((t, m) => t + pick(m.build.pricing), 0));
  return {
    subtotal: sum((p) => p.subtotal),
    shipping: sum((p) => p.shipping),
    tax: sum((p) => p.tax),
    discount: sum((p) => p.lineDiscounts + p.discount),
    total: sum((p) => p.total),
  };
}

async function buyerOf(
  admin: SupabaseClient,
  row: FromResultRow,
): Promise<{ id: string; email: string; phone: string | null; locale: Locale } | null> {
  let customerId = row.customer_id;
  const typed = normaliseResultEmail(row.customer_email);
  if (!customerId) {
    if (!typed) return null;
    const name = (row.data as { name?: unknown } | null)?.name;
    customerId = await findOrCreateCustomerId(
      typed,
      newCustomerFields({ name: typeof name === "string" ? name : null, phone: row.customer_phone }),
    );
  }
  const { data, error } = await admin
    .from("customers")
    .select("id, email, phone, locale")
    .eq("id", customerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const locale = String(data.locale ?? "");
  return {
    id: String(data.id),
    email: typed ?? String(data.email).toLowerCase().trim(),
    phone: row.customer_phone ?? (data.phone as string | null) ?? null,
    locale: isSupportedLocale(locale) ? locale : DEFAULT_LOCALE,
  };
}

type Before = Pick<
  FromResultRow,
  | "status"
  | "payment_intent_id"
  | "assigned_at"
  | "assigned_size"
  | "assigned_tier"
  | "assigned_length"
  | "authorized_amount"
  | "archived_at"
  | "final_amount"
  | "shipping_method"
  | "shipping_rate"
  | "shipping_address"
>;

const beforeOf = (row: FromResultRow): Before => ({
  status: row.status,
  payment_intent_id: row.payment_intent_id,
  assigned_at: row.assigned_at ?? null,
  assigned_size: row.assigned_size,
  assigned_tier: row.assigned_tier,
  assigned_length: row.assigned_length,
  authorized_amount: row.authorized_amount ?? null,
  archived_at: row.archived_at ?? null,
  final_amount: row.final_amount ?? null,
  shipping_method: row.shipping_method,
  shipping_rate: row.shipping_rate,
  shipping_address: row.shipping_address,
});

export type PlannedResultOrder = {
  anchorRow: FromResultRow;
  mateRow: FromResultRow | null;
  before: ReadonlyMap<string, Before>;
  members: Array<ResultOrderMember & { row: FromResultRow }>;
  totals: ReturnType<typeof resultOrderTotals>;
  handOverOnPayment: boolean;
};

export async function planOrderFromResult(
  admin: SupabaseClient,
  resultId: string,
  opts: FromResultOptions = {},
): Promise<({ ok: true } & PlannedResultOrder) | Refusal> {
  const load = async (id: string) =>
    admin.from("mp_config_responses").select(FROM_RESULT_COLUMNS).eq("id", id).maybeSingle();

  const { data: requested, error: loadErr } = await load(resultId);
  if (loadErr) return refuse(500, loadErr.message);
  if (!requested) return refuse(404, "Customisation not found");
  const first = requested as unknown as FromResultRow;
  const anchorRow = isCompanion(first)
    ? ((await load(first.paired_build_id as string)).data as unknown as FromResultRow | null)
    : first;
  if (!anchorRow) return refuse(404, "Customisation not found");
  const notPayable = whyNotPayableInPerson(anchorRow, opts);
  if (notPayable) return notPayable;

  let mateRow: FromResultRow | null = null;
  if (anchorRow.paired_build_id === anchorRow.id) {
    const { data: companions, error } = await admin
      .from("mp_config_responses")
      .select(FROM_RESULT_COLUMNS)
      .eq("paired_build_id", anchorRow.id)
      .neq("id", anchorRow.id);
    if (error) return refuse(500, error.message);
    const endedTogether = (c: FromResultRow) => hasEnded(anchorRow) && hasEnded(c);
    const waiting = ((companions ?? []) as unknown as FromResultRow[]).filter(
      (c) =>
        endedTogether(c) || (!hasEnded(c) && (c.status === "held" || c.status === "awaiting_payment" || c.payment_intent_id)),
    );
    if (waiting.length > 1) return refuse(409, "This Paired build has changed. Reload and try again.");
    mateRow = waiting[0] ?? null;
    if (mateRow) {
      const mateRefusal = whyNotPayableInPerson(mateRow, opts);
      if (mateRefusal) return mateRefusal;
    }
  }

  const originals = [anchorRow, ...(mateRow ? [mateRow] : [])];
  const recipient = recipientOf(anchorRow);
  const rows = originals.map((row) => asBuilt(row, opts.from)).map((row) => (opts.collectAt ? collectedAt(row, opts.collectAt, recipient) : row));
  const members: Array<ResultOrderMember & { row: FromResultRow }> = [];
  for (const row of rows) {
    const build = await loadAssignedBuild(admin, row);
    if (!build.ok) return refuse(400, build.error);
    members.push({ row, build, serviceLines: build.serviceLines });
  }
  const handOverOnPayment =
    isSelfCollectAddress(members[0]!.row.shipping_address) && !members.some((m) => m.row.is_pre_order);
  const totals = resultOrderTotals(members);
  if (totals.total < MIN_CHARGE) {
    return refuse(409, `The total is below the S$${MIN_CHARGE.toFixed(2)} Stripe can take.`);
  }
  return {
    ok: true,
    anchorRow,
    mateRow,
    before: new Map(originals.map((r) => [r.id, beforeOf(r)])),
    members,
    totals,
    handOverOnPayment,
  };
}

const ORDER_CREATED: Record<NonNullable<FromResultOptions["from"]>, { source: string; single: string; pair: string }> = {
  review_step: {
    source: "in_person_result",
    single: "for an in-person customisation. Awaiting payment.",
    pair: "for an in-person Paired build (Mpillow and Mbolster). Awaiting payment.",
  },
  dropped_result: {
    source: "dropped_result_paid_in_store",
    single: "from a Dropped customisation, to record its in-store payment.",
    pair: "from a Dropped Paired build (Mpillow and Mbolster), to record its in-store payment.",
  },
};

export async function createOrderFromResult(
  admin: SupabaseClient,
  resultId: string,
  actor: FromResultActor,
  now: Date = new Date(),
  opts: FromResultOptions = {},
): Promise<FromResultOutcome> {
  const plan = await planOrderFromResult(admin, resultId, opts);
  if (!plan.ok) return plan;
  const { anchorRow, mateRow, before, members, totals, handOverOnPayment } = plan;
  const planned = members.map((m) => m.row.id);
  if (opts.carries && (opts.carries.length !== planned.length || !opts.carries.every((id) => planned.includes(id)))) {
    return refuse(409, "This Paired build has changed. Reload and try again.");
  }
  if (opts.expectedTotal !== undefined && round2(opts.expectedTotal) !== round2(totals.total)) {
    return refuse(
      409,
      `The price is now S$${totals.total.toFixed(2)}, not the S$${opts.expectedTotal.toFixed(2)} shown: Costings changed since this was opened. Open it again to see the new price.`,
    );
  }
  const delivery = (row: Before) =>
    opts.collectAt
      ? { shipping_method: row.shipping_method, shipping_rate: row.shipping_rate, shipping_address: row.shipping_address }
      : {};

  let buyer: Awaited<ReturnType<typeof buyerOf>>;
  try {
    buyer = await buyerOf(admin, anchorRow);
  } catch (err) {
    return refuse(500, err instanceof Error ? err.message : "Could not find the customer");
  }
  if (!buyer) return refuse(400, "Type the customer's email before paying.");

  const { data: order, error: orderErr } = await admin
    .from("orders")
    .insert({
      order_number: "",
      customer_id: buyer.id,
      email: buyer.email,
      phone: buyer.phone,
      status: "pending",
      currency: anchorRow.currency ?? "SGD",
      subtotal: totals.subtotal,
      shipping_amount: totals.shipping,
      tax_amount: totals.tax,
      discount_amount: totals.discount,
      coupon_id: anchorRow.coupon_id,
      coupon_code: anchorRow.coupon_code,
      total: totals.total,
      shipping_address: members[0]!.row.shipping_address,
      hand_over_on_payment: handOverOnPayment,
      payment_method: "stripe",
      locale: buyer.locale,
    })
    .select("id, order_number")
    .single();
  if (orderErr || !order) return refuse(500, orderErr?.message ?? "Failed to create the order");
  const orderId = order.id as string;
  const memberIds = members.map((m) => m.row.id);

  const giveBack = async (onlyStatus?: string) => {
    for (const id of memberIds) {
      const was = before.get(id)!;
      if (was.authorized_amount != null) {
        let amount = admin
          .from("mp_config_responses")
          .update({ authorized_amount: was.authorized_amount })
          .eq("id", id)
          .eq("order_id", orderId)
          .is("authorized_amount", null);
        if (onlyStatus) amount = amount.eq("status", onlyStatus);
        await amount;
      }
      let back = admin
        .from("mp_config_responses")
        .update({
          status: was.status,
          payment_intent_id: was.payment_intent_id,
          order_id: null,
          final_amount: was.final_amount ?? null,
          assigned_at: was.assigned_at,
          assigned_size: was.assigned_size,
          assigned_tier: was.assigned_tier,
          assigned_length: was.assigned_length,
          ...delivery(was),
        })
        .eq("id", id)
        .eq("order_id", orderId);
      if (onlyStatus) back = back.eq("status", onlyStatus);
      const { data: reverted } = await back.select("id");
      if (was.archived_at && reverted?.length) {
        await admin
          .from("mp_config_responses")
          .update({ archived_at: was.archived_at })
          .eq("id", id)
          .is("order_id", null)
          .eq("status", String(was.status))
          .is("archived_at", null);
      }
    }
  };

  let claimTried = false;
  const undo = async (status: number, error: string): Promise<FromResultOutcome> => {
    if (claimTried) {
      await giveBack();
      const { data: stillClaimed, error: readErr } = await admin.from("mp_config_responses").select("id").eq("order_id", orderId);
      if (readErr) {
        return refuse(
          status,
          `${error} Order ${String(order.order_number)} was made and it couldn't be confirmed that its customisation was put back, so the Order is kept unpaid. Don't take payment on it yet: open the Result first. If the Result shows this Order, open the Order and press Mark as paid, or cancel it. If it doesn't, cancel the Order.`,
          orderId,
        );
      }
      if (stillClaimed?.length) {
        return refuse(
          status,
          `${error} Order ${String(order.order_number)} was made but its customisation could not be put back, so the Order is kept unpaid: open it and press Mark as paid, or cancel it.`,
          orderId,
        );
      }
    }
    await admin.from("orders").delete().eq("id", orderId);
    return refuse(status, error);
  };

  const items = await insertResultOrderItems(admin, orderId, members);
  if (!items.ok) return undo(500, items.error);

  const expiresAt = payLinkExpiry(now).toISOString();
  const { data: link, error: linkErr } = await admin
    .from("order_payment_links")
    .insert({ order_id: orderId, expires_at: expiresAt, created_by: actor.userId, created_by_email: actor.email })
    .select("token")
    .single();
  if (linkErr || !link) return undo(500, linkErr?.message ?? "Failed to create the payment link");

  const life = transitionResult(
    { status: "held", filling_template_id: anchorRow.filling_template_id, payment_intent_id: null },
    { action: "order" },
  );
  if (!life.ok) return undo(500, life.error);
  const changed = "This customisation changed while its order was being made. Reload and try again.";
  const claimedFrom = [...new Set([...before.values()].map((was) => String(was.status)))];
  // ponytail: one statement claims both builds of a pair, so a card cannot land between two claims, but it checks only status, not each build's updated_at, so a Save assignment on a Dropped Result in another tab in the same instant is not refused: the Order is built as planned and the Result keeps the newer layout. Upgrade: claim through an RPC that checks every build's updated_at in one transaction.
  const heldBefore = [...new Set([...before.values()].map((was) => was.payment_intent_id ?? null))];
  const released = heldBefore.length === 1 ? heldBefore[0] : undefined;
  if (released === undefined || (released !== null && released !== opts.releasedHold)) return undo(409, changed);
  const anyBuild = admin
    .from("mp_config_responses")
    .update({ status: life.status, order_id: orderId, assigned_at: now.toISOString(), payment_intent_id: null })
    .in("id", memberIds)
    .in("status", claimedFrom);
  const claiming = opts.from === "dropped_result" ? anyBuild.is("topup_paid_at", null) : anyBuild;
  claimTried = true;
  const { data: claimed, error: claimErr } = await (released ? claiming.eq("payment_intent_id", released) : claiming.is("payment_intent_id", null))
    .is("order_id", null)
    .select("id");
  if (claimErr) return undo(500, claimErr.message);
  if (claimed?.length !== memberIds.length) return undo(409, changed);
  for (const m of members) {
    let fill = admin
      .from("mp_config_responses")
      .update({
        assigned_size: m.row.assigned_size,
        assigned_tier: m.row.assigned_tier,
        assigned_length: m.row.assigned_length,
        final_amount: round2(m.build.pricing.total),
        authorized_amount: null,
        ...delivery(m.row),
      })
      .eq("id", m.row.id)
      .eq("order_id", orderId);
    fill = m.row.authorized_amount == null ? fill.is("authorized_amount", null) : fill.eq("authorized_amount", m.row.authorized_amount);
    fill = m.row.customer_id == null ? fill.is("customer_id", null) : fill.eq("customer_id", m.row.customer_id);
    fill = m.row.customer_email == null ? fill.is("customer_email", null) : fill.eq("customer_email", m.row.customer_email);
    const { data: done, error: fillErr } = await fill.select("id");
    if (fillErr) return undo(500, fillErr.message);
    if (!done?.length) return undo(409, changed);
  }

  const { data: still, error: stillErr } = await admin.from("orders").select("status, paid_at").eq("id", orderId).maybeSingle();
  if (stillErr || !still || still.paid_at || !PAYABLE_STATUSES.has(String(still.status))) {
    await giveBack(life.status);
    return refuse(409, "Its order was closed while it was being made. Press Pay again.");
  }

  const discounts = discountsNote(
    members.flatMap((m) =>
      m.build.lines.flatMap((l) =>
        l.discount ? [{ name: m.build.nameByItem.get(l.item_id) ?? `Item #${l.item_id}`, discount: l.discount }] : [],
      ),
    ),
  );
  const said = ORDER_CREATED[opts.from ?? "review_step"];
  await admin.from("order_timeline").insert({
    order_id: orderId,
    event_type: "order_created",
    message: `Order made by ${actor.email} ${mateRow ? said.pair : said.single}${discounts ? ` Line discounts: ${discounts.text}.` : ""}`,
    metadata: {
      source: said.source,
      result_id: anchorRow.id,
      ...(mateRow ? { paired_result_id: mateRow.id } : {}),
      created_by: actor.email,
      ...(discounts ? { line_discounts: discounts.metadata } : {}),
    },
  });

  return {
    ok: true,
    orderId,
    orderNumber: String(order.order_number),
    token: String(link.token),
    expiresAt,
    total: totals.total,
    locale: buyer.locale,
    resultIds: memberIds,
    handOverOnPayment,
  };
}
