import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import type { AdminContext } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { listCustomerFittings } from "@/lib/fitting-import/records";
import { supabaseAdmin } from "@/lib/supabase/server";
import { loadCustomerPillow } from "./load";
import { answeredSleeperId } from "./people";
import { pillowForOf } from "./pillow-for";
import { PersonPick, type SleeperTies, type StaffPeople, type StaffUnit } from "./staff";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Fail = { ok: false; status: number; error: string };

export const UNIQUE_VIOLATION = "23505";

const toInt = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export async function customerExists(admin: SupabaseClient, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const { data } = await admin.from("customers").select("id").eq("id", id).maybeSingle();
  return Boolean(data);
}

export async function ownSleeper(
  admin: SupabaseClient,
  customerId: string,
  sleeperId: string,
): Promise<{ ok: true; sleeper: { id: string; name: string } } | Fail> {
  if (!UUID.test(sleeperId)) return { ok: false, status: 404, error: "That name is not on this customer's account." };
  const { data, error } = await admin
    .from("customer_sleepers")
    .select("id, name")
    .eq("id", sleeperId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (error) return { ok: false, status: 500, error: error.message };
  if (!data) return { ok: false, status: 404, error: "That name is not on this customer's account." };
  return { ok: true, sleeper: { id: String(data.id), name: String(data.name) } };
}

export async function resolvePerson(
  admin: SupabaseClient,
  customerId: string,
  pick: PersonPick | undefined,
  actor: AdminContext,
): Promise<{ ok: true; sleeperId: string | null; created: boolean } | Fail> {
  if (pick === undefined) return { ok: true, sleeperId: null, created: false };
  const parsed = PersonPick.safeParse(pick);
  if (!parsed.success) return { ok: false, status: 400, error: parsed.error.issues[0]?.message ?? "Choose a name." };
  const value = parsed.data;
  if ("sleeperId" in value) {
    if (value.sleeperId === null) return { ok: true, sleeperId: null, created: false };
    const own = await ownSleeper(admin, customerId, value.sleeperId);
    return own.ok ? { ok: true, sleeperId: own.sleeper.id, created: false } : own;
  }
  const sameName = async (): Promise<{ ok: true; id: string | null } | Fail> => {
    const { data, error } = await admin.from("customer_sleepers").select("id, name").eq("customer_id", customerId);
    if (error) return { ok: false, status: 500, error: error.message };
    const same = ((data ?? []) as { id: string; name: string }[]).find(
      (s) => s.name.trim().toLowerCase() === value.newName.toLowerCase(),
    );
    return { ok: true, id: same ? String(same.id) : null };
  };
  const before = await sameName();
  if (!before.ok) return before;
  if (before.id) return { ok: true, sleeperId: before.id, created: false };
  const { data: created, error } = await admin
    .from("customer_sleepers")
    .insert({ customer_id: customerId, name: value.newName, created_by: "staff" })
    .select("id, name")
    .single();
  if (error?.code === UNIQUE_VIOLATION) {
    const raced = await sameName();
    if (!raced.ok) return raced;
    if (raced.id) return { ok: true, sleeperId: raced.id, created: false };
  }
  if (error || !created) return { ok: false, status: 500, error: error?.message ?? "Could not add the name." };
  await recordAdminAction({
    actor,
    action: "customer_sleeper.create",
    entityType: "customer",
    entityId: customerId,
    after: { sleeper_id: created.id, name: created.name },
  });
  return { ok: true, sleeperId: String(created.id), created: true };
}

export async function dropCreatedSleeper(
  admin: SupabaseClient,
  customerId: string,
  person: { sleeperId: string | null; created: boolean },
  actor: AdminContext,
): Promise<void> {
  if (!person.created || person.sleeperId === null) return;
  const { error } = await admin.from("customer_sleepers").delete().eq("id", person.sleeperId).eq("customer_id", customerId);
  if (error) return;
  await recordAdminAction({
    actor,
    action: "customer_sleeper.remove",
    entityType: "customer",
    entityId: customerId,
    before: { sleeper_id: person.sleeperId },
    after: { reason: "the write it was added for failed" },
  });
}

type AnswerRow = { order_item_id: string; unit: number; points_ledger_id?: string | null };

export async function sleeperTies(
  admin: SupabaseClient,
  customerId: string,
  sleeperId: string,
): Promise<{ ok: true; ties: SleeperTies; returned: AnswerRow[]; pointsColumn: boolean } | Fail> {
  const read = (columns: string) => admin.from("order_item_sleepers").select(columns).eq("sleeper_id", sleeperId);
  let pointsColumn = true;
  let answers = await read("order_item_id, unit, points_ledger_id");
  if (answers.error && /points_ledger_id/.test(answers.error.message)) {
    pointsColumn = false;
    answers = await read("order_item_id, unit");
  }
  if (answers.error) return { ok: false, status: 500, error: answers.error.message };
  const rows = ((answers.data ?? []) as unknown as AnswerRow[]).map((r) => ({ ...r, unit: toInt(r.unit) }));
  const itemIds = [...new Set(rows.map((r) => String(r.order_item_id)))];
  const [items, links, fittings] = await Promise.all([
    itemIds.length
      ? admin.from("order_items").select("id, quantity, returned_quantity").in("id", itemIds)
      : Promise.resolve({ data: [], error: null }),
    admin.from("customer_pillows").select("customer_id").eq("customer_id", customerId).eq("sleeper_id", sleeperId),
    admin.from("customer_fittings").select("id").eq("customer_id", customerId).eq("sleeper_id", sleeperId),
  ]);
  for (const r of [items, links, fittings]) if (r.error) return { ok: false, status: 500, error: r.error.message };
  const kept = new Map(
    ((items.data ?? []) as { id: string; quantity: unknown; returned_quantity: unknown }[]).map((i) => [
      String(i.id),
      toInt(i.quantity) - toInt(i.returned_quantity),
    ]),
  );
  const held = rows.filter((r) => r.unit <= (kept.get(String(r.order_item_id)) ?? 0));
  const returned = rows.filter((r) => r.unit > (kept.get(String(r.order_item_id)) ?? 0));
  return {
    ok: true,
    pointsColumn,
    returned,
    ties: {
      units: held.length,
      link: (links.data ?? []).length > 0,
      fittings: (fittings.data ?? []).length,
      pointsOnReturned: returned.some((r) => r.points_ledger_id != null),
    },
  };
}

export async function loadStaffUnits(
  admin: SupabaseClient,
  customerId: string,
  orderId?: string,
): Promise<{ ok: true; units: StaffUnit[] } | { ok: false; error: string }> {
  let lineQuery = admin
    .from("customer_purchase_lines")
    .select("order_id, order_item_id, paid_at, product_type, size")
    .eq("customer_id", customerId)
    .in("product_type", ["pillow", "bolster"]);
  if (orderId) lineQuery = lineQuery.eq("order_id", orderId);
  const { data, error } = await lineQuery;
  if (error) return { ok: false, error: error.message };
  const lines = (data ?? []) as {
    order_id: string;
    order_item_id: string;
    paid_at: string | null;
    product_type: "pillow" | "bolster";
    size: string | null;
  }[];
  if (!lines.length) return { ok: true, units: [] };
  const itemIds = [...new Set(lines.map((l) => String(l.order_item_id)))];
  const [itemsRes, ordersRes, answersRes] = await Promise.all([
    admin
      .from("order_items")
      .select("id, quantity, returned_quantity, product_title, variant_title, customization_snapshot")
      .in("id", itemIds),
    admin.from("orders").select("id, order_number").in("id", [...new Set(lines.map((l) => String(l.order_id)))]),
    admin.from("order_item_sleepers").select("order_item_id, unit, sleeper_id, removed_at").in("order_item_id", itemIds),
  ]);
  for (const r of [itemsRes, ordersRes, answersRes]) if (r.error) return { ok: false, error: r.error.message };
  const items = new Map(
    (
      (itemsRes.data ?? []) as {
        id: string;
        quantity: unknown;
        returned_quantity: unknown;
        product_title: string | null;
        variant_title: string | null;
        customization_snapshot: unknown;
      }[]
    ).map((i) => [String(i.id), i]),
  );
  const resultOf = (snapshot: unknown): string | null => {
    const id = snapshot && typeof snapshot === "object" ? (snapshot as Record<string, unknown>).result_id : null;
    return typeof id === "string" && UUID.test(id) ? id : null;
  };
  const resultIds = [...new Set([...items.values()].flatMap((i) => resultOf(i.customization_snapshot) ?? []))];
  const results = resultIds.length
    ? await admin.from("mp_config_responses").select("id, data").in("id", resultIds)
    : { data: [], error: null };
  if (results.error) return { ok: false, error: results.error.message };
  const forOthers = new Set(
    ((results.data ?? []) as { id: string; data: unknown }[]).filter((r) => pillowForOf(r.data) === "other").map((r) => String(r.id)),
  );
  const orderNumbers = new Map(
    ((ordersRes.data ?? []) as { id: string; order_number: string | null }[]).map((o) => [String(o.id), o.order_number ?? null]),
  );
  const answers = new Map(
    ((answersRes.data ?? []) as { order_item_id: string; unit: unknown; sleeper_id: string | null; removed_at: string | null }[]).map((a) => [
      `${a.order_item_id}#${toInt(a.unit)}`,
      { orderItemId: String(a.order_item_id), unit: toInt(a.unit), sleeperId: a.sleeper_id ?? null, removedAt: a.removed_at ?? null },
    ]),
  );
  const units = lines.flatMap((line) => {
    const item = items.get(String(line.order_item_id));
    if (!item || !line.paid_at) return [];
    const count = toInt(item.quantity) - toInt(item.returned_quantity);
    return Array.from({ length: Math.max(0, count) }, (_, i): StaffUnit => {
      const answer = answers.get(`${line.order_item_id}#${i + 1}`);
      const resultId = resultOf(item.customization_snapshot);
      return {
        orderItemId: String(line.order_item_id),
        unit: i + 1,
        orderId: String(line.order_id),
        orderNumber: orderNumbers.get(String(line.order_id)) ?? null,
        paidAt: String(line.paid_at),
        productType: line.product_type,
        name: item.product_title?.trim() || (line.product_type === "bolster" ? "Mbolster" : "Mpillow"),
        size: line.size ?? item.variant_title ?? null,
        answered: answer !== undefined,
        forSomeoneUnnamed: answer === undefined && resultId !== null && forOthers.has(resultId),
        sleeperId: answeredSleeperId(answer, "staff"),
        removedByCustomer: answer?.removedAt != null,
      };
    });
  });
  units.sort((a, b) =>
    a.productType !== b.productType
      ? a.productType === "pillow"
        ? -1
        : 1
      : Date.parse(b.paidAt) - Date.parse(a.paidAt) || a.orderItemId.localeCompare(b.orderItemId) || a.unit - b.unit,
  );
  return { ok: true, units };
}

export async function loadStaffPeople(
  customerId: string,
  knownFittings?: Awaited<ReturnType<typeof listCustomerFittings>>,
): Promise<{ ok: true; people: StaffPeople } | { ok: false; error: string }> {
  const admin = supabaseAdmin();
  const fittings = knownFittings ?? (await listCustomerFittings(customerId).catch(() => []));
  const [pillows, units, fittingRows] = await Promise.all([
    loadCustomerPillow(admin, customerId, fittings, "staff"),
    loadStaffUnits(admin, customerId),
    admin.from("customer_fittings").select("id, sleeper_id").eq("customer_id", customerId),
  ]);
  if (!pillows.ok) return pillows;
  if (!units.ok) return units;
  if (fittingRows.error) return { ok: false, error: fittingRows.error.message };
  return {
    ok: true,
    people: {
      pillows: pillows.pillows,
      units: units.units,
      fittingSleepers: Object.fromEntries(
        ((fittingRows.data ?? []) as { id: string; sleeper_id: string | null }[]).map((f) => [String(f.id), f.sleeper_id ?? null]),
      ),
    },
  };
}

export async function staffPeopleResponse(customerId: string, sleeperId: string | null = null) {
  const loaded = await loadStaffPeople(customerId);
  if (!loaded.ok) return NextResponse.json({ error: loaded.error }, { status: 500 });
  const pillow = loaded.people.pillows.find((p) => (p.sleeper?.id ?? null) === sleeperId) ?? loaded.people.pillows[0];
  return NextResponse.json({ ok: true, pillow, people: loaded.people });
}
