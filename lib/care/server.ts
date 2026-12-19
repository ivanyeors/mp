import type { SupabaseClient } from "@supabase/supabase-js";

import { sgDate } from "@/lib/analytics/sg-calendar";
import { pillowOwnership } from "@/lib/customer-pillow/bought";
import { loadBoughtPillows } from "@/lib/customer-pillow/load";
import { pillowsByPerson } from "@/lib/customer-pillow/people";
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
  deliveredOn: SgDay | null;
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
type StartRow = { sleeper_id: string | null; starts_on: string; source: string };
type TickRow = { task: string; due_on: string; pillows: number | string };
type EntryRow = { activity_key: string | null; points: number | string };

const count = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

const isTask = (v: string): v is WashTask => (WASH_TASKS as readonly string[]).includes(v);

const asTier = (v: string | null | undefined): HeldPillow["tier"] => (v === "basic" || v === "premium" ? v : null);

const earliest = (dates: readonly string[]): string | null => [...dates].sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;

const PILLOW_STARTS: readonly PillowStart[] = ["delivered", "imported", "fitted", "linked"];

export async function loadWashDay(admin: SupabaseClient, customerId: string): Promise<{ washDay: WashDay; washDaySetOn: SgDay | null }> {
  const { data, error } = await admin.from("customers").select("wash_day, wash_day_set_on").eq("id", customerId).maybeSingle();
  if (error) throw new Error(`Could not read the wash day: ${error.message}`);
  const row = data as { wash_day?: unknown; wash_day_set_on?: unknown } | null;
  const day = count(row?.wash_day);
  const setOn = typeof row?.wash_day_set_on === "string" ? row.wash_day_set_on.slice(0, 10) : null;
  return { washDay: isWashDay(day) ? day : DEFAULT_WASH_DAY, washDaySetOn: setOn };
}

type OnRecord = { start: Exclude<PillowStart, "delivered">; on: SgDay };
type Start = { start: PillowStart; on: SgDay };

function onRecordStart(person: { link: LinkRow | null; fittings: FittingRow[] }, importedOn: SgDay | null): OnRecord | null {
  if (importedOn) return { start: "imported", on: importedOn };
  const fitted = earliest(person.fittings.map((f) => f.fitted_at));
  if (fitted) return { start: "fitted", on: sgDate(fitted) };
  return person.link ? { start: "linked", on: sgDate(person.link.linked_at) } : null;
}

function storedStarts(rows: readonly StartRow[] | null): Map<string | null, Start> {
  return new Map(
    (rows ?? []).map((r) => {
      const start = PILLOW_STARTS.find((s) => s === r.source) ?? "linked";
      return [r.sleeper_id ?? null, { start, on: String(r.starts_on).slice(0, 10) }] as const;
    }),
  );
}

const unmemoized = () => new AbortController().signal;

async function readStarts(admin: SupabaseClient, customerId: string): Promise<Map<string | null, Start>> {
  const { data, error } = await admin
    .from("care_starts")
    .select("sleeper_id, starts_on, source")
    .eq("customer_id", customerId)
    .abortSignal(unmemoized());
  if (error) throw new Error(`Could not read when the washes start: ${error.message}`);
  return storedStarts(data as StartRow[] | null);
}

async function keepStarts(admin: SupabaseClient, customerId: string, starts: ReadonlyMap<string | null, Start>): Promise<void> {
  const rows = [...starts].map(([sleeperId, s]) => ({ customer_id: customerId, sleeper_id: sleeperId, starts_on: s.on, source: s.start }));
  const { error } = await admin.from("care_starts").upsert(rows, { onConflict: "customer_id,sleeper_id", ignoreDuplicates: true });
  if (error) throw new Error(`Could not keep when the washes start: ${error.message}`);
}

const byArrival = (a: HeldPillow, b: HeldPillow) => (a.arrivedOn === b.arrivedOn ? 0 : a.arrivedOn < b.arrivedOn ? -1 : 1);

export async function loadHeldPillows(admin: SupabaseClient, customerId: string, today: SgDay): Promise<HeldPillow[]> {
  const [bought, tiers, orders, links, fittings, migrated, sleepers, stored] = await Promise.all([
    loadBoughtPillows(admin, customerId),
    admin.from("customer_purchase_lines").select("order_item_id, tier").eq("customer_id", customerId).eq("product_type", "pillow"),
    admin.from("orders").select("id, delivered_at").eq("customer_id", customerId),
    admin.from("customer_pillows").select("sleeper_id, linked_at").eq("customer_id", customerId),
    admin.from("customer_fittings").select("id, sleeper_id, fitted_at").eq("customer_id", customerId),
    admin.from("migrated_customers").select("shopify_orders_count, imported_at").eq("customer_id", customerId).maybeSingle(),
    loadSleepers(admin, customerId),
    readStarts(admin, customerId),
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

  const ordered = bought.bought
    .flatMap((b): HeldPillow[] => {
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
          deliveredOn: arrivedOn,
          person: personOf.get(`${b.orderItemId}#${b.unit}`) ?? null,
        },
      ];
    })
    .sort(byArrival);

  const migratedRow = (migrated.data as MigratedRow | null) ?? null;
  const shopifyOrders = migratedRow ? count(migratedRow.shopify_orders_count) : null;
  const importedOn = shopifyOrders && migratedRow?.imported_at ? sgDate(migratedRow.imported_at) : null;
  const onRecord = new Map(
    people.flatMap((p) =>
      pillowOwnership({ boughtHere: false, linked: p.link !== null, shopifyOrders, fittings: p.fittings.length })
        ? [[p.sleeper?.id ?? null, onRecordStart(p, importedOn)] as const]
        : [],
    ),
  );

  const firstOrdered = new Map<string | null, HeldPillow>();
  for (const p of ordered) if (p.person && !firstOrdered.has(p.person.sleeperId)) firstOrdered.set(p.person.sleeperId, p);

  const workedOut = new Map(
    [...new Set([...firstOrdered.keys(), ...onRecord.keys()])].flatMap((id): [string | null, Start][] => {
      if (stored.has(id)) return [];
      const delivered = firstOrdered.get(id)?.arrivedOn ?? null;
      const record = onRecord.get(id) ?? null;
      const fromRecord = record && record.on <= today ? record : null;
      if (delivered && (!fromRecord || delivered <= fromRecord.on)) return [[id, { start: "delivered", on: delivered }]];
      return fromRecord ? [[id, fromRecord]] : [];
    }),
  );
  if (workedOut.size) await keepStarts(admin, customerId, workedOut);
  const starts = workedOut.size ? await readStarts(admin, customerId) : stored;

  const held = ordered.map((p): HeldPillow => {
    const from = p.person && firstOrdered.get(p.person.sleeperId) === p ? starts.get(p.person.sleeperId) : undefined;
    return from && from.on < p.arrivedOn ? { ...p, start: from.start, arrivedOn: from.on } : p;
  });
  const alone = [...onRecord.keys()].flatMap((sleeperId): HeldPillow[] => {
    const from = starts.get(sleeperId);
    if (firstOrdered.has(sleeperId) || !from) return [];
    return [{ start: from.start, orderId: null, orderItemId: null, unit: 1, tier: null, arrivedOn: from.on, deliveredOn: null, person: { sleeperId } }];
  });

  return [...held, ...alone].sort(byArrival);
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
