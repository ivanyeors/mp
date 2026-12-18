import type { Sleeper } from "@/lib/customer-pillow/people";
import { resultPerson, type ResultPerson } from "@/lib/customer-pillow/result-sleepers";
import { resultUnit, type StaffUnit } from "@/lib/customer-pillow/staff";
import type { ResultSizingPhoto } from "@/lib/results/admin/sizing-photos";
import { entryArchiveRefusal, isArchivedEntry } from "./archive";
import { stageRows, QUEUE_TABS, type QueueTab, type StageableRow, type StagedMember } from "./queue-counts";
import { entryBuckets, entryMembers, groupPairs, memberBucket, type QueueEntry } from "./queue-pairs";
import { rowStatus, type QueueRowFacts, type RowStatus } from "./queue-row";

export type AccountQueueRow = StageableRow &
  QueueRowFacts & {
    id: string;
    data?: unknown;
    source?: string | null;
    customer_id?: string | null;
    staff_linked?: boolean | null;
    photos?: ResultSizingPhoto[] | null;
  };

export type AccountQueue = { rows: AccountQueueRow[]; olderNotShown: boolean };

export type AccountEntry<R extends AccountQueueRow = AccountQueueRow> = {
  entry: QueueEntry<R, StagedMember<R>>;
  tabs: QueueTab[];
  statuses: { row: R; status: RowStatus }[];
  archived: boolean;
  archiveRefusal: string | null;
  dropped: boolean;
  staffLinked: boolean;
};

const memberInput = <R extends AccountQueueRow>(m: StagedMember<R>) => ({ ...m.row, stage: m.stage, stuckReason: m.stuckReason });

export function accountEntries<R extends AccountQueueRow>(rows: readonly R[], now: Date = new Date()): AccountEntry<R>[] {
  return groupPairs<R, StagedMember<R>>(stageRows(rows, now)).map((entry) => {
    const members = entryMembers(entry);
    const archived = isArchivedEntry(entry);
    const buckets = entryBuckets(entry);
    return {
      entry,
      tabs: archived ? ["archived"] : QUEUE_TABS.filter((tab) => tab !== "archived" && buckets.has(tab)),
      statuses: members.map((m) => ({ row: m.row, status: rowStatus(memberInput(m), now) })),
      archived,
      archiveRefusal: archived ? null : entryArchiveRefusal(entry),
      dropped: members.every((m) => memberBucket(m) === "dropped"),
      staffLinked: members.some((m) => Boolean(m.row.staff_linked)),
    };
  });
}

export function personOnAccount(
  row: { id: string; source?: string | null; data?: unknown },
  units: readonly StaffUnit[],
  sleepers: readonly Sleeper[],
): ResultPerson {
  const unit = resultUnit(units, row.id);
  if (unit) return unit.forSomeoneUnnamed ? { someoneElse: true } : { sleeperId: unit.sleeperId };
  return resultPerson({ source: row.source ?? null, data: row.data }, sleepers);
}

export function isPersons(person: ResultPerson, sleeperId: string | null): boolean {
  return "sleeperId" in person && person.sleeperId === sleeperId;
}
