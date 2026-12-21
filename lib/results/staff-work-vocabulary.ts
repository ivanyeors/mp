export const RESULT_WORK_ENTITY = "mp_config_response";

export const RESULT_WORK_ENTITY_TYPES = [RESULT_WORK_ENTITY, "result"] as const;

export const KINDS_OF_WORK = ["measured", "built", "payment", "other"] as const;

export type KindOfWork = (typeof KINDS_OF_WORK)[number];

export const RESULT_WORK = {
  "result.measured_by_set": "measured",
  "result.measured_by_change": "measured",
  "result.send_to_build_team": "other",
  "result.measurements_edit": "other",
  "result.location_change": "other",
  "result.assign": "built",
  "result.filling_mix.save": "built",
  "result.reconfigure": "built",
  "result.finish_for_customer": "built",
  "result.request_payment": "payment",
  "result.card_request": "payment",
  "result.pay_link_made": "payment",
  "result.pay_in_store_made": "payment",
  "result.paid_in_store": "payment",
  "result.marked_paid": "payment",
  "result.cancel": "other",
  "result.archive": "other",
  "result.unarchive": "other",
  "result.delete": "other",
  "result.finish_order": "other",
  "result.customer_link": "other",
  "result.customer_unlink": "other",
  "result.order_link": "other",
  "result.order_unlink": "other",
  "result.created_for_order": "other",
  "result.dropped_by_order_cancel": "other",
} as const satisfies Record<string, KindOfWork>;

export type ResultWorkAction = keyof typeof RESULT_WORK;

export const isResultWorkAction = (action: string): action is ResultWorkAction => Object.hasOwn(RESULT_WORK, action);

export const kindOfWork = (action: string): KindOfWork | null => (isResultWorkAction(action) ? RESULT_WORK[action] : null);

export function withPairedBuild(after: unknown, pairedBuildId: string | null | undefined): unknown {
  if (!pairedBuildId) return after;
  if (after == null) return { paired_build_id: pairedBuildId };
  return typeof after === "object" && !Array.isArray(after) ? { ...after, paired_build_id: pairedBuildId } : after;
}
