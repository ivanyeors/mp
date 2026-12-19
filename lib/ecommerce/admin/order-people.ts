import type { SupabaseClient } from "@supabase/supabase-js";

import { pillowForOf } from "@/lib/customer-pillow/pillow-for";
import { holderName, personName } from "@/lib/customer-pillow/staff";
import { UUID } from "@/lib/customer-pillow/staff-server";
import { classifyOrderLine, type OrderLineRow } from "@/lib/readjustment/purchases";
import { loadResultSizingPhotos, type ResultSizingPhoto } from "@/lib/results/admin/sizing-photos";
import { isResultOrderBuildSnapshot } from "@/lib/results/order-build-snapshot";

const OTHER_ORDERS_SHOWN = 5;

const RESULT_LENGTHS = ["shoulderLength", "neckToBack", "headToBack", "neckLength"] as const;
export type ResultLength = (typeof RESULT_LENGTHS)[number];

export type OrderUnitFor = {
  orderId: string;
  orderItemId: string;
  productType: "pillow" | "bolster";
  unit: number;
  of: number;
  name: string | null;
  note: "not answered yet" | "removed by the customer" | null;
};

export type OrderLineResult = {
  id: string;
  name: string;
  measurements: Record<ResultLength, string>;
  photos?: ResultSizingPhoto[] | null;
};

export type OtherOrder = { id: string; orderNumber: string; createdAt: string; status: string; total: number };

export type AccountOrder = OtherOrder & { currency: string; units: OrderUnitFor[] | null };

export type AccountOrders = { orders: AccountOrder[]; olderNotShown: boolean };

// ponytail: the Customer page lists the account's latest 50 Orders and says so; page older ones with a created_at cursor when an account outgrows it.
export const ACCOUNT_ORDERS_SHOWN = 50;

export type OrderPeople = {
  units: OrderUnitFor[] | null;
  results: OrderLineResult[] | null;
  otherOrders: OtherOrder[] | null;
};

type OrderInput = {
  id: string;
  customer_id?: unknown;
  email?: unknown;
  shipping_address?: unknown;
  items?: readonly { customization_snapshot?: unknown }[];
};

type AnswerRow = { order_item_id: string; unit: number | string; sleeper_id: string | null; removed_at: string | null };

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

const customerIdOf = (order: OrderInput): string | null =>
  typeof order.customer_id === "string" && UUID.test(order.customer_id) ? order.customer_id : null;

const resultIdOf = (snapshot: unknown): string | null =>
  isResultOrderBuildSnapshot(snapshot) && UUID.test(snapshot.result_id) ? snapshot.result_id : null;

function orFail<T>(part: string, orderId: string, load: Promise<T>): Promise<T | null> {
  return load.catch((e: unknown) => {
    console.error(`[order-people] ${orderId} ${part} not loaded on the Order page:`, e instanceof Error ? e.message : e);
    return null;
  });
}

async function buyerName(admin: SupabaseClient, order: OrderInput): Promise<string> {
  const customerId = customerIdOf(order);
  if (customerId) {
    const { data, error } = await admin.from("customers").select("first_name, last_name, email").eq("id", customerId).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return holderName(data as { first_name: string | null; last_name: string | null; email: string | null });
  }
  const recipient = order.shipping_address && typeof order.shipping_address === "object" ? (order.shipping_address as Record<string, unknown>).recipient : null;
  return text(recipient) || text(order.email) || "The buyer";
}

function unitsFor(admin: SupabaseClient, order: OrderInput): Promise<OrderUnitFor[]> {
  return unitsOfOrders(admin, [order.id], () => buyerName(admin, order));
}

async function unitsOfOrders(admin: SupabaseClient, orderIds: readonly string[], holderName: () => Promise<string>): Promise<OrderUnitFor[]> {
  if (!orderIds.length) return [];
  const { data, error } = await admin
    .from("order_items")
    .select("id, order_id, kind, quantity, customization_snapshot, created_at, product_variants(option1, price_key, pillow_product_id, products(product_type))")
    .in("order_id", [...orderIds]);
  if (error) throw new Error(error.message);
  const lines = ((data ?? []) as unknown as (OrderLineRow & { order_id: string; created_at: string | null })[]).flatMap((l) => {
    const kind = classifyOrderLine(l, new Map());
    return kind ? [{ ...l, productType: kind.productType }] : [];
  });
  if (!lines.length) return [];
  lines.sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "") || String(a.id).localeCompare(String(b.id)));

  const resultIds = [...new Set(lines.flatMap((l) => resultIdOf(l.customization_snapshot) ?? []))];
  const [answersRes, resultsRes, holder] = await Promise.all([
    admin.from("order_item_sleepers").select("order_item_id, unit, sleeper_id, removed_at").in("order_item_id", lines.map((l) => l.id)),
    resultIds.length ? admin.from("mp_config_responses").select("id, data").in("id", resultIds) : Promise.resolve({ data: [], error: null }),
    holderName(),
  ]);
  if (answersRes.error) throw new Error(answersRes.error.message);
  if (resultsRes.error) throw new Error(resultsRes.error.message);
  const answers = new Map(((answersRes.data ?? []) as AnswerRow[]).map((a) => [`${a.order_item_id}#${Number(a.unit)}`, a]));
  const forOthers = new Set(
    ((resultsRes.data ?? []) as { id: string; data: unknown }[]).filter((r) => pillowForOf(r.data) === "other").map((r) => String(r.id)),
  );

  const sleeperIds = [...new Set([...answers.values()].flatMap((a) => (a.sleeper_id ? [a.sleeper_id] : [])))];
  const sleepersRes = sleeperIds.length
    ? await admin.from("customer_sleepers").select("id, name").in("id", sleeperIds)
    : { data: [], error: null };
  if (sleepersRes.error) throw new Error(sleepersRes.error.message);
  const sleepers = ((sleepersRes.data ?? []) as { id: string; name: string }[]).map((s) => ({ id: String(s.id), name: String(s.name) }));

  return lines.flatMap((line) => {
    const of = Math.max(0, Math.trunc(Number(line.quantity) || 0));
    const resultId = resultIdOf(line.customization_snapshot);
    return Array.from({ length: of }, (_, i): OrderUnitFor => {
      const answer = answers.get(`${line.id}#${i + 1}`);
      const unnamed = !answer && resultId !== null && forOthers.has(resultId);
      return {
        orderId: String(line.order_id),
        orderItemId: String(line.id),
        productType: line.productType,
        unit: i + 1,
        of,
        name: unnamed ? null : personName(holder, sleepers, answer?.sleeper_id ?? null),
        note: answer?.removed_at ? "removed by the customer" : answer || unnamed ? null : "not answered yet",
      };
    });
  });
}

