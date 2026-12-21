import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/server";
import {
  PAYMENT_REMINDER_SETTING_KEYS,
  parsePaymentReminderSettings,
  type PaymentReminderSettings,
} from "@/lib/payment-reminders";
import { SLA_SETTING_KEYS, parseSlaSettings, type SlaSettings } from "@/lib/sla-reminders";
import { DRAFT_REMINDERS_ENABLED_KEY, parseDraftRemindersEnabled } from "@/lib/draft-reminders";

export const REVIEW_SLA_SETTING_KEYS = [
  ...SLA_SETTING_KEYS,
  ...PAYMENT_REMINDER_SETTING_KEYS,
  DRAFT_REMINDERS_ENABLED_KEY,
];

export type ReviewSlaSettings = {
  settings: SlaSettings;
  paymentReminders: PaymentReminderSettings;
  draftReminders: { enabled: boolean };
};

export function reviewSlaSettingsFrom(stored: Record<string, string>): ReviewSlaSettings {
  return {
    settings: parseSlaSettings(stored),
    paymentReminders: parsePaymentReminderSettings(stored),
    draftReminders: { enabled: parseDraftRemindersEnabled(stored[DRAFT_REMINDERS_ENABLED_KEY]) },
  };
}

const readStored = unstable_cache(
  async (): Promise<Record<string, string>> => {
    const { data, error } = await supabaseAdmin()
      .from("site_settings")
      .select("key, value")
      .in("key", REVIEW_SLA_SETTING_KEYS);
    if (error) throw new Error(error.message);

    const stored: Record<string, string> = {};
    for (const row of data ?? []) stored[row.key] = row.value;
    return stored;
  },
  ["sla-settings"],
  { tags: ["site-settings"], revalidate: 300 },
);

export async function readReviewSlaSettings(): Promise<ReviewSlaSettings> {
  return reviewSlaSettingsFrom(await readStored());
}
