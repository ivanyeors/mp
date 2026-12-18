import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sleeper } from "@/lib/customer-pillow/people";
import { trustsPillowFor } from "@/lib/customer-pillow/pillow-for";
import { resultSleeperAnswer, sleeperNameKey } from "@/lib/customer-pillow/result-sleepers";
import { SIZING_PHOTO_VIEWS, type SizingPhotoSlot } from "@/lib/results/admin/sizing-photos";
import { statusTitle } from "@/lib/results/customer-status";
import { loadSleepers } from "@/lib/sleepers/load";

const RESULT_COLUMNS =
  "id, status, product_type, suggested_size, suggested_tier, suggested_length, assigned_size, assigned_tier, assigned_length, source, data, created_at";
const RESULTS_PER_MATCH = 50;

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

export type AccountPerson = { name: string | null; results: AccountResult[] };

export function groupByPerson<R extends { source: string | null; data: unknown }>(
  rows: readonly R[],
  sleepers: readonly Sleeper[],
): { name: string | null; rows: R[] }[] {
  const holder: R[] = [];
  const named = new Map<string, { name: string; rows: R[] }>();
  for (const row of rows) {
    const answer = trustsPillowFor(row) ? resultSleeperAnswer(row.data, sleepers) : null;
    const name =
      answer === null
        ? null
        : "newName" in answer
          ? answer.newName
          : (sleepers.find((s) => s.id === answer.sleeperId)?.name ?? null);
    if (name === null) {
      holder.push(row);
      continue;
    }
    const person = named.get(sleeperNameKey(name)) ?? { name, rows: [] };
    person.rows.push(row);
    named.set(sleeperNameKey(name), person);
  }
  const others = [...named.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  return [{ name: null, rows: holder }, ...others].filter((p) => p.rows.length > 0);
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

export async function loadAccountResults(
  admin: SupabaseClient,
  customer: { id: string; email: string | null },
): Promise<AccountPerson[]> {
  const newestFirst = { ascending: false } as const;
  const [byAccount, byEmail, sleepers] = await Promise.all([
    admin
      .from("mp_config_responses")
      .select(RESULT_COLUMNS)
      .eq("customer_id", customer.id)
      .order("created_at", newestFirst)
      .limit(RESULTS_PER_MATCH),
    customer.email
      ? admin
          .from("mp_config_responses")
          .select(RESULT_COLUMNS)
          .eq("customer_email", customer.email)
          .order("created_at", newestFirst)
          .limit(RESULTS_PER_MATCH)
      : Promise.resolve({ data: [], error: null }),
    loadSleepers(admin, customer.id),
  ]);
  if (byAccount.error) throw new Error(byAccount.error.message);
  if (byEmail.error) throw new Error(byEmail.error.message);

  const seen = new Set<string>();
  const rows = [...((byAccount.data ?? []) as ResultRow[]), ...((byEmail.data ?? []) as ResultRow[])]
    .filter((row) => !seen.has(row.id) && Boolean(seen.add(row.id)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const photos = await checkedPhotos(admin, rows.map((r) => r.id));

  return groupByPerson(rows, sleepers).map((person) => ({
    name: person.name,
    results: person.rows.map((row) => ({
      id: row.id,
      ...productOf(row),
      status: statusTitle(row.status),
      createdAt: row.created_at,
      hasStatusPage: row.status !== null,
      photos: photos.get(row.id) ?? [],
    })),
  }));
}
