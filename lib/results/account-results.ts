import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sleeper } from "@/lib/customer-pillow/people";
import { resultPerson, sleeperNameKey } from "@/lib/customer-pillow/result-sleepers";
import { SIZING_PHOTO_VIEWS, type SizingPhotoSlot } from "@/lib/results/admin/sizing-photos";
import { statusTitle } from "@/lib/results/customer-status";
import { asTheCustomerSees } from "@/lib/results/dropped-assignment";
import { isCustomersResult, resultEmailPattern } from "@/lib/results/owner";
import { loadSleepers } from "@/lib/sleepers/load";

const RESULT_COLUMNS =
  "id, status, product_type, suggested_size, suggested_tier, suggested_length, assigned_size, assigned_tier, assigned_length, customer_id, customer_email, source, data, created_at";
// ponytail: the account page shows the latest 50 Results and says so; page older ones with a created_at cursor when an account outgrows it.
export const RESULTS_SHOWN = 50;

type ResultRow = {
  id: string;
  status: string | null;
  product_type: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  customer_id: string | null;
  customer_email: string | null;
  source: string | null;
  data: unknown;
  created_at: string;
};

export type AccountResultPhoto = { view: SizingPhotoSlot; src: string };

export type AccountResult = {
  id: string;
  product: string;
  fit: string | null;
  status: string;
  createdAt: string;
  hasStatusPage: boolean;
  photos: AccountResultPhoto[];
};

export type AccountPerson = { key: string; heading: string; results: AccountResult[] };

export type AccountResults = { people: AccountPerson[]; olderNotShown: boolean };

export function accountOwnsResult(
  customer: { id: string; email: string | null },
  result: { customer_id: string | null; customer_email: string | null },
): boolean {
  if (result.customer_id !== null) return result.customer_id === customer.id;
  return isCustomersResult(customer, result);
}

export function groupByPerson<R extends { source: string | null; data: unknown }>(
  rows: readonly R[],
  sleepers: readonly Sleeper[],
): { key: string; heading: string; rows: R[] }[] {
  const holder: R[] = [];
  const someoneElse: R[] = [];
  const named = new Map<string, { name: string; rows: R[] }>();
  for (const row of rows) {
    const person = resultPerson(row, sleepers);
    const name =
      "someoneElse" in person
        ? null
        : "newName" in person
          ? person.newName
          : (sleepers.find((s) => s.id === person.sleeperId)?.name ?? null);
    if (name === null) {
      ("someoneElse" in person ? someoneElse : holder).push(row);
      continue;
    }
    const entry = named.get(sleeperNameKey(name)) ?? { name, rows: [] };
    entry.rows.push(row);
    named.set(sleeperNameKey(name), entry);
  }
  const others = [...named.entries()]
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
    .map(([key, p]) => ({ key: `name:${key}`, heading: `For ${p.name}`, rows: p.rows }));
  return [
    { key: "holder", heading: "For you", rows: holder },
    ...others,
    { key: "someone-else", heading: "For someone else", rows: someoneElse },
  ].filter((p) => p.rows.length > 0);
}

function productOf(row: ResultRow): { product: string; fit: string | null } {
  if (row.product_type === "bolster") {
    const length = row.assigned_length ?? row.suggested_length;
    return { product: "Mbolster", fit: length ? `Length: ${length}` : null };
  }
  const tier = row.assigned_tier ?? row.suggested_tier;
  const size = row.assigned_size ?? row.suggested_size;
  const product = tier === "basic" ? "Mpillow Basic" : tier === "premium" ? "Mpillow Premium" : "Mpillow";
  return { product, fit: size ? `Size ${size}` : null };
}

export function accountPhotoSrc(resultId: string, view: SizingPhotoSlot, version: string): string {
  return `/api/account/results/${encodeURIComponent(resultId)}/sizing-photos/${view}?v=${encodeURIComponent(version)}`;
}

async function checkedPhotos(admin: SupabaseClient, resultIds: string[]): Promise<Map<string, AccountResultPhoto[]>> {
  const byResult = new Map<string, AccountResultPhoto[]>();
  if (resultIds.length === 0) return byResult;
  const { data, error } = await admin
    .from("mp_config_response_photos")
    .select("response_id, view, updated_at")
    .in("response_id", resultIds)
    .eq("screening_status", "passed");
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as { response_id: string; view: string; updated_at: string }[]) {
    const view = SIZING_PHOTO_VIEWS.find((v) => v === row.view);
    if (!view) continue;
    const photos = byResult.get(row.response_id) ?? [];
    photos.push({ view, src: accountPhotoSrc(row.response_id, view, row.updated_at) });
    byResult.set(row.response_id, photos);
  }
  for (const photos of byResult.values()) {
    photos.sort((a, b) => SIZING_PHOTO_VIEWS.indexOf(a.view) - SIZING_PHOTO_VIEWS.indexOf(b.view));
  }
  return byResult;
}

export async function readAccountResultRows<R extends { id: string; customer_id: string | null; customer_email: string | null; created_at: string }>(
  admin: SupabaseClient,
  customer: { id: string; email: string | null },
  columns: string,
): Promise<{ rows: R[]; olderNotShown: boolean }> {
  const newest = () =>
    admin.from("mp_config_responses").select(columns).order("created_at", { ascending: false }).limit(RESULTS_SHOWN + 1);
  const emailPattern = customer.email ? resultEmailPattern(customer.email) : null;
  const [byAccount, byEmail] = await Promise.all([
    newest().eq("customer_id", customer.id),
    emailPattern
      ? newest().is("customer_id", null).filter("customer_email", "imatch", emailPattern)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (byAccount.error) throw new Error(byAccount.error.message);
  if (byEmail.error) throw new Error(byEmail.error.message);

  const seen = new Set<string>();
  const newestFirst = [...((byAccount.data ?? []) as unknown as R[]), ...((byEmail.data ?? []) as unknown as R[])]
    .filter((row) => accountOwnsResult(customer, row) && !seen.has(row.id) && Boolean(seen.add(row.id)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { rows: newestFirst.slice(0, RESULTS_SHOWN), olderNotShown: newestFirst.length > RESULTS_SHOWN };
}

export async function loadAccountResults(
  admin: SupabaseClient,
  customer: { id: string; email: string | null },
): Promise<AccountResults> {
  const [{ rows, olderNotShown }, sleepers] = await Promise.all([
    readAccountResultRows<ResultRow>(admin, customer, RESULT_COLUMNS),
    loadSleepers(admin, customer.id),
  ]);
  const photos = await checkedPhotos(admin, rows.map((r) => r.id));

  const people = groupByPerson(rows, sleepers).map((person) => ({
    key: person.key,
    heading: person.heading,
    results: person.rows.map((row) => ({
      id: row.id,
      ...productOf(asTheCustomerSees(row)),
      status: statusTitle(row.status),
      createdAt: row.created_at,
      hasStatusPage: row.status !== null,
      photos: photos.get(row.id) ?? [],
    })),
  }));
  return { people, olderNotShown };
}
