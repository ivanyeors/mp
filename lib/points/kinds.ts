export const POINTS_LEDGER_KINDS = [
  "earn",
  "claim_bonus",
  "milestone_bonus",
  "past_purchases",
  "welcome_bonus",
  "explore_flower",
  "pillow_named",
  "care_done",
  "care_month",
  "sleep_logged",
  "visit_attended",
  "review_checked",
  "google_review_linked",
  "spend",
  "spend_release",
  "clawback",
  "adjust",
] as const;
export type PointsLedgerKind = (typeof POINTS_LEDGER_KINDS)[number];

export const ACTIVITY_KINDS = [
  "care_done",
  "care_month",
  "sleep_logged",
  "visit_attended",
  "review_checked",
  "google_review_linked",
] as const satisfies readonly PointsLedgerKind[];
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const POINTS_KIND_LABEL: Record<PointsLedgerKind, string> = {
  earn: "Earned on an order",
  claim_bonus: "Claim bonus",
  milestone_bonus: "Milestone bonus",
  past_purchases: "Points for past purchases",
  welcome_bonus: "Welcome bonus",
  explore_flower: "Picked a flower on Explore",
  pillow_named: "Named a pillow or bolster",
  care_done: "Ticked a pillow wash",
  care_month: "Every wash of a month ticked",
  sleep_logged: "Logged a night's sleep",
  visit_attended: "Came to a re-adjustment visit",
  review_checked: "Shop review approved",
  google_review_linked: "Google review linked",
  spend: "Used at checkout",
  spend_release: "Returned: checkout not completed",
  clawback: "Taken back: refund",
  adjust: "Adjusted by Mpillow",
};
