/**
 * Links each Dropped Result that has an email and no Customer to the Customer
 * whose email it is, or a new one, as a customisation's email does since ADR
 * 0051 (PRD results-vs-orders, slice 06). It sets `customer_id` on the Result
 * and nothing else: no Marketing consent, no email, no name or mobile on a
 * Customer who already exists.
 *
 *   npx tsx --env-file=.env.local scripts/link-dropped-results.ts             # dry run: counts, changes nothing
 *   npx tsx --env-file=.env.local scripts/link-dropped-results.ts --apply     # link them
 *
 * Run by the owner. Run the dry run first and read its count.
 */
import { linkDroppedResults } from "../lib/crm/link-dropped-results";
import { supabaseAdmin } from "../lib/supabase/server";

async function main() {
  const apply = process.argv.includes("--apply");
  const report = await linkDroppedResults(supabaseAdmin(), { apply });
  console.log(`${report.found} Dropped Results have an email and no Customer.`);
  for (const [reason, n] of Object.entries(report.byReason)) console.log(`  ${reason}: ${n}`);
  if (!apply) {
    console.log("Dry run: nothing changed. Run again with --apply to link them.");
    return;
  }
  console.log(`Linked ${report.linked}; ${report.linkedSince} were linked by someone else meanwhile.`);
  for (const f of report.failed) console.log(`  not linked ${f.id}: ${f.error}`);
  if (report.failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