async function lineResults(
  admin: SupabaseClient,
  items: OrderInput["items"],
  canSeePhotos: boolean,
): Promise<OrderLineResult[]> {
  const productTypes = new Map(
    (items ?? []).flatMap((i) => {
      const id = resultIdOf(i.customization_snapshot);
      return id && isResultOrderBuildSnapshot(i.customization_snapshot) ? [[id, i.customization_snapshot.product_type] as const] : [];
    }),
  );
  if (!productTypes.size) return [];
  const { data, error } = await admin.from("mp_config_responses").select("id, data").in("id", [...productTypes.keys()]);
  if (error) throw new Error(error.message);
  return Promise.all(
    ((data ?? []) as { id: string; data: unknown }[]).map(async (r) => {
      const answers = (r.data && typeof r.data === "object" ? r.data : {}) as Record<string, unknown>;
      const line: OrderLineResult = {
        id: String(r.id),
        name: text(answers.name),
        measurements: Object.fromEntries(RESULT_LENGTHS.map((k) => [k, text(answers[k])])) as Record<ResultLength, string>,
      };
      if (!canSeePhotos || productTypes.get(line.id) === "bolster") return line;
      const photos = await loadResultSizingPhotos(admin, line.id).catch((e: unknown) => {
        console.error(`[sizing-photo] ${line.id} photos not listed on the Order page:`, e instanceof Error ? e.message : e);
        return null;
      });
      return { ...line, photos };
    }),
  );
}

async function otherOrders(admin: SupabaseClient, customerId: string, orderId: string): Promise<OtherOrder[]> {
  const { data, error } = await admin
    .from("orders")
    .select("id, order_number, created_at, status, total")
    .eq("customer_id", customerId)
    .neq("id", orderId)
    .order("created_at", { ascending: false })
    .limit(OTHER_ORDERS_SHOWN);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string; order_number: string | null; created_at: string; status: string; total: unknown }[]).map((o) => ({
    id: String(o.id),
    orderNumber: o.order_number ?? String(o.id),
    createdAt: String(o.created_at),
    status: String(o.status),
    total: Number(o.total ?? 0),
  }));
}

export async function loadAccountOrders(
  admin: SupabaseClient,
  customer: { id: string; first_name: string | null; last_name: string | null; email: string | null },
): Promise<AccountOrders> {
  const { data, error } = await admin
    .from("orders")
    .select("id, order_number, created_at, status, total, currency")
    .eq("customer_id", customer.id)
    .order("created_at", { ascending: false })
    .limit(ACCOUNT_ORDERS_SHOWN + 1);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { id: string; order_number: string | null; created_at: string; status: string; total: unknown; currency: string | null }[];
  const shown = rows.slice(0, ACCOUNT_ORDERS_SHOWN);
  const units = await unitsOfOrders(
    admin,
    shown.map((o) => String(o.id)),
    async () => holderName(customer),
  ).catch((e: unknown) => {
    console.error(`[order-people] ${customer.id} units not loaded on the Customer page:`, e instanceof Error ? e.message : e);
    return null;
  });
  return {
    orders: shown.map((o) => ({
      id: String(o.id),
      orderNumber: o.order_number ?? String(o.id),
      createdAt: String(o.created_at),
      status: String(o.status),
      total: Number(o.total ?? 0),
      currency: o.currency ?? "SGD",
      units: units === null ? null : units.filter((u) => u.orderId === String(o.id)),
    })),
    olderNotShown: rows.length > ACCOUNT_ORDERS_SHOWN,
  };
}

export async function loadOrderPeople(
  admin: SupabaseClient,
  order: OrderInput,
  { canSeePhotos }: { canSeePhotos: boolean },
): Promise<OrderPeople> {
  const customerId = customerIdOf(order);
  const [units, results, others] = await Promise.all([
    orFail("units", order.id, unitsFor(admin, order)),
    orFail("line Results", order.id, lineResults(admin, order.items, canSeePhotos)),
    customerId ? orFail("other orders", order.id, otherOrders(admin, customerId, order.id)) : Promise.resolve([]),
  ]);
  return { units, results, otherOrders: others };
}
