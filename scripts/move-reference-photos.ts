/**
 * Moves the Reference photos uploaded before 2026-12-16 out of the public
 * `media` bucket into the private `config-private` bucket, and clears the
 * permanent public link each row kept. New uploads already go to the private
 * bucket; this is for the rows that still have a `hosted_url`. Each file is
 * copied, the copy's size compared with the original, and only then is the
 * public file deleted. Safe to stop and run again.
 *
 *   npx tsx --env-file=.env.local scripts/move-reference-photos.ts --dry-run   # count what would move, change nothing
 *   npx tsx --env-file=.env.local scripts/move-reference-photos.ts             # move them
 *
 * Needs Supabase (the service role). Run it right after the build that reads
 * signed links is promoted: the build before it shows the public link, which
 * stops working once the file moves.
 */
import { supabaseAdmin } from "../lib/supabase/server";

const PUBLIC_BUCKET = "media";
const PRIVATE_BUCKET = "config-private";
const dryRun = process.argv.includes("--dry-run");

async function main() {
  const admin = supabaseAdmin();
  const { data: rows, error } = await admin
    .from("config_upload")
    .select("id, storage_path")
    .not("hosted_url", "is", null);
  if (error) throw new Error(error.message);
  console.log(`${rows?.length ?? 0} Reference photo(s) still carry a public link.`);
  if (dryRun || !rows?.length) return;

  let failed = 0;
  for (const row of rows) {
    const path = row.storage_path as string;
    const fail = (why: string) => {
      failed += 1;
      console.error(`FAILED ${row.id}: ${why}`);
    };

    const { data: original } = await admin.storage.from(PUBLIC_BUCKET).download(path);
    const publicSize = original ? original.size : null;
    if (original) {
      const { error: copyError } = await admin.storage
        .from(PRIVATE_BUCKET)
        .upload(path, original, { contentType: original.type, upsert: true });
      if (copyError) {
        fail(`copy: ${copyError.message}`);
        continue;
      }
    }

    const { data: copy } = await admin.storage.from(PRIVATE_BUCKET).download(path);
    const privateSize = copy ? copy.size : null;
    if (privateSize === null || (publicSize !== null && privateSize !== publicSize)) {
      fail(`the private copy is ${privateSize ?? "missing"} bytes, the public file ${publicSize ?? "missing"}`);
      continue;
    }

    if (publicSize !== null) {
      const { error: removeError } = await admin.storage.from(PUBLIC_BUCKET).remove([path]);
      if (removeError) {
        fail(`delete public file: ${removeError.message}`);
        continue;
      }
    }

    const { error: clearError } = await admin.from("config_upload").update({ hosted_url: null }).eq("id", row.id);
    if (clearError) {
      fail(`clear link: ${clearError.message}`);
      continue;
    }
    console.log(`moved ${row.id}`);
  }

  if (failed) {
    console.error(`${failed} photo(s) did not move. Run again.`);
    process.exit(1);
  }
  console.log("Done. The old public links can stay cached by the CDN for a while; open one again in an hour.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
