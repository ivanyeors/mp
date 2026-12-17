import assert from "node:assert/strict";
import { supabaseAdmin } from "@/lib/supabase/server";

const MIGRATION = "supabase/migrations/20261217140000_customisation_dropped_filter.sql";

const COLUMNS = [
  "last_dropped_at",
  "dropped_stopped_at",
  "dropped_card_step_at",
  "dropped_saved_not_bought_at",
  "dropped_declined_at",
  "dropped_hold_expired_at",
  "dropped_cancelled_at",
  "dropped_did_not_pay_at",
];

async function main() {
  const { error } = await supabaseAdmin().from("admin_customer_overview").select(COLUMNS.join(", ")).limit(0);
  assert.equal(
    error?.message ?? null,
    null,
    `This database lacks the Customisation: Dropped columns. Apply ${MIGRATION} before deploying the code that reads them (the Customers list, its filter and Segments).`,
  );
  console.log("dropped columns present");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
