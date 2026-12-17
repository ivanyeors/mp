import { isArchivedEntry, type ArchiveRow } from "./archive";
import { countBuckets, groupPairs, type QueueEntry, type QueueRow } from "./queue-pairs";
import {
  resultStage,
  STAGE_BUCKETS,
  type BucketOrder,
  type ResultStage,
  type StageBucket,
  type StuckReason,
} from "./result-stage";

export const QUEUE_TABS = [...STAGE_BUCKETS, "archived"] as const;

export type QueueTab = StageBucket | "archived";

export type QueueCounts = Record<QueueTab, number>;

export type StageableRow = QueueRow &
  ArchiveRow & {
    status?: string | null;
    source?: string | null;
    payment_intent_id?: string | null;
    created_at: string;
    order_id?: string | null;
    topup_paid_at?: string | null;
    authorized_amount?: number | null;
    order?:
      | (BucketOrder & { delivered_at?: string | null; needs_attention?: boolean | null })
      | null;
  };

export type StagedMember<R extends StageableRow> = {
  row: R;
  stage: ResultStage;
  stuckReason: StuckReason | null;
};

export function stageRows<R extends StageableRow>(rows: ReadonlyArray<R>, now: Date): StagedMember<R>[] {
  return rows.map((row) => ({
    row,
    ...resultStage(
      {
        status: row.status ?? null,
        source: row.source ?? null,
        payment_intent_id: row.payment_intent_id ?? null,
        created_at: row.created_at,
        order_id: row.order_id ?? null,
        topup_paid_at: row.topup_paid_at ?? null,
        authorized_amount: row.authorized_amount ?? null,
        order: row.order
          ? {
              status: row.order.status ?? null,
              delivered_at: row.order.delivered_at ?? null,
              needs_attention: row.order.needs_attention ?? null,
            }
          : null,
      },
      now,
    ),
  }));
}

export function queueCounts<R extends StageableRow>(
  entries: ReadonlyArray<QueueEntry<R, StagedMember<R>>>,
): QueueCounts {
  const archived = entries.filter(isArchivedEntry);
  const open = entries.filter((e) => !isArchivedEntry(e));
  return { ...countBuckets(open), archived: archived.length };
}

export function countQueue<R extends StageableRow>(rows: ReadonlyArray<R>, now: Date = new Date()): QueueCounts {
  return queueCounts(groupPairs<R, StagedMember<R>>(stageRows(rows, now)));
}

export function openingTab(counts: Pick<QueueCounts, "to_do">): QueueTab {
  return counts.to_do > 0 ? "to_do" : "waiting";
}

export const ACTION_TABS = ["to_do", "waiting"] as const satisfies readonly QueueTab[];

export function coversActionTabs<R extends StageableRow>(rows: ReadonlyArray<R>, counts: QueueCounts, now: Date = new Date()): boolean {
  const listed = countQueue(rows, now);
  return ACTION_TABS.every((tab) => listed[tab] >= counts[tab]);
}

export function newRows<R extends { id: string }>(listed: ReadonlyArray<R>, page: ReadonlyArray<R>): R[] {
  const ids = new Set(listed.map((r) => r.id));
  return page.filter((r) => !ids.has(r.id));
}
