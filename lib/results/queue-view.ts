import { holdClockStart } from "./hold-clock";
import { QUEUE_TABS, type QueueTab } from "./queue-counts";
import { entryMembers, memberBucket, type OrderFilter, type QueueEntry, type QueueMember, type QueueRow } from "./queue-pairs";

export const QUEUE_SOURCES = ["all", "online_purchase", "online_customization", "staff_assisted", "manual"] as const;

export type QueueSource = (typeof QUEUE_SOURCES)[number];

export const ORDER_FILTERS: readonly OrderFilter[] = ["all", "has_order", "no_order", "mismatch"];

export type QueueView = { tab: QueueTab | null; search: string; source: QueueSource; order: OrderFilter };

type ParamReader = { get(name: string): string | null };

const oneOf = <T extends string>(allowed: readonly T[], value: string | null): T | null =>
  allowed.includes(value as T) ? (value as T) : null;

export function parseQueueView(params: ParamReader): QueueView {
  return {
    tab: oneOf(QUEUE_TABS, params.get("tab")),
    search: params.get("q") ?? "",
    source: oneOf(QUEUE_SOURCES, params.get("source")) ?? "all",
    order: oneOf(ORDER_FILTERS, params.get("order")) ?? "all",
  };
}

export function queueViewQuery(view: QueueView): string {
  const params = new URLSearchParams();
  if (view.tab) params.set("tab", view.tab);
  if (view.search) params.set("q", view.search);
  if (view.source !== "all") params.set("source", view.source);
  if (view.order !== "all") params.set("order", view.order);
  return params.toString();
}

export const RESULTS_PATH = "/settings/results";

export function resultsTabHref(tab: QueueTab): string {
  return `${RESULTS_PATH}?${queueViewQuery({ tab, search: "", source: "all", order: "all" })}`;
}

export type SortableRow = QueueRow & {
  created_at: string;
  card_authorized_at?: string | null;
};

const time = (iso: string | null | undefined): number => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

export function waitStartedAt<R extends SortableRow>(m: QueueMember<R>, tab: QueueTab): number {
  const { row } = m;
  if (row.payment_intent_id) return time(holdClockStart(row.created_at, row.card_authorized_at));
  if (tab === "waiting") return time(row.assigned_at ?? row.created_at);
  return time(row.created_at);
}

function membersIn<R extends SortableRow, M extends QueueMember<R>>(entry: QueueEntry<R, M>, tab: QueueTab): M[] {
  const members = entryMembers(entry);
  if (tab === "archived") return members;
  const inTab = members.filter((m) => memberBucket(m) === tab);
  return inTab.length > 0 ? inTab : members;
}

function sortKey<R extends SortableRow, M extends QueueMember<R>>(entry: QueueEntry<R, M>, tab: QueueTab): number {
  const members = membersIn(entry, tab);
  if (tab === "to_do" || tab === "waiting") return Math.min(...members.map((m) => waitStartedAt(m, tab)));
  return -Math.max(...members.map((m) => time(m.row.created_at)));
}

export function sortEntries<R extends SortableRow, M extends QueueMember<R>>(
  entries: ReadonlyArray<QueueEntry<R, M>>,
  tab: QueueTab,
): QueueEntry<R, M>[] {
  return entries
    .map((entry) => ({ entry, key: sortKey(entry, tab) }))
    .sort((a, b) => a.key - b.key || a.entry.lead.row.id.localeCompare(b.entry.lead.row.id))
    .map((s) => s.entry);
}
