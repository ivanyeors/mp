import { customerFilterParams, type DroppedReasonFilter } from "@/lib/crm/customer-filters";
import { DRAFT_REMINDERS } from "@/lib/draft-reminders";
import type { MarketingEmailState } from "@/lib/marketing-consent/state";

export type DroppedMarketing =
  | { state: "reminders_sent"; sent: number; of: number }
  | { state: "no_consent" }
  | { state: "no_email" };

export interface DroppedMarketingFacts {
  email: string | null;
  customerId: string | null;
  consent: MarketingEmailState | null;
  remindersSent: number;
}

export function droppedMarketing(facts: DroppedMarketingFacts): DroppedMarketing | null {
  if (!facts.email && !facts.customerId) return { state: "no_email" };
  if (facts.consent !== "subscribed") return { state: "no_consent" };
  if (facts.remindersSent > 0) {
    return { state: "reminders_sent", sent: Math.min(facts.remindersSent, DRAFT_REMINDERS.length), of: DRAFT_REMINDERS.length };
  }
  return null;
}

export function droppedMarketingLabel(m: DroppedMarketing): string {
  switch (m.state) {
    case "reminders_sent":
      return `Reminder ${m.sent} of ${m.of} sent`;
    case "no_consent":
      return "No consent";
    case "no_email":
      return "No email";
  }
}

export function droppedCustomersHref(reason: DroppedReasonFilter = "any"): string {
  return `/settings/customers?${customerFilterParams({ dropped: { reason, age: null } })}`;
}
