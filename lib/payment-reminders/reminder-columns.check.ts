import assert from "node:assert/strict";
import { supabaseAdmin } from "@/lib/supabase/server";

const MIGRATION = "supabase/migrations/20261217120000_reminders_while_waiting.sql";

const NEEDED: Record<string, string[]> = {
  mp_config_responses: ["last_day_reminder_at"],
  order_payment_links: ["payment_reminder_count", "payment_reminder_last_at", "last_day_reminder_at"],
};

async function main() {
  const admin = supabaseAdmin();
  const missing: string[] = [];
  for (const [table, columns] of Object.entries(NEEDED)) {
    const { error } = await admin.from(table).select(columns.join(", ")).limit(0);
    if (error) missing.push(`${table}: ${error.message}`);
  }
  assert.deepEqual(
    missing,
    [],
    `This database lacks the reminder columns. Apply ${MIGRATION} before deploying the code that reads them (the Results list, the daily results-sla job and Payment link resend).`,
  );
  console.log("reminder columns present");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
