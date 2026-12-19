import type { SupabaseClient } from "@supabase/supabase-js";

import type { CareAmounts } from "@/lib/care/schedule";

import { ACTIVITY_KINDS, type ActivityKind } from "./kinds";
import { isPartnerCustomer, readPointsSettings } from "./server";
import { ACTIVITY_AMOUNT_FIELDS, type ActivityAmountField, type PointsSettings } from "./settings";

export type ActivityEntry = {
  id: string;
  kind: ActivityKind;
  points: number;
  activityKey: string | null;
  note: string | null;
  createdAt: string;
};

export type ActivityAmounts = Pick<PointsSettings, ActivityAmountField>;

export const NO_ACTIVITY_POINTS: ActivityAmounts = {
  careSheets: 0,
  careCase: 0,
  careWhole: 0,
  careMonth: 0,
  sleepNight: 0,
  visit: 0,
  review: 0,
  googleReview: 0,
};

const int = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);

export function activityAmounts(s: PointsSettings, who: { partner: boolean }): ActivityAmounts {
  if (!s.enabled || who.partner) return NO_ACTIVITY_POINTS;
  return Object.fromEntries(ACTIVITY_AMOUNT_FIELDS.map((f) => [f, Math.max(0, s[f])])) as ActivityAmounts;
}

export async function readActivityAmounts(admin: SupabaseClient, customerId: string): Promise<ActivityAmounts> {
  const settings = await readPointsSettings(admin);
  if (!settings.enabled) return NO_ACTIVITY_POINTS;
  return activityAmounts(settings, { partner: await isPartnerCustomer(admin, customerId) });
}

export function careAmounts(a: ActivityAmounts): CareAmounts {
  return { sheets: a.careSheets, case: a.careCase, whole: a.careWhole };
}

type EntryRow = { id: string; kind: string; points: number | string; activity_key: string | null; note: string | null; created_at: string };

export async function readActivityHistory(admin: SupabaseClient, customerId: string, since: Date): Promise<ActivityEntry[]> {
  const { data, error } = await admin
    .from("points_ledger")
    .select("id, kind, points, activity_key, note, created_at")
    .eq("customer_id", customerId)
    .in("kind", [...ACTIVITY_KINDS])
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not read the points from activities: ${error.message}`);
  return ((data ?? []) as EntryRow[]).flatMap((r) =>
    (ACTIVITY_KINDS as readonly string[]).includes(r.kind)
      ? [
          {
            id: String(r.id),
            kind: r.kind as ActivityKind,
            points: int(r.points),
            activityKey: r.activity_key,
            note: r.kind === "sleep_logged" ? null : r.note,
            createdAt: r.created_at,
          },
        ]
      : [],
  );
}

async function grant(admin: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<number> {
  try {
    const { data, error } = await admin.rpc(fn, args);
    if (error) throw new Error(error.message);
    return int(data);
  } catch (e) {
    console.error(`[points] ${fn} failed`, e instanceof Error ? e.message : e);
    return 0;
  }
}

export function grantVisitAttended(admin: SupabaseClient, bookingId: string): Promise<number> {
  return grant(admin, "grant_visit_attended", { p_booking_id: bookingId });
}

export function grantReviewChecked(admin: SupabaseClient, reviewId: string): Promise<number> {
  return grant(admin, "grant_review_checked", { p_review_id: reviewId });
}
