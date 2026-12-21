import { isYmd } from "@/lib/format/ymd";
import { addDays, sgtDate } from "@/lib/readjustment/eligibility";
import { isArchivedEntry } from "@/lib/results/archive";
import { stageRows } from "@/lib/results/queue-counts";
import { groupPairs, memberBucket } from "@/lib/results/queue-pairs";
import { BUCKET_LABELS, type BucketOrder } from "@/lib/results/result-stage";
import {
  KINDS_OF_WORK,
  RESULT_WORK,
  RESULT_WORK_ENTITY,
  RESULT_WORK_ENTITY_TYPES,
  isResultWorkAction,
  type ResultWorkAction,
} from "@/lib/results/staff-work-vocabulary";
import { ASSIST_LINK_WORK, MEASURED_BY_WORK, WORK_ACTIONS, type StaffWorkKind, type WorkKindLabel } from "@/lib/staff/work-kinds";
import { selectAll, selectAllIn } from "@/lib/supabase/select-all";
import { supabaseAdmin } from "@/lib/supabase/server";

export type { StaffWorkKind } from "@/lib/staff/work-kinds";

export const STAFF_WORK_PAGE_SIZE = 25;
export const STAFF_WORK_MAX_DAYS = 366;

const DAY_MS = 86_400_000;
const SAME_ACTION_MS = 5_000;

const RECORDED_BEFORE_STAFF_WORK = new Set<ResultWorkAction>([
  "result.cancel",
  "result.filling_mix.save",
  "result.finish_order",
  "result.archive",
  "result.unarchive",
  "result.delete",
  "result.customer_link",
  "result.customer_unlink",
]);

export const STAFF_WORK_ACTIONS = Object.keys(RESULT_WORK) as ResultWorkAction[];

export const ACTIONS_STAFF_WORK_ADDED = STAFF_WORK_ACTIONS.filter((a) => !RECORDED_BEFORE_STAFF_WORK.has(a));

const MEASURED_BY_SET: ResultWorkAction = "result.measured_by_set";
const MEASURED_BY_CHANGE: ResultWorkAction = "result.measured_by_change";

export type StaffWorkRange = { from: string; to: string };

export type StaffWorkScope = "all" | (string & {});

export type StaffWorkWho = { memberId: string; profileId: string | null };

export type StaffWorkSummary = {
  range: StaffWorkRange;
  recordedSince: string | null;
  totals: {
    results: number;
    profilesActive: number;
    measuredByStaff: number;
    measuredByCustomer: number;
    built: number;
    nobodyChosen: number;
  };
  logins: Array<{
    memberId: string;
    email: string;
    roleId: string;
    roleName: string;
    shared: boolean;
    deactivated: boolean;
    profiles: Array<{
      profileId: string | null;
      name: string;
      archived: boolean;
      results: number;
      counts: Record<StaffWorkKind, number>;
      latestAt: string | null;
    }>;
  }>;
};

export type StaffWorkResultsPage = {
  who: { memberId: string; profileId: string | null; name: string; email: string; roleName: string; shared: boolean; archived: boolean };
  range: StaffWorkRange;
  counts: Record<StaffWorkKind | "all", number>;
  rows: Array<{
    resultId: string;
    exists: boolean;
    customerName: string | null;
    customerEmail: string | null;
    paired: boolean;
    reorder: boolean;
    status: string;
    kinds: StaffWorkKind[];
    actions: Array<{ label: string; at: string; fromMeasuredBy?: true }>;
    latestAt: string;
  }>;
  total: number;
  nextCursor: string | null;
};

export type WorkAuditRow = {
  actor_id: string | null;
  actor_email: string | null;
  actor_profile_id: string | null;
  action: string;
  entity_id: string | null;
  created_at: string;
  paired_build_id?: string | null;
  paired_with?: string | null;
};

export type WorkResultRow = {
  id: string;
  created_at: string;
  status: string | null;
  paired_build_id: string | null;
  reordered_from: string | null;
  measured_by_staff_id: string | null;
  assisted_by_admin_id: string | null;
};

