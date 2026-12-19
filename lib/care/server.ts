import type { SupabaseClient } from "@supabase/supabase-js";

import { sgDate } from "@/lib/analytics/sg-calendar";
import { pillowOwnership } from "@/lib/customer-pillow/bought";
import { loadBoughtPillows } from "@/lib/customer-pillow/load";
import { pillowsByPerson, type Sleeper } from "@/lib/customer-pillow/people";
import { loadSleepers } from "@/lib/sleepers/load";

import {
  DEFAULT_WASH_DAY,
  WASH_TASKS,
  isWashDay,
  type CareTick,
  type SgDay,
  type SgMonth,
  type Wash,
  type WashDay,
  type WashTask,
} from "./schedule";

export type PillowStart = "delivered" | "imported" | "fitted" | "linked";

export type PillowPerson = { sleeperId: string | null };

export type HeldPillow = {
  start: PillowStart;
  orderId: string | null;
  orderItemId: string | null;
  unit: number;
  tier: "basic" | "premium" | null;
  arrivedOn: SgDay;
  person: PillowPerson | null;
};

export type CareState = {
  washDay: WashDay;
  washDaySetOn: SgDay | null;
  pillows: HeldPillow[];
  ticks: CareTick[];
};

type TierRow = { order_item_id: string; tier: string | null };
type OrderRow = { id: string; delivered_at: string | null };
type LinkRow = { sleeper_id: string | null; linked_at: string };
type FittingRow = { id: string; sleeper_id: string | null; fitted_at: string };
type MigratedRow = { shopify_orders_count: number | string | null; imported_at: string | null };
type TickRow = { task: string; due_on: string; pillows: number | string };
type EntryRow = { activity_key: string | null; points: number | string };

const count = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

const isTask = (v: string): v is WashTask => (WASH_TASKS as readonly string[]).includes(v);

const asTier = (v: string | null | undefined): HeldPillow["tier"] => (v === "basic" || v === "premium" ? v : null);

const latest = (dates: readonly string[]): string | null => [...dates].sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

export async function loadWashDay(admin: SupabaseClient, customerId: string): Promise<{ washDay: WashDay; washDaySetOn: SgDay | null }> {
  const { data, error } = await admin.from("customers").select("wash_day, wash_day_set_on").eq("id", customerId).maybeSingle();
  if (error) throw new Error(`Could not read the wash day: ${error.message}`);
  const row = data as { wash_day?: unknown; wash_day_set_on?: unknown } | null;
  const day = count(row?.wash_day);
  const setOn = typeof row?.wash_day_set_on === "string" ? row.wash_day_set_on.slice(0, 10) : null;
  return { washDay: isWashDay(day) ? day : DEFAULT_WASH_DAY, washDaySetOn: setOn };
}

function onRecordStart(
  person: { sleeper: Sleeper | null; link: LinkRow | null; fittings: FittingRow[] },
  migrated: MigratedRow | null,
): { start: PillowStart; at: string } | null {
  if (person.sleeper === null && migrated?.imported_at && count(migrated.shopify_orders_count) > 0) {
    return { start: "imported", at: migrated.imported_at };
  }
  const fitted = latest(person.fittings.map((f) => f.fitted_at));
  if (fitted) return { start: "fitted", at: fitted };
  return person.link ? { start: "linked", at: person.link.linked_at } : null;
}

