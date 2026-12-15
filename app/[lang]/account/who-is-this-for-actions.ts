"use server";

import { revalidatePath } from "next/cache";

import { getCurrentCustomerId } from "@/lib/shop/customer-addresses";
import {
  removeCustomerAnswer,
  saveCustomerAnswer,
  SaveInput,
  UnitRef,
  type AnswerResult,
} from "@/lib/sleepers/customer-answer";
import { supabaseAdmin } from "@/lib/supabase/server";

export type WhoIsThisForResult = { ok: true; points?: number } | { ok: false; error: string };

const SIGNED_OUT = { ok: false, error: "Please sign in again." } as const;

function answer(result: AnswerResult | Awaited<ReturnType<typeof removeCustomerAnswer>>): WhoIsThisForResult {
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/[lang]/account", "layout");
  return "points" in result && result.points > 0 ? { ok: true, points: result.points } : { ok: true };
}

export async function saveWhoIsThisFor(input: unknown): Promise<WhoIsThisForResult> {
  const parsed = SaveInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose who this is for." };
  const customerId = await getCurrentCustomerId();
  if (!customerId) return SIGNED_OUT;
  return answer(await saveCustomerAnswer(supabaseAdmin(), customerId, parsed.data));
}

export async function removeWhoIsThisFor(input: unknown): Promise<WhoIsThisForResult> {
  const parsed = UnitRef.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Something went wrong. Please try again." };
  const customerId = await getCurrentCustomerId();
  if (!customerId) return SIGNED_OUT;
  return answer(await removeCustomerAnswer(supabaseAdmin(), customerId, parsed.data));
}
