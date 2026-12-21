import { getAdminContext, type AdminContext } from "@/lib/auth/admin";
import { adminActionRecorded } from "@/lib/auth/audit";
import { supabaseAdmin } from "@/lib/supabase/server";
import { RESULT_WORK_ENTITY, withPairedBuild, type ResultWorkAction } from "@/lib/results/staff-work-vocabulary";

export {
  KINDS_OF_WORK,
  RESULT_WORK,
  RESULT_WORK_ENTITY,
  RESULT_WORK_ENTITY_TYPES,
  isResultWorkAction,
  kindOfWork,
  type KindOfWork,
  type ResultWorkAction,
} from "@/lib/results/staff-work-vocabulary";

export type StaffActor = Pick<AdminContext, "userId" | "email" | "memberId">;

export type ResultWork = { action: ResultWorkAction; before?: unknown; after?: unknown };

export async function currentStaff(): Promise<StaffActor | null> {
  try {
    return await getAdminContext();
  } catch {
    return null;
  }
}

async function pairedBuildsOf(ids: readonly string[]): Promise<Map<string, string>> {
  try {
    const { data, error } = await supabaseAdmin().from("mp_config_responses").select("id, paired_build_id").in("id", [...ids]);
    if (error || !data) return new Map();
    return new Map(data.filter((r) => r.paired_build_id).map((r) => [String(r.id), String(r.paired_build_id)]));
  } catch {
    return new Map();
  }
}

export async function recordResultWork(
  input: ResultWork & {
    ctx: StaffActor | null;
    resultIds: ReadonlyArray<string | null | undefined>;
    pairedBuildId?: string | null;
  },
): Promise<void> {
  try {
    if (!input.ctx) return;
    const actor = { userId: input.ctx.userId, email: input.ctx.email, memberId: input.ctx.memberId };
    const ids = [...new Set(input.resultIds.filter((id): id is string => typeof id === "string" && id.length > 0))];
    if (ids.length === 0) return;
    const pairs = input.pairedBuildId === undefined ? await pairedBuildsOf(ids) : null;
    await Promise.all(
      ids.map((id) =>
        adminActionRecorded({
          actor,
          action: input.action,
          entityType: RESULT_WORK_ENTITY,
          entityId: id,
          before: input.before,
          after: withPairedBuild(input.after, pairs ? pairs.get(id) : input.pairedBuildId),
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
  if (edited.length > 0) work.push({ action: "result.measurements_edit", after: { changed: [...edited].sort() } });
  if ("location_id" in saved && textOrNull(saved.location_id) !== textOrNull(existing.location_id)) {
    work.push({
      action: "result.location_change",
      before: { location_id: textOrNull(existing.location_id) },
      after: { location_id: textOrNull(saved.location_id) },
    });
  }
  return work;
}