export async function loadHeldPillows(admin: SupabaseClient, customerId: string, today: SgDay): Promise<HeldPillow[]> {
  const [bought, tiers, orders, links, fittings, migrated, sleepers] = await Promise.all([
    loadBoughtPillows(admin, customerId),
    admin.from("customer_purchase_lines").select("order_item_id, tier").eq("customer_id", customerId).eq("product_type", "pillow"),
    admin.from("orders").select("id, delivered_at").eq("customer_id", customerId),
    admin.from("customer_pillows").select("sleeper_id, linked_at").eq("customer_id", customerId),
    admin.from("customer_fittings").select("id, sleeper_id, fitted_at").eq("customer_id", customerId),
    admin.from("migrated_customers").select("shopify_orders_count, imported_at").eq("customer_id", customerId).maybeSingle(),
    loadSleepers(admin, customerId),
  ]);
  if (!bought.ok) throw new Error(`Could not read the pillows: ${bought.error}`);
  for (const read of [tiers, orders, links, fittings, migrated]) {
    if (read.error) throw new Error(`Could not read the pillows: ${read.error.message}`);
  }

  const fittingRows = (fittings.data ?? []) as FittingRow[];
  const people = pillowsByPerson({
    audience: "customer",
    sleepers,
    bought: bought.bought,
    answers: bought.answers,
    forOthers: bought.forOthers,
    links: (links.data ?? []) as LinkRow[],
    fittings: fittingRows,
    fittingSleepers: new Map(fittingRows.map((f) => [String(f.id), f.sleeper_id ?? null])),
  });
  const personOf = new Map(
    people.flatMap((p) => p.bought.map((b) => [`${b.orderItemId}#${b.unit}`, { sleeperId: p.sleeper?.id ?? null }] as const)),
  );
  const tierOf = new Map(((tiers.data ?? []) as TierRow[]).map((t) => [String(t.order_item_id), asTier(t.tier)]));
  const arrivedOf = new Map(
    ((orders.data ?? []) as OrderRow[]).flatMap((o) => (o.delivered_at ? [[String(o.id), sgDate(o.delivered_at)] as const] : [])),
  );

  const ordered = bought.bought.flatMap((b): HeldPillow[] => {
    const arrivedOn = arrivedOf.get(b.orderId);
    if (!arrivedOn || arrivedOn > today) return [];
    return [
      {
        start: "delivered",
        orderId: b.orderId,
        orderItemId: b.orderItemId,
        unit: b.unit,
        tier: tierOf.get(b.orderItemId) ?? null,
        arrivedOn,
        person: personOf.get(`${b.orderItemId}#${b.unit}`) ?? null,
      },
    ];
  });

  const holding = new Set(ordered.flatMap((p) => (p.person ? [p.person.sleeperId] : [])));
  const shopifyOrders = migrated.data ? count((migrated.data as MigratedRow).shopify_orders_count) : null;
  const onRecord = people.flatMap((p): HeldPillow[] => {
    const sleeperId = p.sleeper?.id ?? null;
    if (holding.has(sleeperId)) return [];
    if (!pillowOwnership({ boughtHere: false, linked: p.link !== null, shopifyOrders, fittings: p.fittings.length })) return [];
    const from = onRecordStart(p, (migrated.data as MigratedRow | null) ?? null);
    const arrivedOn = from ? sgDate(from.at) : null;
    if (!from || !arrivedOn || arrivedOn > today) return [];
    return [{ start: from.start, orderId: null, orderItemId: null, unit: 1, tier: null, arrivedOn, person: { sleeperId } }];
  });

  return [...ordered, ...onRecord].sort((a, b) => (a.arrivedOn === b.arrivedOn ? 0 : a.arrivedOn < b.arrivedOn ? -1 : 1));
}

export async function loadCareTicks(admin: SupabaseClient, customerId: string): Promise<CareTick[]> {
  const [ticks, entries] = await Promise.all([
    admin.from("care_ticks").select("task, due_on, pillows").eq("customer_id", customerId).order("due_on"),
    admin.from("points_ledger").select("activity_key, points").eq("customer_id", customerId).eq("kind", "care_done"),
  ]);
  if (ticks.error) throw new Error(`Could not read the washes ticked: ${ticks.error.message}`);
  if (entries.error) throw new Error(`Could not read the washes ticked: ${entries.error.message}`);
  const paid = new Map(((entries.data ?? []) as EntryRow[]).map((e) => [String(e.activity_key), count(e.points)]));
  return ((ticks.data ?? []) as TickRow[]).flatMap((t) => {
    if (!isTask(t.task)) return [];
    const dueOn = String(t.due_on).slice(0, 10);
    return [{ task: t.task, dueOn, pillows: count(t.pillows), points: paid.get(`${t.task}:${dueOn}`) ?? 0 }];
  });
}

export async function loadCareState(admin: SupabaseClient, customerId: string, today: SgDay): Promise<CareState> {
  const [day, pillows, ticks] = await Promise.all([
    loadWashDay(admin, customerId),
    loadHeldPillows(admin, customerId, today),
    loadCareTicks(admin, customerId),
  ]);
  return { ...day, pillows, ticks };
}

export async function recordCareTick(admin: SupabaseClient, customerId: string, wash: Pick<Wash, "task" | "dueOn" | "pillows">): Promise<number> {
  const { data, error } = await admin.rpc("record_care_tick", {
    p_customer_id: customerId,
    p_task: wash.task,
    p_due_on: wash.dueOn,
    p_pillows: wash.pillows,
  });
  if (error) throw new Error(`Could not tick the wash: ${error.message}`);
  return count(data);
}

export async function grantCareMonth(admin: SupabaseClient, customerId: string, month: SgMonth): Promise<number> {
  const { data, error } = await admin.rpc("grant_care_month", { p_customer_id: customerId, p_month: month });
  if (error) throw new Error(`Could not pay the month: ${error.message}`);
  return count(data);
}

export async function saveWashDay(admin: SupabaseClient, customerId: string, day: WashDay, today: SgDay): Promise<void> {
  const { error } = await admin
    .from("customers")
    .update({ wash_day: day, wash_day_set_on: today })
    .eq("id", customerId)
    .neq("wash_day", day);
  if (error) throw new Error(`Could not save the wash day: ${error.message}`);
}
