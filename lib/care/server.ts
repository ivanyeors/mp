import type { SupabaseClient } from "@supabase/supabase-js";

import { sgDate } from "@/lib/analytics/sg-calendar";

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

export type HeldPillow = {
  orderId: string;
  orderItemId: string;
  unit: number;
  tier: "basic" | "premium" | null;
  arrivedOn: SgDay;
};

export type CareState = {
  washDay: WashDay;
  pillows: HeldPillow[];
  ticks: CareTick[];
};

type PillowLine = { order_id: string; order_item_id: string; tier: string | null };
type ItemRow = { id: string; quantity: number | string | null; returned_quantity: number | string | null };
type OrderRow = { id: string; delivered_at: string | null };
type TickRow = { task: string; due_on: string; pillows: number | string };
type EntryRow = { activity_key: string | null; points: number | string };

const count = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

const isTask = (v: string): v is WashTask => (WASH_TASKS as readonly string[]).includes(v);

export async function loadWashDay(admin: SupabaseClient, customerId: string): Promise<WashDay> {
  const { data, error } = await admin.from("customers").select("wash_day").eq("id", customerId).maybeSingle();
  if (error) throw new Error(`Could not read the wash day: ${error.message}`);
  const day = count((data as { wash_day?: unknown } | null)?.wash_day);
  return isWashDay(day) ? day : DEFAULT_WASH_DAY;
}

export async function loadHeldPillows(admin: SupabaseClient, customerId: string, today: SgDay): Promise<HeldPillow[]> {
  const { data: lineData, error } = await admin
    .from("customer_purchase_lines")
    .select("order_id, order_item_id, tier")
    .eq("customer_id", customerId)
    .eq("product_type", "pillow");
  if (error) throw new Error(`Could not read the pillows: ${error.message}`);
  const lines = (lineData ?? []) as PillowLine[];
  if (!lines.length) return [];

  const [items, orders] = await Promise.all([
    admin.from("order_items").select("id, quantity, returned_quantity").in("id", [...new Set(lines.map((l) => String(l.order_item_id)))]),
    admin.from("orders").select("id, delivered_at").in("id", [...new Set(lines.map((l) => String(l.order_id)))]),
  ]);
  if (items.error) throw new Error(`Could not read the pillows: ${items.error.message}`);
  if (orders.error) throw new Error(`Could not read the pillows: ${orders.error.message}`);
  const itemById = new Map(((items.data ?? []) as ItemRow[]).map((i) => [String(i.id), i]));
  const arrivedById = new Map(
    ((orders.data ?? []) as OrderRow[]).flatMap((o) => (o.delivered_at ? [[String(o.id), sgDate(o.delivered_at)] as const] : [])),
  );

  return lines
    .flatMap((l) => {
      const item = itemById.get(String(l.order_item_id));
      const arrivedOn = arrivedById.get(String(l.order_id));
      if (!item || !arrivedOn || arrivedOn > today) return [];
      const held = Math.max(0, count(item.quantity) - count(item.returned_quantity));
      const tier: HeldPillow["tier"] = l.tier === "basic" || l.tier === "premium" ? l.tier : null;
      return Array.from({ length: held }, (_, i): HeldPillow => ({
        orderId: String(l.order_id),
        orderItemId: String(l.order_item_id),
        unit: i + 1,
        tier,
        arrivedOn,
      }));
    })
    .sort((a, b) => (a.arrivedOn === b.arrivedOn ? 0 : a.arrivedOn < b.arrivedOn ? -1 : 1));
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
  const [washDay, pillows, ticks] = await Promise.all([
    loadWashDay(admin, customerId),
    loadHeldPillows(admin, customerId, today),
    loadCareTicks(admin, customerId),
  ]);
  return { washDay, pillows, ticks };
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

export async function saveWashDay(admin: SupabaseClient, customerId: string, day: WashDay): Promise<void> {
  const { error } = await admin.from("customers").update({ wash_day: day }).eq("id", customerId);
  if (error) throw new Error(`Could not save the wash day: ${error.message}`);
}
