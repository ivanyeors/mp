import { draftProgress } from "./draft-progress";
import type { DropReasonKind } from "./drop-reason-kinds";
import {
  bucketFor,
  resultStage,
  unpaidOrderReopened,
  type BucketInput,
  type BucketOrder,
  type StageInput,
} from "./result-stage";

export type { DropReasonKind };

export interface DropReason {
  kind: DropReasonKind;
  label: string;
}

export type DropInput = BucketInput & { data?: unknown };

const ENDED_REASON: Record<string, DropReason> = {
  declined: { kind: "declined", label: "Declined" },
  expired: { kind: "hold_expired", label: "Hold expired" },
  cancelled: { kind: "cancelled", label: "Cancelled" },
};

export function dropReason(input: DropInput): DropReason | null {
  if (bucketFor(input) !== "dropped") return null;
  if (unpaidOrderReopened(input)) return { kind: "did_not_pay", label: "Did not pay" };
  if (input.stuckReason === "abandoned_checkout") return { kind: "card_step", label: "Left at the card step" };
  if (input.stuckReason === "measurement_residue") return { kind: "saved_not_bought", label: "Saved, not bought" };
  const ended = ENDED_REASON[input.status ?? ""];
  if (ended) return ended;
  return { kind: "stopped", label: draftProgress(input.data).label };
}

export interface DropRowFacts {
  status: string | null;
  source: string | null;
  payment_intent_id: string | null;
  created_at: string | null;
  order_id: string | null;
  topup_paid_at: string | null;
  authorized_amount: number | null;
  assigned_at: string | null;
  order: (StageInput["order"] & BucketOrder) | null;
  data?: unknown;
}

export function rowDropReason(row: DropRowFacts, now: Date = new Date()): DropReason | null {
  const { stage, stuckReason } = resultStage(row, now);
  return dropReason({ ...row, stage, stuckReason });
}
