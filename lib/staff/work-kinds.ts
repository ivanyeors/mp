import { KINDS_OF_WORK, RESULT_WORK, type KindOfWork, type ResultWorkAction } from "@/lib/results/staff-work-vocabulary";

export type StaffWorkKind = KindOfWork;

export const STAFF_WORK_KINDS = KINDS_OF_WORK;

export const KIND_LABELS: Record<StaffWorkKind, string> = {
  measured: "Measured",
  built: "Built",
  payment: "Payment",
  other: "Other",
};

export const MEASURED_BY_ROWS = ["result.measured_by_set", "result.measured_by_change"] as const satisfies readonly ResultWorkAction[];

export type CountedWorkAction = Exclude<ResultWorkAction, (typeof MEASURED_BY_ROWS)[number]>;

const LABELS = {
  "result.send_to_build_team": "Sent to the build team",
  "result.measurements_edit": "Edited the measurements",
  "result.location_change": "Changed the location",
  "result.assign": "Saved the build",
  "result.filling_mix.save": "Saved the fillings",
  "result.reconfigure": "Reconfigured",
  "result.finish_for_customer": "Finished for the customer",
  "result.request_payment": "Requested payment",
  "result.card_request": "Sent a card request",
  "result.pay_link_made": "Pay: sent the payment link",
  "result.pay_in_store_made": "Pay in-store: made the Order",
  "result.paid_in_store": "Recorded paid in-store",
  "result.marked_paid": "Marked paid",
  "result.cancel": "Cancelled",
  "result.archive": "Archived",
  "result.unarchive": "Unarchived",
  "result.delete": "Deleted",
  "result.finish_order": "Finished its Order",
  "result.customer_link": "Linked a customer",
  "result.customer_unlink": "Unlinked the customer",
  "result.order_link": "Linked an Order",
  "result.order_unlink": "Unlinked the Order",
  "result.created_for_order": "Made it for an Order",
  "result.dropped_by_order_cancel": "Cancelled the unpaid Order",
} as const satisfies Record<CountedWorkAction, string>;

export type WorkKindLabel = { kind: StaffWorkKind; label: string };

export const WORK_ACTIONS = Object.fromEntries(
  (Object.keys(LABELS) as CountedWorkAction[]).map((action) => [action, { kind: RESULT_WORK[action], label: LABELS[action] }]),
) as Record<CountedWorkAction, WorkKindLabel>;

export const MEASURED_BY_WORK: WorkKindLabel = { kind: "measured", label: "Measured" };

export const ASSIST_LINK_WORK: WorkKindLabel = { kind: "other", label: "Sent the Assist link" };
