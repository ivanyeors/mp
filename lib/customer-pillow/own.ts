import type { SupabaseClient } from "@supabase/supabase-js";

import { linkCustomerToAuthUser } from "@/lib/auth/customer-identity";
import { getAuthUser } from "@/lib/auth/user";
import type { Customer } from "@/lib/types/ecommerce";

import { loadCustomerPillow, type PillowFittingAnswers } from "./load";
import type { Sleeper } from "./people";
import { ownPillowView, type OwnPillowView } from "./view";

export async function loadOwnPillow(
  admin: SupabaseClient,
  customerId: string,
  fittings: readonly PillowFittingAnswers[],
): Promise<OwnPillowView | null> {
  const read = await loadCustomerPillow(admin, customerId, fittings, "customer");
  if (!read.ok) throw new Error(read.error);
  return ownPillowView(read.pillows[0]);
}

export async function loadSignedInCustomer(): Promise<Customer | null> {
  try {
    const user = await getAuthUser();
    return user?.email ? await linkCustomerToAuthUser(user) : null;
  } catch {
    return null;
  }
}

export async function loadOwnPillows(
  admin: SupabaseClient,
  customerId: string,
  fittings: readonly PillowFittingAnswers[],
): Promise<{ sleeper: Sleeper | null; pillow: OwnPillowView | null }[]> {
  const read = await loadCustomerPillow(admin, customerId, fittings, "customer");
  if (!read.ok) throw new Error(read.error);
  return read.pillows.map((p) => ({ sleeper: p.sleeper, pillow: ownPillowView(p) }));
}