export type WorkLogin = { id: string; email: string; auth_user_id: string | null; is_active: boolean; role_id: string };

export type WorkRole = { id: string; name: string };

export type WorkProfile = { id: string; name: string; admin_user_id: string; created_at: string; archived_at: string | null };

export type MeasuredByRow = { entity_id: string; action: string; created_at: string; before: unknown };

export type StaffWorkFacts = {
  range: StaffWorkRange;
  recordedSince: string | null;
  audit: readonly WorkAuditRow[];
  results: readonly WorkResultRow[];
  measuredByHistory: readonly MeasuredByRow[];
  logins: readonly WorkLogin[];
  roles: readonly WorkRole[];
  profiles: readonly WorkProfile[];
};

export type WorkResultDetail = {
  id: string;
  created_at: string;
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  order_id: string | null;
  topup_paid_at: string | null;
  authorized_amount: number | null;
  assigned_at: string | null;
  archived_at: string | null;
  paired_build_id: string | null;
  reordered_from: string | null;
  customer_email: string | null;
  customer_name: string | null;
  order: (BucketOrder & { delivered_at: string | null; needs_attention: boolean | null }) | null;
};

const dayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);

const isDay = (value: unknown): value is string =>
  typeof value === "string" && isYmd(value) && addDays(value, 0) === value;

export function staffWorkRange(from: unknown, to: unknown): StaffWorkRange | null {
  if (!isDay(from) || !isDay(to) || from > to) return null;
  return (dayStart(to) - dayStart(from)) / DAY_MS + 1 <= STAFF_WORK_MAX_DAYS ? { from, to } : null;
}

export function defaultStaffWorkRange(now: Date = new Date()): StaffWorkRange {
  const to = sgtDate(now);
  return { from: addDays(to, -29), to };
}

const sgtMidnight = (ymd: string) => new Date(`${ymd}T00:00:00+08:00`).toISOString();

export function staffWorkBounds(range: StaffWorkRange): { start: string; end: string } {
  return { start: sgtMidnight(range.from), end: sgtMidnight(addDays(range.to, 1)) };
}

const instant = (at: string) => new Date(at).toISOString();

type Seat = StaffWorkWho;

const seatKey = (seat: Seat) => `${seat.memberId}.${seat.profileId ?? "none"}`;

type Done = WorkKindLabel & { action: string; at: string; fromMeasuredBy?: true };

export type WorkedResult = { resultId: string; ids: Set<string>; kinds: Set<StaffWorkKind>; done: Done[]; latestAt: string };

type Worker = Seat & { worked: Map<string, WorkedResult> };

type Ledger = {
  workers: Map<string, Worker>;
  loginsById: Map<string, WorkLogin>;
  profilesById: Map<string, WorkProfile>;
  liveProfiles: (memberId: string) => WorkProfile[];
  byCustomer: Set<string>;
};

