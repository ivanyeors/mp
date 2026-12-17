export type DropReasonKind =
  | "stopped"
  | "card_step"
  | "saved_not_bought"
  | "declined"
  | "hold_expired"
  | "cancelled"
  | "did_not_pay";

export const DROP_REASON_KINDS = [
  "stopped",
  "card_step",
  "saved_not_bought",
  "declined",
  "hold_expired",
  "cancelled",
  "did_not_pay",
] as const satisfies readonly DropReasonKind[];

export const DROP_REASON_KIND_LABEL: Record<DropReasonKind, string> = {
  stopped: "Stopped before the card step",
  card_step: "Left at the card step",
  saved_not_bought: "Saved, not bought",
  declined: "Declined",
  hold_expired: "Hold expired",
  cancelled: "Cancelled",
  did_not_pay: "Did not pay",
};
