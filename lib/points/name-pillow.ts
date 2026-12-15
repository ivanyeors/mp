import type { SupabaseClient } from "@supabase/supabase-js";
import { isPartnerCustomer, readPointsSettings } from "./server";
import type { PointsSettings } from "./settings";

export function namePillowEarn(
  s: Pick<PointsSettings, "enabled" | "namePillow">,
  who: { partner: boolean; selfPurchase: boolean },
): number | null {
  if (!s.enabled || s.namePillow <= 0 || who.partner || who.selfPurchase) return null;
  return s.namePillow;
}

export async function readNamePillowEarn(admin: SupabaseClient, customerId: string, orderId: string): Promise<number | null> {
  const settings = await readPointsSettings(admin);
  if (namePillowEarn(settings, { partner: false, selfPurchase: false }) === null) return null;
  const [partner, order] = await Promise.all([
    isPartnerCustomer(admin, customerId),
    admin.from("orders").select("self_purchase_partner_id").eq("id", orderId).maybeSingle(),
  ]);
  if (order.error) throw new Error(`Could not read the order: ${order.error.message}`);
  const selfPurchase = Boolean((order.data as { self_purchase_partner_id: string | null } | null)?.self_purchase_partner_id);
  return namePillowEarn(settings, { partner, selfPurchase });
}