function staffWorkLedger(facts: StaffWorkFacts): Ledger {
  const { start, end } = staffWorkBounds(facts.range);
  const inRange = (at: string) => at >= start && at < end;
  const resultsById = new Map(facts.results.map((r) => [r.id, r]));
  const recordedPair = new Map<string, string>();
  for (const row of facts.audit) {
    const anchor = row.paired_build_id ?? row.paired_with;
    if (row.entity_id && anchor && !recordedPair.has(row.entity_id)) recordedPair.set(row.entity_id, anchor);
  }
  const foldOf = (id: string) => recordedPair.get(id) ?? resultsById.get(id)?.paired_build_id ?? id;
  const loginsById = new Map(facts.logins.map((l) => [l.id, l]));
  const loginByAuth = new Map(facts.logins.filter((l) => l.auth_user_id).map((l) => [l.auth_user_id as string, l]));
  const loginByEmail = new Map(facts.logins.map((l) => [l.email.toLowerCase(), l]));
  const profilesById = new Map(facts.profiles.map((p) => [p.id, p]));
  const profilesOf = (memberId: string) => facts.profiles.filter((p) => p.admin_user_id === memberId);
  const liveProfiles = (memberId: string) => profilesOf(memberId).filter((p) => !p.archived_at);
  // ponytail: a row from before the login's first profile existed is read as if that
  // first profile already existed, so a personal login's oldest work stays on it.
  const liveAt = (memberId: string, at: string) => {
    const mine = profilesOf(memberId);
    const first = mine.map((p) => instant(p.created_at)).sort()[0];
    const since = first && first > at ? first : at;
    return mine.filter((p) => instant(p.created_at) <= since && (!p.archived_at || instant(p.archived_at) > at));
  };
  const onLogin = (memberId: string, at: string): Seat => {
    const live = liveAt(memberId, at);
    return { memberId, profileId: live.length === 1 ? live[0]!.id : null };
  };
  const ofProfile = (profileId: string | null): Seat | null => {
    const profile = profileId ? profilesById.get(profileId) : undefined;
    return profile && loginsById.has(profile.admin_user_id) ? { memberId: profile.admin_user_id, profileId: profile.id } : null;
  };
  const ofRow = (row: WorkAuditRow): Seat | null => {
    const named = ofProfile(row.actor_profile_id);
    if (named) return named;
    const login =
      (row.actor_id ? loginByAuth.get(row.actor_id) : undefined) ??
      (row.actor_email ? loginByEmail.get(row.actor_email.toLowerCase()) : undefined);
    return login ? onLogin(login.id, instant(row.created_at)) : null;
  };

  const workers = new Map<string, Worker>();
  const add = (seat: Seat, resultId: string, done: Done) => {
    const key = seatKey(seat);
    const worker = workers.get(key) ?? { ...seat, worked: new Map<string, WorkedResult>() };
    workers.set(key, worker);
    const fold = foldOf(resultId);
    const worked = worker.worked.get(fold) ?? { resultId: fold, ids: new Set<string>(), kinds: new Set<StaffWorkKind>(), done: [], latestAt: done.at };
    worker.worked.set(fold, worked);
    worked.ids.add(resultId);
    worked.kinds.add(done.kind);
    const again = worked.done.some(
      (d) => d.action === done.action && Math.abs(Date.parse(d.at) - Date.parse(done.at)) < SAME_ACTION_MS,
    );
    if (!again) worked.done.push(done);
    if (done.at > worked.latestAt) worked.latestAt = done.at;
  };

  const setRow = new Set<string>();
  const firstChange = new Map<string, MeasuredByRow>();
  for (const row of [...facts.measuredByHistory, ...facts.audit]) {
    if (row.entity_id && row.action === MEASURED_BY_SET) setRow.add(row.entity_id);
  }
  for (const row of facts.measuredByHistory) {
    const seen = firstChange.get(row.entity_id);
    if (row.action === MEASURED_BY_CHANGE && (!seen || instant(row.created_at) < instant(seen.created_at))) firstChange.set(row.entity_id, row);
  }
  const originalMeasuredBy = (r: WorkResultRow) => {
    const change = firstChange.get(r.id);
    if (!change) return { byStaff: Boolean(r.measured_by_staff_id), staffId: r.measured_by_staff_id };
    const before = (change.before && typeof change.before === "object" ? change.before : {}) as Record<string, unknown>;
    const staffId = typeof before.measured_by_staff_id === "string" ? before.measured_by_staff_id : null;
    return { byStaff: before.measured_by_type === "staff", staffId };
  };
  const audit = facts.audit
    .filter((row) => row.entity_id && isResultWorkAction(row.action) && inRange(instant(row.created_at)))
    .sort((a, b) => instant(a.created_at).localeCompare(instant(b.created_at)));
  for (const row of audit) {
    const seat = ofRow(row);
    if (seat) add(seat, row.entity_id as string, { action: row.action, ...WORK_ACTIONS[row.action as ResultWorkAction], at: instant(row.created_at) });
  }

  const byCustomer = new Set<string>();
  for (const r of facts.results) {
    const at = instant(r.created_at);
    if (!inRange(at) || r.reordered_from) continue;
    const original = setRow.has(r.id) ? null : originalMeasuredBy(r);
    const byStaff = original ? original.byStaff : Boolean(r.measured_by_staff_id);
    if (!byStaff && r.status != null) byCustomer.add(foldOf(r.id));
    const measurer = original?.byStaff ? ofProfile(original.staffId) : null;
    if (measurer) add(measurer, r.id, { action: "measured_by", ...MEASURED_BY_WORK, at, fromMeasuredBy: true });
    if (r.assisted_by_admin_id && loginsById.has(r.assisted_by_admin_id)) {
      add(onLogin(r.assisted_by_admin_id, at), r.id, { action: "assist_link", ...ASSIST_LINK_WORK, at });
    }
  }

  return { workers, loginsById, profilesById, liveProfiles, byCustomer };
}

