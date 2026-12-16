import { entryMembers, productLabel, type QueueEntry, type QueueRow } from "./queue-pairs";
import { STUCK_REASON_LABELS, type ResultStage, type StuckReason } from "./result-stage";

export type ArchiveRow = QueueRow & {
  archived_at?: string | null;
  source?: string | null;
};

export type ArchiveMember<R extends ArchiveRow = ArchiveRow> = {
  row: R;
  stage: ResultStage;
  stuckReason: StuckReason | null;
};

const QUIET_STUCK = new Set<StuckReason>(["abandoned_checkout", "measurement_residue"]);

export function archiveRefusal(m: ArchiveMember): string | null {
  switch (m.stage) {
    case "measurement_only":
    case "closed":
    case "handed_over":
      return null;
    case "needs_assign":
      return m.row.payment_intent_id
        ? "A card hold is on it. Assign or cancel it first."
        : null;
    case "awaiting_customer":
      return "The customer can still pay. Cancel it first.";
    case "awaiting_payment":
      return "Its order is waiting to be paid. Cancel the order first.";
    case "to_build":
    case "building":
    case "shipped":
      return "Its order isn't delivered yet.";
    case "stuck":
      if (m.stuckReason && QUIET_STUCK.has(m.stuckReason)) return null;
      return `Stuck: ${m.stuckReason ? STUCK_REASON_LABELS[m.stuckReason] : "needs a look"}`;
  }
}

export function isArchived(m: ArchiveMember): boolean {
  return Boolean(m.row.archived_at) && archiveRefusal(m) === null;
}

export function entryArchiveRefusal<R extends ArchiveRow, M extends ArchiveMember<R>>(
  entry: QueueEntry<R, M>,
): string | null {
  for (const m of entryMembers(entry)) {
    const refusal = archiveRefusal(m);
    if (refusal) return entry.companion ? `${productLabel(m.row)}: ${refusal}` : refusal;
  }
  return null;
}

export function isArchivedEntry<R extends ArchiveRow, M extends ArchiveMember<R>>(
  entry: QueueEntry<R, M>,
): boolean {
  return entryMembers(entry).every(isArchived);
}
