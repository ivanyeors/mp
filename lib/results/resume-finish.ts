import { supabaseAdmin } from "@/lib/supabase/server";
import { callerSeesResultContact, requireResultAccess } from "@/lib/results/access";
import { withoutLinkMarks } from "@/lib/results/owner";
import { secretMatches } from "@/lib/auth/secret";
import { needsCustomerFinish } from "@/lib/results/needs-customer-finish";
import type { PillowPlacementRow } from "@/lib/spatial-fillings/core";
import type { FillingItem } from "@/components/configurator/staff-assist-panel";
import { resultCouponOf, type ResultCoupon } from "@/lib/results/discount";
import type { AddonLine } from "@/lib/results/addon-discounts";
import { staffSparesKeptAtFinish, type KeptStaffSpare } from "@/lib/results/addons";

export type ResumeFinish = {
  id: string;
  token: string | null;
  measurements: Record<string, unknown>;
  size: "XS" | "S" | "M" | "L" | "XL";
  tier: "basic" | "premium";
  email: string;
  phone: string;
  discoverySource: string;
  discoverySourceOther: string;
  placements: PillowPlacementRow[];
  items: FillingItem[];
  coupon: ResultCoupon | null;
  keptAddons: KeptStaffSpare[];
  givenDiscounts: AddonLine[];
};

export async function loadResumeFinish(
  id: string | undefined,
  token: string | undefined,
): Promise<ResumeFinish | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const admin = supabaseAdmin();
  const { data: row } = await admin
    .from("mp_config_responses")
    .select(
      "id, status, source, product_type, shipping_address, data, assigned_size, assigned_tier, customer_email, customer_phone, discovery_source, discovery_source_other, access_token, customer_id, order_id, coupon_code, coupon_terms, addon_lines",
    )
    .eq("id", id)
    .maybeSingle();
  if (!row || row.status !== "assigned" || !needsCustomerFinish(row)) return null;
  if ((row.product_type ?? "pillow") !== "pillow" || !row.assigned_size || !row.assigned_tier) {
    return null;
  }
  const access = await requireResultAccess(row, token ?? null);
  if (!access.ok) return null;

  const { data: placements } = await admin
    .from("result_filling_placements")
    .select("section, sub_section, slot, item_id, row_index, offset_x_mm, offset_y_mm")
    .eq("result_id", id)
    .order("slot");

  const placedIds = [...new Set((placements ?? []).map((p) => p.item_id as number))];
  const { data: items } = placedIds.length
    ? await admin
        .from("items")
        .select("id, name, subtype, size, category, item_prices(msrp)")
        .in("id", placedIds)
    : { data: [] };

  const storedAddonLines = (row.addon_lines ?? []) as AddonLine[];
  const { data: addonItems } = storedAddonLines.length
    ? await admin
        .from("items")
        .select("id, name, category, item_prices(msrp)")
        .in("id", storedAddonLines.map((l) => l.item_id))
    : { data: [] };
  const keptAddons = staffSparesKeptAtFinish(
    storedAddonLines,
    (addonItems ?? []).map((i) => ({
      id: i.id as number,
      name: String(i.name),
      category: String(i.category),
      msrp: (Array.isArray(i.item_prices) ? i.item_prices[0] : i.item_prices)?.msrp ?? null,
    })),
  );

  const contactShown = await callerSeesResultContact(row);
  return {
    id: row.id,
    token: token && secretMatches(row.access_token ?? undefined, token) ? token : null,
    measurements: withoutLinkMarks((row.data ?? {}) as Record<string, unknown>),
    size: row.assigned_size as ResumeFinish["size"],
    tier: row.assigned_tier as ResumeFinish["tier"],
    email: contactShown ? (row.customer_email ?? "") : "",
    phone: contactShown ? (row.customer_phone ?? "") : "",
    discoverySource: row.discovery_source ?? "",
    discoverySourceOther: row.discovery_source_other ?? "",
    placements: (placements ?? []) as PillowPlacementRow[],
    items: (items ?? []).map(({ item_prices, ...item }) => ({
      ...item,
      msrp: (Array.isArray(item_prices) ? item_prices[0] : item_prices)?.msrp ?? null,
    })),
    coupon: resultCouponOf(row.coupon_code, row.coupon_terms),
    keptAddons,
    givenDiscounts: storedAddonLines.filter((l) => l.discount),
  };
}