const nobodyName = (liveCount: number) => (liveCount === 0 ? "No Staff profile" : "Nobody chosen");

function seatStats(worker: Worker | undefined) {
  const counts: Record<StaffWorkKind, number> = { measured: 0, built: 0, payment: 0, other: 0 };
  let latestAt: string | null = null;
  for (const w of worker?.worked.values() ?? []) {
    for (const kind of w.kinds) counts[kind] += 1;
    if (latestAt === null || w.latestAt > latestAt) latestAt = w.latestAt;
  }
  return { results: worker?.worked.size ?? 0, counts, latestAt };
}

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

export function summariseStaffWork(facts: StaffWorkFacts, scope: StaffWorkScope): StaffWorkSummary {
  const ledger = staffWorkLedger(facts);
  const roleName = new Map(facts.roles.map((r) => [r.id, r.name]));
  const inScope = facts.logins.filter((l) => scope === "all" || l.role_id === scope);
  const scopeIds = new Set(inScope.map((l) => l.id));
  const scoped = [...ledger.workers.values()].filter((w) => scopeIds.has(w.memberId));

  const logins = inScope
    .map((login) => {
      const live = ledger.liveProfiles(login.id);
      const here = scoped.filter((w) => w.memberId === login.id);
      const results = new Set(here.flatMap((w) => [...w.worked.keys()])).size;
      const named = facts.profiles
        .filter((p) => p.admin_user_id === login.id)
        .filter((p) => !p.archived_at || ledger.workers.has(seatKey({ memberId: login.id, profileId: p.id })))
        .map((p) => ({
          profileId: p.id as string | null,
          name: p.name,
          archived: Boolean(p.archived_at),
          ...seatStats(ledger.workers.get(seatKey({ memberId: login.id, profileId: p.id }))),
        }))
        .sort((a, b) => b.results - a.results || byName(a.name, b.name));
      const nobody = ledger.workers.get(seatKey({ memberId: login.id, profileId: null }));
      const profiles = nobody
        ? [...named, { profileId: null, name: nobodyName(live.length), archived: false, ...seatStats(nobody) }]
        : named;
      return {
        results,
        login: {
          memberId: login.id,
          email: login.email,
          roleId: login.role_id,
          roleName: roleName.get(login.role_id) ?? "",
          shared: live.length >= 2,
          deactivated: !login.is_active,
          profiles,
        },
      };
    })
    .filter((l) => !l.login.deactivated || l.results > 0)
    .sort((a, b) => b.results - a.results || byName(a.login.email, b.login.email))
    .map((l) => l.login);

  const distinct = (workers: readonly Worker[], keep: (w: WorkedResult) => boolean = () => true) =>
    new Set(workers.flatMap((w) => [...w.worked.values()].filter(keep).map((x) => x.resultId))).size;
  const unpicked = scoped.filter((w) => w.profileId === null);

  return {
    range: facts.range,
    recordedSince: facts.recordedSince ? sgtDate(facts.recordedSince) : null,
    totals: {
      results: distinct(scoped),
      profilesActive: scoped.filter((w) => w.profileId !== null).length,
      measuredByStaff: distinct(scoped, (x) => x.kinds.has("measured")),
      measuredByCustomer: ledger.byCustomer.size,
      built: distinct(scoped, (x) => x.kinds.has("built")),
      nobodyChosen: distinct(unpicked),
    },
    logins,
  };
}

