import type { SupabaseClient } from "@supabase/supabase-js";

import type { AssignedBuildOk } from "@/lib/results/assigned-build";
import { buildResultOrderSnapshot } from "@/lib/results/order-build-snapshot";
import { SERVICE_SKUS } from "@/lib/pricing/service-prices";
import { sumServiceLines, type ServiceLine } from "@/lib/pricing/service-lines";

export type ResultLineRow = {
  id: string;
  product_type: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  filling_template_id: number | null;
};

export type ResultOrderMember = {
  row: ResultLineRow;
  build: AssignedBuildOk;
  serviceLines: ServiceLine[];
};

export function isInStoreHandover(row: { source: string | null; shipping_address: unknown }): boolean {
  return row.source === "manual" || row.shipping_address == null;
}

const productTypeOf = (r: ResultLineRow) => (r.product_type ?? "pillow") as "pillow" | "bolster";

export async function insertResultOrderItems(
  admin: SupabaseClient,
  orderId: string,
  members: readonly ResultOrderMember[],
): Promise<{ ok: true; orderItemIds: string[] } | { ok: false; error: string }> {
  const orderItemIds: string[] = [];
  for (const m of members) {
    const productType = productTypeOf(m.row);
    const { data: fillingTpl } = m.row.filling_template_id
      ? await admin.from("bom_templates").select("name").eq("id", m.row.filling_template_id).maybeSingle()
      : { data: null };

    const memberSubtotal = m.build.pricing.goods + sumServiceLines(m.serviceLines);
    const snapshot = buildResultOrderSnapshot({
      resultId: m.row.id,
      productType,
      assignedSize: m.row.assigned_size,
      assignedTier: m.row.assigned_tier,
      assignedLength: m.row.assigned_length,
      fillingTemplateId: m.row.filling_template_id,
      fillingTemplateName: fillingTpl?.name ?? null,
      fillingPlacements: m.build.fillingPlacements,
      buildLines: m.build.lines,
      nameByItem: m.build.nameByItem,
      pricing: {
        ...m.build.pricing,
        services: memberSubtotal - m.build.pricing.goods,
        subtotal: memberSubtotal,
      },
      serviceLines: m.serviceLines,
    });

    const { data: orderItem, error: itemErr } = await admin
      .from("order_items")
      .insert({
        order_id: orderId,
        variant_id: null,
        sku:
          productType === "bolster"
            ? `RESULT-BOLSTER-${m.row.assigned_length ?? "X"}`
            : `RESULT-${m.row.assigned_size ?? "X"}-${m.row.assigned_tier ?? "basic"}`,
        product_title:
          productType === "bolster"
            ? `Custom Mbolster ${m.row.assigned_length ?? ""}`.trim()
            : `Custom Mpillow ${m.row.assigned_size ?? ""} ${m.row.assigned_tier ?? "tier"}`.trim(),
        variant_title:
          productType === "pillow" ? `${m.row.assigned_size} · ${m.row.assigned_tier} tier` : m.row.assigned_length,
        quantity: 1,
        unit_price: m.build.pricing.goods,
        total_price: m.build.pricing.goods,
        discount_amount: m.build.pricing.lineDiscounts,
        unit_cost: m.build.cogs,
        total_cost: m.build.cogs,
        customization_snapshot: snapshot,
      })
      .select("id")
      .single();
    if (itemErr || !orderItem) return { ok: false, error: itemErr?.message ?? "Failed to create order item" };
    orderItemIds.push(orderItem.id as string);

    if (m.serviceLines.length > 0) {
      const { error: serviceErr } = await admin.from("order_items").insert(
        m.serviceLines.map((l) => ({
          order_id: orderId,
          variant_id: null,
          kind: "service",
          service_key: l.key,
          sku: SERVICE_SKUS[l.key],
          product_title: l.label,
          variant_title: null,
          quantity: 1,
          unit_price: l.msrp,
          total_price: l.msrp,
          unit_cost: l.costPrice,
          total_cost: l.costPrice,
        })),
      );
      if (serviceErr) return { ok: false, error: serviceErr.message };
    }
  }
  return { ok: true, orderItemIds };
}
