import type { SupabaseClient } from "@supabase/supabase-js";

import { holderName, personName } from "@/lib/customer-pillow/staff";
import { loadStaffUnits, UUID } from "@/lib/customer-pillow/staff-server";
import { loadResultSizingPhotos, type ResultSizingPhoto } from "@/lib/results/admin/sizing-photos";
import { isResultOrderBuildSnapshot } from "@/lib/results/order-build-snapshot";
import { loadSleepers } from "@/lib/sleepers/load";

const OTHER_ORDERS_SHOWN = 5;

const RESULT_LENGTHS = ["shoulderLength", "neckToBack", "headToBack", "neckLength"] as const;
export type ResultLength = (typeof RESULT_LENGTHS)[number];

export type OrderUnitFor = {
  orderItemId: string;
  unit: number;
  of: number;
  name: string | null;
  note: "not answered yet" | "removed by the customer" | null;
};

export type OrderLineResult = {
  id: string;
  measurements: Record<ResultLength, string>;
  photos?: ResultSizingPhoto[] | null;
};

export type OtherOrder = { id: string; orderNumber: string; createdAt: string; status: string; total: number };

export type OrderPeople = {
  units: OrderUnitFor[];
  results: OrderLineResult[];
  otherOrders: OtherOrder[];
};

type OrderInput = { id: string; customer_id?: unknown; items?: readonly { customization_snapshot?: unknown }[] };

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

async function unitsFor(admin: SupabaseClient, customerId: string, orderId: string): Promise<OrderUnitFor[]> {
  const [units, sleepers, customer] = await Promise.all([
    loadStaffUnits(admin, customerId, orderId),
    loadSleepers(admin, customerId),
    admin.from("customers").select("first_name, last_name, email").eq("id", customerId).maybeSingle(),
  ]);
  if (!units.ok) throw new Error(units.error);
  if (customer.error) throw new Error(customer.error.message);
  const holder = holderName(
    (customer.data ?? { first_name: null, last_name: null }) as { first_name: string | null; last_name: string | null; email?: string | null },
  );
  const perLine = new Map<string, number>();
  for (const u of units.units) perLine.set(u.orderItemId, (perLine.get(u.orderItemId) ?? 0) + 1);
  return units.units.map((u) => ({
    orderItemId: u.orderItemId,
    unit: u.unit,
    of: perLine.get(u.orderItemId) ?? 1,
    name: u.forSomeoneUnnamed ? null : personName(holder, sleepers, u.sleeperId),
    note: u.removedByCustomer ? "removed by the customer" : u.answered || u.forSomeoneUnnamed ? null : "not answered yet",
  }));
}

async function lineResults(
  admin: SupabaseClient,
  items: OrderInput["items"],
  canSeePhotos: boolean,
): Promise<OrderLineResult[]> {
  const productTypes = new Map(
    (items ?? []).flatMap((i) =>
      isResultOrderBuildSnapshot(i.customization_snapshot) && UUID.test(i.customization_snapshot.result_id)
        ? [[i.customization_snapshot.result_id, i.customization_snapshot.product_type] as const]
        : [],
    ),
  );
  if (!productTypes.size) return [];
  const { data, error } = await admin.from("mp_config_responses").select("id, data").in("id", [...productTypes.keys()]);
  if (error) throw new Error(error.message);
  return Promise.all(
    ((data ?? []) as { id: string; data: unknown }[]).map(async (r) => {
      const answers = (r.data && typeof r.data === "object" ? r.data : {}) as Record<string, unknown>;
      const line: OrderLineResult = {
        id: String(r.id),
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

export async function loadOrderPeople(
  admin: SupabaseClient,
  order: OrderInput,
  { canSeePhotos }: { canSeePhotos: boolean },
): Promise<OrderPeople> {
  const customerId = typeof order.customer_id === "string" && UUID.test(order.customer_id) ? order.customer_id : null;
  const [units, results, others] = await Promise.all([
    customerId ? unitsFor(admin, customerId, order.id) : Promise.resolve([]),
    lineResults(admin, order.items, canSeePhotos),
    customerId ? otherOrders(admin, customerId, order.id) : Promise.resolve([]),
  ]);
  return { units, results, otherOrders: others };
}