const CURSOR = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([\w-]{1,64})$/;

export const isStaffWorkCursor = (value: string) => CURSOR.test(value);

const cursorOf = (w: WorkedResult) => `${w.latestAt}|${w.resultId}`;

const newestFirst = (a: WorkedResult, b: WorkedResult) =>
  a.latestAt === b.latestAt ? (a.resultId < b.resultId ? 1 : a.resultId > b.resultId ? -1 : 0) : a.latestAt < b.latestAt ? 1 : -1;

export type StaffWorkPageQuery = { who: StaffWorkWho; kind: StaffWorkKind | "all"; cursor: string | null };

export type StaffWorkPageHead = Omit<StaffWorkResultsPage, "rows"> & { items: WorkedResult[] };

export function pageOfStaffWork(facts: StaffWorkFacts, query: StaffWorkPageQuery): StaffWorkPageHead {
  const ledger = staffWorkLedger(facts);
  const login = ledger.loginsById.get(query.who.memberId);
  if (!login) throw new Error("Unknown login");
  const profile = query.who.profileId ? ledger.profilesById.get(query.who.profileId) : undefined;
  if (query.who.profileId && profile?.admin_user_id !== login.id) throw new Error("Unknown Staff profile");
  const after = query.cursor ? CURSOR.exec(query.cursor) : null;
  if (query.cursor && !after) throw new Error("Invalid cursor");

  const live = ledger.liveProfiles(login.id);
  const worker = ledger.workers.get(seatKey(query.who));
  const stats = seatStats(worker);
  const matching = [...(worker?.worked.values() ?? [])]
    .filter((w) => query.kind === "all" || w.kinds.has(query.kind))
    .sort(newestFirst);
  const rest = after
    ? matching.filter((w) => w.latestAt < after[1]! || (w.latestAt === after[1] && w.resultId < after[2]!))
    : matching;
  const items = rest.slice(0, STAFF_WORK_PAGE_SIZE);

  return {
    who: {
      memberId: login.id,
      profileId: profile?.id ?? null,
      name: profile?.name ?? nobodyName(live.length),
      email: login.email,
      roleName: facts.roles.find((r) => r.id === login.role_id)?.name ?? "",
      shared: live.length >= 2,
      archived: Boolean(profile?.archived_at),
    },
    range: facts.range,
    counts: { all: stats.results, ...stats.counts },
    total: matching.length,
    items,
    nextCursor: rest.length > items.length ? cursorOf(items[items.length - 1]!) : null,
  };
}

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

export function staffWorkRows(
  items: readonly WorkedResult[],
  details: readonly WorkResultDetail[],
  now: Date = new Date(),
): StaffWorkResultsPage["rows"] {
  const staged = stageRows(details, now);
  const stagedById = new Map(staged.map((m) => [m.row.id, m]));
  const entryByLead = new Map(groupPairs(staged).map((e) => [e.lead.row.id, e]));

  return items.map((item) => {
    const lead = details.find((d) => d.id === item.resultId) ?? null;
    const members = [
      ...(lead ? [lead] : []),
      ...details.filter((d) => d.id !== item.resultId && (d.paired_build_id === item.resultId || item.ids.has(d.id))),
    ];
    const stagedLead = lead ? stagedById.get(lead.id) : undefined;
    const entry = lead ? entryByLead.get(lead.id) ?? (stagedLead ? { lead: stagedLead, companion: null } : undefined) : undefined;
    const status = !lead
      ? "Deleted"
      : entry && isArchivedEntry(entry)
        ? "Archived"
        : lead.status == null
          ? "Draft"
          : BUCKET_LABELS[memberBucket(stagedLead!)];
    return {
      resultId: item.resultId,
      exists: lead !== null,
      customerName: members.map((m) => text(m.customer_name)).find(Boolean) ?? null,
      customerEmail: members.map((m) => text(m.customer_email)).find(Boolean) ?? null,
      paired: members.length > 1 || Boolean(lead?.paired_build_id) || [...item.ids].some((id) => id !== item.resultId),
      reorder: Boolean(lead?.reordered_from),
      status,
      kinds: KINDS_OF_WORK.filter((k) => item.kinds.has(k)),
      actions: [...item.done]
        .sort((a, b) => b.at.localeCompare(a.at))
        .map((d) => ({ label: d.label, at: d.at, ...(d.fromMeasuredBy ? { fromMeasuredBy: true as const } : {}) })),
      latestAt: item.latestAt,
    };
  });
}

