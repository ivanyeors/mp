import type { SupabaseClient } from "@supabase/supabase-js";
import { isPartnerCustomer, readPointsSettings } from "./server";
import type { PointsSettings } from "./settings";

export const NAME_PILLOW_REFUSED_STATUSES = ["pending", "cancelled", "refunded", "payment_failed", "disputed"] as const;

export function namePillowEarn(
  s: Pick<PointsSettings, "enabled" | "namePillow">,
  who: { partner: boolean; selfPurchase: boolean; orderStatus: string | null },
): number | null {
  if (!s.enabled || s.namePillow <= 0 || who.partner || who.selfPurchase) return null;
  if (who.orderStatus === null || (NAME_PILLOW_REFUSED_STATUSES as readonly string[]).includes(who.orderStatus)) return null;
  return s.namePillow;
}

export async function readNamePillowEarn(admin: SupabaseClient, customerId: string, orderId: string): Promise<number | null> {
  const settings = await readPointsSettings(admin);
  if (!settings.enabled || settings.namePillow <= 0) return null;
  const [partner, order] = await Promise.all([
    isPartnerCustomer(admin, customerId),
    admin.from("orders").select("status, self_purchase_partner_id").eq("id", orderId).maybeSingle(),
  ]);
  if (order.error) throw new Error(`Could not read the order: ${order.error.message}`);
  const row = order.data as { status: string | null; self_purchase_partner_id: string | null } | null;
  return namePillowEarn(settings, {
    partner,
    selfPurchase: Boolean(row?.self_purchase_partner_id),
    orderStatus: row?.status ?? null,
  });
}
