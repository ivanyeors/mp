import type { SupabaseClient } from "@supabase/supabase-js";

import {
  AGE_GROUP_OPTIONS,
  BED_FIRMNESS_OPTIONS,
  BLOOD_PRESSURE_OPTIONS,
  GENDER_OPTIONS,
  SLEEP_POSITION_OPTIONS,
  type SingleSelectOption,
} from "@/lib/configurator/answer-options";
import { draftAnswersFrom } from "@/lib/configurator/continue-draft";
import { PAIN_AREA_OPTIONS } from "@/lib/configurator/pain-areas";
import { snapshotPillowBuild } from "@/lib/customer-pillow/bought";
import { pillowSizeKey } from "@/lib/customer-pillow/match";
import { CM_PER_INCH } from "@/lib/rules-engine/units";
import { FITTING_MEASUREMENTS, type FittingAnswersView } from "./view";

export type ResultFittingView = FittingAnswersView & {
  source: "result";
  orderId: string;
  orderItemId: string;
  orderNumber: string | null;
};

export type PaidResultRow = {
  id: string;
  created_at: string;
  data: unknown;
  assigned_size: string | null;
  suggested_size: string | null;
  measured_by_type: string | null;
  measured_by_staff_id: string | null;
};

export type ResultOrderLine = { orderId: string; orderItemId: string; orderNumber: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function inchesFromCm(cm: string | undefined): number | null {
  const typed = (cm ?? "").trim();
  if (typed === "") return null;
  const n = Number(typed);
  return Number.isFinite(n) ? Math.round((n / CM_PER_INCH) * 100) / 100 : null;
}

const labelled = (options: readonly SingleSelectOption[], value: string | undefined): string | null => {
  const typed = (value ?? "").trim();
  if (typed === "") return null;
  return options.find((o) => o.value === typed)?.label ?? typed;
};

const labels = (options: readonly SingleSelectOption[], values: readonly string[] | undefined): string[] =>
  (values ?? []).flatMap((v) => labelled(options, v) ?? []);

const yesNo = (v: "yes" | "no" | "" | undefined): boolean | null => (v === "yes" ? true : v === "no" ? false : null);

function notesOf(data: unknown): string | null {
  const notes = data && typeof data === "object" ? (data as { notes?: unknown }).notes : undefined;
  return typeof notes === "string" && notes.trim() ? notes.trim() : null;
}

export function resultFittingView(
  result: PaidResultRow,
  line: ResultOrderLine,
  staffNames: ReadonlyMap<string, string>,
): ResultFittingView | null {
  const a = draftAnswersFrom(result.data);
  const positions = labels(SLEEP_POSITION_OPTIONS, a.sleepPositionType);
  const view: ResultFittingView = {
    id: result.id,
    source: "result",
    orderId: line.orderId,
    orderItemId: line.orderItemId,
    orderNumber: line.orderNumber,
    fittedAt: result.created_at,
    shoulderLengthIn: inchesFromCm(a.shoulderLength),
    neckToBackIn: inchesFromCm(a.neckToBack),
    headToBackIn: inchesFromCm(a.headToBack),
    neckLengthIn: inchesFromCm(a.neckLength),
    recommendedSize: pillowSizeKey(result.assigned_size ?? result.suggested_size),
    configurationType: null,
    profileSide: null,
    sleeperType: positions.length ? positions.join(", ") : null,
    sleepSymptoms: labels(PAIN_AREA_OPTIONS, a.sleepPainAreas),
    bloodPressure: labelled(BLOOD_PRESSURE_OPTIONS, a.bloodPressureLevel),
    acidReflux: yesNo(a.acidReflux),
    earDiscomfortSideSleep: yesNo(a.earDiscomfortSideSleep),
    bedFirmness: labelled(BED_FIRMNESS_OPTIONS, a.bedFirmness),
    usesBolster: yesNo(a.usesBolster),
    ageGroup: labelled(AGE_GROUP_OPTIONS, a.ageGroup),
    gender: labelled(GENDER_OPTIONS, a.gender),
    discoverySource: null,
    referredBy: null,
    servicedBy:
      result.measured_by_type === "staff" && result.measured_by_staff_id
        ? (staffNames.get(result.measured_by_staff_id) ?? null)
        : null,
    notes: notesOf(result.data),
    otherAnswers: [],
  };
  const measured = FITTING_MEASUREMENTS.some(({ key }) => view[key] !== null);
  const answered = [view.sleeperType, view.bloodPressure, view.bedFirmness, view.ageGroup, view.gender, view.notes].some(Boolean);
  const flagged = [view.acidReflux, view.earDiscomfortSideSleep, view.usesBolster].some((v) => v !== null);
  return measured || answered || flagged || view.sleepSymptoms.length > 0 ? view : null;
}

export async function listResultFittings(db: SupabaseClient, customerId: string): Promise<ResultFittingView[]> {
  const { data: lineRows, error } = await db
    .from("customer_purchase_lines")
    .select("order_id, order_item_id")
    .eq("customer_id", customerId)
    .eq("product_type", "pillow");
  if (error) throw new Error(error.message);
  const lines = (lineRows ?? []) as { order_id: string; order_item_id: string }[];
  if (!lines.length) return [];

  const [itemsRes, ordersRes] = await Promise.all([
    db.from("order_items").select("id, customization_snapshot").in("id", [...new Set(lines.map((l) => l.order_item_id))]),
    db.from("orders").select("id, order_number").in("id", [...new Set(lines.map((l) => l.order_id))]),
  ]);
  if (itemsRes.error) throw new Error(itemsRes.error.message);
  if (ordersRes.error) throw new Error(ordersRes.error.message);
  const orderNumbers = new Map(
    ((ordersRes.data ?? []) as { id: string; order_number: string | null }[]).map((o) => [String(o.id), o.order_number ?? null]),
  );
  const resultOfItem = new Map(
    ((itemsRes.data ?? []) as { id: string; customization_snapshot: unknown }[]).flatMap((i) => {
      const resultId = snapshotPillowBuild(i.customization_snapshot)?.resultId;
      return resultId && UUID.test(resultId) ? [[String(i.id), resultId] as const] : [];
    }),
  );
  const lineOfResult = new Map<string, ResultOrderLine>();
  for (const l of lines) {
    const resultId = resultOfItem.get(String(l.order_item_id));
    if (!resultId || lineOfResult.has(resultId)) continue;
    lineOfResult.set(resultId, {
      orderId: String(l.order_id),
      orderItemId: String(l.order_item_id),
      orderNumber: orderNumbers.get(String(l.order_id)) ?? null,
    });
  }
  if (!lineOfResult.size) return [];

  const { data: resultRows, error: resultsErr } = await db
    .from("mp_config_responses")
    .select("id, created_at, data, assigned_size, suggested_size, measured_by_type, measured_by_staff_id")
    .in("id", [...lineOfResult.keys()]);
  if (resultsErr) throw new Error(resultsErr.message);
  const results = (resultRows ?? []) as PaidResultRow[];

  const staffIds = [...new Set(results.flatMap((r) => (r.measured_by_staff_id ? [r.measured_by_staff_id] : [])))];
  const staff = staffIds.length ? await db.from("mp_staff").select("id, name").in("id", staffIds) : { data: [], error: null };
  if (staff.error) throw new Error(staff.error.message);
  const staffNames = new Map(((staff.data ?? []) as { id: string; name: string }[]).map((s) => [String(s.id), s.name]));

  return results
    .flatMap((r) => {
      const line = lineOfResult.get(String(r.id));
      const view = line ? resultFittingView(r, line, staffNames) : null;
      return view ? [view] : [];
    })
    .sort((a, b) => Date.parse(b.fittedAt) - Date.parse(a.fittedAt));
}