const AUDIT_COLUMNS =
  "id, actor_id, actor_email, actor_profile_id, action, entity_id, created_at, paired_build_id:after->>paired_build_id, paired_with:after->>paired_with";
const RESULT_COLUMNS = "id, created_at, status, paired_build_id, reordered_from, measured_by_staff_id, assisted_by_admin_id";
const DETAIL_COLUMNS =
  "id, created_at, status, source, payment_intent_id, order_id, topup_paid_at, authorized_amount, assigned_at, archived_at, paired_build_id, reordered_from, customer_email, customer_name:data->>name";

type Admin = ReturnType<typeof supabaseAdmin>;

async function loadRoles(admin: Admin): Promise<WorkRole[]> {
  return (await selectAll(() => admin.from("admin_roles").select("id, name").order("id"))) as WorkRole[];
}

async function loadRecordedSince(admin: Admin): Promise<string | null> {
  const { data, error } = await admin
    .from("admin_audit_log")
    .select("created_at")
    .eq("entity_type", RESULT_WORK_ENTITY)
    .in("action", ACTIONS_STAFF_WORK_ADDED)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.created_at as string | undefined) ?? null;
}

export async function loadStaffWorkFacts(range: StaffWorkRange, roles?: WorkRole[]): Promise<StaffWorkFacts> {
  const admin = supabaseAdmin();
  const { start, end } = staffWorkBounds(range);
  const createdIn = (column: "measured_by_staff_id" | "assisted_by_admin_id" | "status") =>
    selectAll(() =>
      admin.from("mp_config_responses").select(RESULT_COLUMNS).gte("created_at", start).lt("created_at", end).not(column, "is", null).order("id"),
    ) as Promise<WorkResultRow[]>;

  const [audit, recordedSince, measured, assisted, submitted, logins, profiles, allRoles] = await Promise.all([
    selectAll(() =>
      admin
        .from("admin_audit_log")
        .select(AUDIT_COLUMNS)
        .in("entity_type", [...RESULT_WORK_ENTITY_TYPES])
        .in("action", STAFF_WORK_ACTIONS)
        .gte("created_at", start)
        .lt("created_at", end)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
    ) as Promise<WorkAuditRow[]>,
    loadRecordedSince(admin),
    createdIn("measured_by_staff_id"),
    createdIn("assisted_by_admin_id"),
    createdIn("status"),
    selectAll(() => admin.from("admin_users").select("id, email, auth_user_id, is_active, role_id").order("id")) as Promise<WorkLogin[]>,
    selectAll(() => admin.from("mp_staff").select("id, name, admin_user_id, created_at, archived_at").order("id")) as Promise<WorkProfile[]>,
    roles ? Promise.resolve(roles) : loadRoles(admin),
  ]);

  const results = new Map<string, WorkResultRow>();
  for (const r of [...measured, ...assisted, ...submitted]) results.set(r.id, r);
  const touched = [...new Set(audit.map((a) => a.entity_id).filter((id): id is string => Boolean(id) && !results.has(id as string)))];
  const linked = (await selectAllIn(touched, (ids) =>
    admin.from("mp_config_responses").select(RESULT_COLUMNS).in("id", ids).order("id"),
  )) as WorkResultRow[];
  for (const r of linked) results.set(r.id, r);

  const setInRange = new Set(audit.filter((a) => a.action === MEASURED_BY_SET).map((a) => a.entity_id));
  const createdInRange = (r: WorkResultRow) => instant(r.created_at) >= start && instant(r.created_at) < end;
  const unset = [...results.values()].filter((r) => !r.reordered_from && !setInRange.has(r.id) && createdInRange(r)).map((r) => r.id);
  const measuredByHistory = (await selectAllIn(unset, (ids) =>
    admin
      .from("admin_audit_log")
      .select("entity_id, action, created_at, before")
      .eq("entity_type", RESULT_WORK_ENTITY)
      .in("action", [MEASURED_BY_SET, MEASURED_BY_CHANGE])
      .in("entity_id", ids)
      .order("id"),
  )) as MeasuredByRow[];

  return {
    range,
    recordedSince,
    audit,
    results: [...results.values()],
    measuredByHistory,
    logins,
    roles: allRoles,
    profiles,
  };
}

