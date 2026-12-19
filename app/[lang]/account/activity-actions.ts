"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { sgDate } from "@/lib/analytics/sg-calendar";
import {
  NO_CARE_POINTS,
  WASH_TASKS,
  findWash,
  isWashDay,
  monthComplete,
  monthOf,
  washKey,
  washesClosedBy,
  type CareInput,
  type SgDay,
  type SgMonth,
} from "@/lib/care/schedule";
import { grantCareMonth, loadCareState, loadCareTicks, recordCareTick, saveWashDay } from "@/lib/care/server";
import { googleStepReview, loadAccountReviews, saveGoogleReviewClaim } from "@/lib/reviews/account-reviews";
import { getCurrentCustomerId } from "@/lib/shop/customer-addresses";
import { NOT_LOGGABLE_NIGHT, SleepLogSchema, isLoggableNight } from "@/lib/sleep/nights";
import { deleteSleepNights, logSleepNight } from "@/lib/sleep/server";
import { supabaseAdmin } from "@/lib/supabase/server";

export type ActivityResult = { ok: true } | { ok: false; error: string };
export type PointsResult = { ok: true; points: number } | { ok: false; error: string };
export type WashDoneResult = { ok: true; points: number; monthPoints: number } | { ok: false; error: string };

const SIGNED_OUT = { ok: false, error: "Please sign in again." } as const;
const TRY_AGAIN = { ok: false, error: "Something went wrong. Please try again." } as const;

const WashRef = z.object({
  task: z.enum(WASH_TASKS),
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const ShownClosing = z.array(z.string().regex(/^(?:sheets|case|whole):\d{4}-\d{2}-\d{2}$/)).max(20);

const WASHES_CHANGED = "Your washes changed since this page loaded. Please choose again.";

const today = () => sgDate(new Date());

const refresh = () => revalidatePath("/[lang]/account", "layout");

function done<T extends object>(result: T): { ok: true } & T {
  refresh();
  return { ok: true, ...result };
}

async function payMonthIfComplete(admin: SupabaseClient, customerId: string, input: CareInput, day: SgDay, month: SgMonth): Promise<number> {
  const ticked = { ...input, ticks: await loadCareTicks(admin, customerId) };
  return monthComplete(ticked, day, month) ? grantCareMonth(admin, customerId, month) : 0;
}

export async function markWashDone(task: unknown, dueOn: unknown): Promise<WashDoneResult> {
  const parsed = WashRef.safeParse({ task, dueOn });
  if (!parsed.success) return { ok: false, error: "Choose a wash to tick." };
  const customerId = await getCurrentCustomerId();
  if (!customerId) return SIGNED_OUT;
  const admin = supabaseAdmin();
  const day = today();
  try {
    const state = await loadCareState(admin, customerId, day);
    const input = { ...state, amounts: NO_CARE_POINTS };
    const wash = findWash(input, day, parsed.data.task, parsed.data.dueOn);
    if (wash?.state === "done") return { ok: false, error: "This wash is already ticked." };
    if (wash?.state !== "open") return { ok: false, error: "This wash can't be ticked today." };

    const points = await recordCareTick(admin, customerId, wash);
    const monthPoints = await payMonthIfComplete(admin, customerId, input, day, monthOf(wash.dueOn)).catch((e: unknown) => {
      console.error("[care] month points failed", e instanceof Error ? e.message : e);
      return 0;
    });
    return done({ points, monthPoints });
  } catch (e) {
    console.error("[care] tick failed", e instanceof Error ? e.message : e);
    return TRY_AGAIN;
  }
}

export async function setWashDay(day: unknown, shownClosing: unknown): Promise<ActivityResult> {
  if (!isWashDay(day)) return { ok: false, error: "Choose a day of the week." };
  const shown = ShownClosing.safeParse(shownClosing);
  if (!shown.success) return { ok: false, error: WASHES_CHANGED };
  const customerId = await getCurrentCustomerId();
  if (!customerId) return SIGNED_OUT;
  const admin = supabaseAdmin();
  const on = today();
  try {
    const state = await loadCareState(admin, customerId, on);
    const closing = washesClosedBy({ ...state, amounts: NO_CARE_POINTS }, on, day).map(washKey);
    if (closing.some((k) => !shown.data.includes(k))) {
      refresh();
      return { ok: false, error: WASHES_CHANGED };
    }
    await saveWashDay(admin, customerId, day, on);
    return done({});
  } catch (e) {
    console.error("[care] wash day failed", e instanceof Error ? e.message : e);
    return TRY_AGAIN;
  }
}

export async function logSleep(night: unknown, bedtime: unknown, wokeAt: unknown, feel: unknown): Promise<PointsResult> {
  const parsed = SleepLogSchema.safeParse({ night, bedtime, wokeAt, feel: feel ?? null });
  if (!parsed.success) {
    const times = parsed.error.issues.find((issue) => issue.code === "custom");
    return { ok: false, error: times?.message ?? "Add when you went to bed and woke up." };
  }
  if (!isLoggableNight(parsed.data.night, today())) return { ok: false, error: NOT_LOGGABLE_NIGHT };
  const customerId = await getCurrentCustomerId();
  if (!customerId) return SIGNED_OUT;
  try {
    return done({ points: await logSleepNight(supabaseAdmin(), customerId, parsed.data) });
  } catch (e) {
    console.error("[sleep] log failed", e instanceof Error ? e.message : e);
    return TRY_AGAIN;
  }
}

export async function deleteSleepLog(): Promise<ActivityResult> {
  const customerId = await getCurrentCustomerId();
  if (!customerId) return SIGNED_OUT;
  try {
    await deleteSleepNights(supabaseAdmin(), customerId);
    return done({});
  } catch (e) {
    console.error("[sleep] delete failed", e instanceof Error ? e.message : e);
    return TRY_AGAIN;
  }
}

export async function claimGoogleReview(): Promise<ActivityResult> {
  const customerId = await getCurrentCustomerId();
  if (!customerId) return SIGNED_OUT;
  const admin = supabaseAdmin();
  try {
    const { products } = await loadAccountReviews(admin, customerId);
    if (!googleStepReview(products)) return { ok: false, error: "Write a review on mpillow.com first." };
    await saveGoogleReviewClaim(admin, customerId);
    return done({});
  } catch (e) {
    console.error("[reviews] Google claim failed", e instanceof Error ? e.message : e);
    return TRY_AGAIN;
  }
}
