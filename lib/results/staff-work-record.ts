import { getAdminContext, type AdminContext } from "@/lib/auth/admin";
import { adminActionRecorded } from "@/lib/auth/audit";
import { supabaseAdmin } from "@/lib/supabase/server";

export const RESULT_WORK_ENTITY = "mp_config_response";

export const RESULT_WORK_ENTITY_TYPES = [RESULT_WORK_ENTITY, "result"] as const;

export const KINDS_OF_WORK = ["measured", "built", "payment", "other"] as const;

export type KindOfWork = (typeof KINDS_OF_WORK)[number];

export const RESULT_WORK = {
  "result.measured_by_set": "measured",
  "result.measured_by_change": "measured",
  "result.send_to_build_team": "other",
  "result.measurements_edit": "other",
  "result.location_change": "other",
  "result.assign": "built",
  "result.filling_mix.save": "built",
  "result.reconfigure": "built",
  "result.finish_for_customer": "built",
  "result.request_payment": "payment",
  "result.card_request": "payment",
  "result.pay_link_made": "payment",
  "result.pay_in_store_made": "payment",
  "result.paid_in_store": "payment",
  "result.marked_paid": "payment",
  "result.cancel": "other",
  "result.archive": "other",
  "result.unarchive": "other",
  "result.delete": "other",
  "result.finish_order": "other",
  "result.customer_link": "other",
  "result.customer_unlink": "other",
  "result.order_link": "other",
  "result.order_unlink": "other",
  "result.created_for_order": "other",
  "result.dropped_by_order_cancel": "other",
} as const satisfies Record<string, KindOfWork>;

export type ResultWorkAction = keyof typeof RESULT_WORK;

export const isResultWorkAction = (action: string): action is ResultWorkAction => Object.hasOwn(RESULT_WORK, action);

export const kindOfWork = (action: string): KindOfWork | null => (isResultWorkAction(action) ? RESULT_WORK[action] : null);

export type StaffActor = Pick<AdminContext, "userId" | "email" | "memberId">;

export type ResultWork = { action: ResultWorkAction; before?: unknown; after?: unknown };

export async function currentStaff(): Promise<StaffActor | null> {
  try {
    return await getAdminContext();
  } catch {
    return null;
  }
}

export async function recordResultWork(
  input: ResultWork & { ctx: StaffActor | null; resultIds: ReadonlyArray<string | null | undefined> },
): Promise<void> {
  try {
    if (!input.ctx) return;
    const actor = { userId: input.ctx.userId, email: input.ctx.email, memberId: input.ctx.memberId };
    const ids = [...new Set(input.resultIds.filter((id): id is string => typeof id === "string" && id.length > 0))];
    await Promise.all(
      ids.map((id) =>
        adminActionRecorded({
          actor,
          action: input.action,
          entityType: RESULT_WORK_ENTITY,
          entityId: id,
          before: input.before,
          after: input.after,
        }),
      ),
    );
  } catch {
    return;
  }
}

export async function resultIdsOfOrder(orderId: string, status?: string): Promise<string[]> {
  try {
    const read = supabaseAdmin().from("mp_config_responses").select("id").eq("order_id", orderId);
    const { data, error } = await (status ? read.eq("status", status) : read);
    if (error) return [];
    return (data ?? []).map((r) => String(r.id));
  } catch {
    return [];
  }
}

type Answers = Record<string, unknown>;

const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Answers)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

const sameAnswer = (a: unknown, b: unknown) =>
  (blank(a) && blank(b)) || JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

const textOrNull = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);

const answersOf = (v: unknown): Answers => (v && typeof v === "object" && !Array.isArray(v) ? (v as Answers) : {});

function measuredByOf(row: Answers): { measured_by_type: string | null; measured_by_staff_id: string | null } {
  const type = textOrNull(row.measured_by_type);
  return { measured_by_type: type, measured_by_staff_id: type === "staff" ? textOrNull(row.measured_by_staff_id) : null };
}

const pick = (answers: Answers, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, answers[k] ?? null]));

type ConfiguratorSave = {
  autosave: boolean;
  existing: Answers | null;
  saved: Answers;
  sentKeys: readonly string[];
  finalized: boolean;
};

export function configuratorWork(save: ConfiguratorSave): ResultWork[] {
  try {
    return workOfSave(save);
  } catch {
    return [];
  }
}

function workOfSave(save: ConfiguratorSave): ResultWork[] {
  const { existing, saved } = save;
  const work: ResultWork[] = [];
  const finalizedAs = { is_final: true, status: textOrNull(saved.status) ?? textOrNull(existing?.status) };

  if (!existing) {
    const stamped = measuredByOf(saved);
    if (stamped.measured_by_staff_id) work.push({ action: "result.measured_by_set", after: stamped });
    if (save.finalized) work.push({ action: "result.send_to_build_team", after: finalizedAs });
    return work;
  }
  if (save.finalized) {
    work.push({ action: "result.send_to_build_team", before: { status: textOrNull(existing.status) }, after: finalizedAs });
  }
  if (save.autosave) return work;

  const before = measuredByOf(existing);
  const after = measuredByOf(saved);
  const measuredByChanged =
    "measured_by_type" in saved &&
    ((before.measured_by_type ?? "by_user") !== (after.measured_by_type ?? "by_user") ||
      before.measured_by_staff_id !== after.measured_by_staff_id);
  if (measuredByChanged) work.push({ action: "result.measured_by_change", before, after });
  if (existing.status == null) return work;

  const was = answersOf(existing.data);
  const now = answersOf(saved.data);
  const edited = save.sentKeys.filter((k) => !sameAnswer(now[k], was[k]));
  if (edited.length > 0) work.push({ action: "result.measurements_edit", before: pick(was, edited), after: pick(now, edited) });
  if ("location_id" in saved && textOrNull(saved.location_id) !== textOrNull(existing.location_id)) {
    work.push({
      action: "result.location_change",
      before: { location_id: textOrNull(existing.location_id) },
      after: { location_id: textOrNull(saved.location_id) },
    });
  }
  return work;
}