type OrderRow = { id: string; status: string | null; paid_at: string | null; delivered_at: string | null; needs_attention: boolean | null };
type LinkRow = { order_id: string; last_sent_at: string | null; expires_at: string | null };

async function loadResultDetails(admin: Admin, resultIds: readonly string[]): Promise<WorkResultDetail[]> {
  if (!resultIds.length) return [];
  const [byId, partners] = await Promise.all([
    selectAllIn(resultIds, (ids) => admin.from("mp_config_responses").select(DETAIL_COLUMNS).in("id", ids).order("id")),
    selectAllIn(resultIds, (ids) => admin.from("mp_config_responses").select(DETAIL_COLUMNS).in("paired_build_id", ids).order("id")),
  ]);
  const rows = new Map<string, Omit<WorkResultDetail, "order">>();
  for (const r of [...byId, ...partners] as Omit<WorkResultDetail, "order">[]) rows.set(r.id, r);
  const orderIds = [...new Set([...rows.values()].map((r) => r.order_id).filter((id): id is string => Boolean(id)))];
  const [orders, links] = await Promise.all([
    selectAllIn(orderIds, (ids) => admin.from("orders").select("id, status, paid_at, delivered_at, needs_attention").in("id", ids).order("id")),
    selectAllIn(orderIds, (ids) => admin.from("order_payment_links").select("order_id, last_sent_at, expires_at").in("order_id", ids).order("order_id")),
  ]);
  const orderById = new Map((orders as OrderRow[]).map((o) => [o.id, o]));
  const linkByOrder = new Map((links as LinkRow[]).map((l) => [l.order_id, l]));
  return [...rows.values()].map((r) => {
    const order = r.order_id ? orderById.get(r.order_id) : undefined;
    const link = r.order_id ? linkByOrder.get(r.order_id) : undefined;
    return {
      ...r,
      authorized_amount: r.authorized_amount == null ? null : Number(r.authorized_amount),
      order: order
        ? {
            status: order.status,
            paid_at: order.paid_at,
            delivered_at: order.delivered_at,
            needs_attention: order.needs_attention,
            payment_link_sent_at: link?.last_sent_at ?? null,
            payment_link_expires_at: link?.expires_at ?? null,
          }
        : null,
    };
  });
}

export async function staffWorkSummary(query: { range: StaffWorkRange; scope: StaffWorkScope }): Promise<StaffWorkSummary> {
  const roles = await loadRoles(supabaseAdmin());
  if (query.scope !== "all" && !roles.some((r) => r.id === query.scope)) throw new Error("Unknown role");
  return summariseStaffWork(await loadStaffWorkFacts(query.range, roles), query.scope);
}

export async function staffWorkResults(query: StaffWorkPageQuery & { range: StaffWorkRange }): Promise<StaffWorkResultsPage> {
  const facts = await loadStaffWorkFacts(query.range);
  const { items, ...head } = pageOfStaffWork(facts, query);
  const details = await loadResultDetails(supabaseAdmin(), items.flatMap((i) => [i.resultId, ...i.ids]));
  return { ...head, rows: staffWorkRows(items, details) };
}
