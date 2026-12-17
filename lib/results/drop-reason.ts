import { draftProgress } from "./draft-progress";
import { bucketFor, inPersonPayment, type BucketInput } from "./result-stage";

export type DropReasonKind =
  | "stopped"
  | "card_step"
  | "saved_not_bought"
  | "declined"
  | "hold_expired"
  | "cancelled"
  | "did_not_pay";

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
  if (input.stuckReason === "abandoned_checkout") return { kind: "card_step", label: "Left at the card step" };
  if (input.stuckReason === "measurement_residue") return { kind: "saved_not_bought", label: "Saved, not bought" };
  if (input.stage === "awaiting_payment" && inPersonPayment(input.order) === "did_not_pay") {
    return { kind: "did_not_pay", label: "Did not pay" };
  }
  const ended = ENDED_REASON[input.status ?? ""];
  if (ended) return ended;
  return { kind: "stopped", label: draftProgress(input.data).label };
}
