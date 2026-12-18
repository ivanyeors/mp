import type { SupabaseClient } from "@supabase/supabase-js";
import { PAYMENT_REMINDER_SETTING_KEYS, parsePaymentReminderSettings } from "@/lib/payment-reminders";
import { getSiteSettings } from "@/lib/site-settings";
import type { AccountQueue, AccountQueueRow } from "@/lib/results/account-queue";
import { readAccountResultRows } from "@/lib/results/account-results";
import { productLabel } from "@/lib/results/queue-pairs";
import { QUEUE_COLUMNS, withQueueFacts, type QueueSourceRow } from "./responses-list";
import { loadSizingPhotosOf } from "./sizing-photos";

type AccountSourceRow = QueueSourceRow & { customer_email: string | null };

export async function loadAccountQueue(admin: SupabaseClient, customer: { id: string; email: string | null }): Promise<AccountQueue> {
  const [{ rows, olderNotShown }, settings] = await Promise.all([
    readAccountResultRows<AccountSourceRow>(admin, customer, QUEUE_COLUMNS),
    getSiteSettings([...PAYMENT_REMINDER_SETTING_KEYS]),
  ]);
  const queued = await withQueueFacts(admin, rows, parsePaymentReminderSettings(settings));
  if (!queued.ok) throw new Error(queued.error);
  const queue = queued.rows as unknown as AccountQueueRow[];
  const pillows = queue.filter((r) => productLabel(r) === "Mpillow").map((r) => r.id);
  const photos = await loadSizingPhotosOf(admin, pillows).catch((e: unknown) => {
    console.error(`[sizing-photo] ${customer.id} photos not listed on the Customer page:`, e instanceof Error ? e.message : e);
    return null;
  });
  return {
    rows: queue.map((r) => ({
      ...r,
      photos: productLabel(r) === "Mbolster" ? undefined : photos === null ? null : (photos.get(r.id) ?? []),
    })),
    olderNotShown,
  };
}
