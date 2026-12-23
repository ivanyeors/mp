import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { lookupPlacementKinds } from "@/lib/bom-sanitizer";
import { preferenceCategoryAllowed } from "@/lib/configurator/preference-policy";
import { loadAssignedBuild } from "@/lib/results/assigned-build";
import { decideFillingAssign } from "@/lib/results/filling-assign";
import { addonLineError } from "@/lib/results/addons";
import { addonLinesToSave } from "@/lib/results/addon-discounts";
import { AddonLineSchema, PreferenceLineSchema } from "@/lib/results/finish-schemas";
import { ShippingAddressInputSchema, resolveShippingAddress } from "@/lib/shipping/self-collect";
import { staffEditableResult } from "@/lib/results/staff-edit";
import { keptNeckFillingError } from "@/lib/results/kept-neck-filling";
import { currentStaff, recordResultWork } from "@/lib/results/staff-work-record";
import { quoteResultShipping, resultParcelTypes, sameQuoteDestination } from "@/lib/results/shipping";
import {
  itemMatchesPreferenceRole,
} from "@/lib/shop/customization-inventory";
import {
  fingerprintPlacements,
  MAX_LAYERS_PER_CELL,
  MAX_OFFSET_MM,
  placedItemIds,
  rowsToPillowPlacements,
  validatePillowPlacements,
  type PillowPlacementRow,
} from "@/lib/spatial-fillings";
import { supabaseAdmin } from "@/lib/supabase/server";
import { keepOnlyTrustedPillowFor } from "@/lib/customer-pillow/result-sleepers";
import type { ShippingMethod } from "@/lib/types/ecommerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PILLOW_SIZES = ["XS", "S", "M", "L", "XL"] as const;

const ReconfigureSchema = z.object({
  assignedSize: z.enum(PILLOW_SIZES),
  assignedTier: z.enum(["basic", "premium"]),
  measurements: z.record(z.string(), z.unknown()).optional(),
  preferenceLines: z.array(PreferenceLineSchema).min(1),
  addonLines: z.array(AddonLineSchema).default([]),
  shippingMethodId: z.string().uuid().optional(),
  shippingAddress: ShippingAddressInputSchema.optional(),
  placements: z
    .array(
      z.object({
        section: z.string().default(""),
        sub_section: z.string().default(""),
        slot: z.number().int(),
        item_id: z.number().int().positive(),
        row_index: z
          .number()
          .int()
          .min(0)
          .max(MAX_LAYERS_PER_CELL - 1)
          .nullable()
          .optional(),
        insert_order: z.number().int().min(1).nullable().optional(),
        offset_x_mm: z.number().int().min(-MAX_OFFSET_MM).max(MAX_OFFSET_MM).nullable().optional(),
        offset_y_mm: z.number().int().min(-MAX_OFFSET_MM).max(MAX_OFFSET_MM).nullable().optional(),
        made_of_item_id: z.number().int().positive().nullable().optional(),
      }),
    )
    .default([]),
  fillingTemplateId: z.number().int().positive().nullable().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin("results-edit");
  if (denied) return denied;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = ReconfigureSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const input = parsed.data;
  if (Boolean(input.shippingMethodId) !== Boolean(input.shippingAddress)) {
    return NextResponse.json(
      { error: "Shipping method and address go together" },
      { status: 400 },
    );
  }

  const admin = supabaseAdmin();
  const { data: row, error: loadErr } = await admin
    .from("mp_config_responses")
    .select(
      "id, status, product_type, order_id, filling_template_id, shipping_method, shipping_address, shipping_rate, currency, measured_by_type, coupon_terms, paired_build_id, updated_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const editable = staffEditableResult(row);
  if (!editable.ok) return NextResponse.json({ error: editable.reason }, { status: 409 });

  for (const line of input.preferenceLines) {
    if (!preferenceCategoryAllowed("pillow", line.category)) {
      return NextResponse.json({ error: `Invalid preference ${line.category}` }, { status: 400 });
    }
  }

  const itemIds = [
    ...new Set([
      ...input.preferenceLines.map((l) => l.item_id),
      ...input.addonLines.map((l) => l.item_id),
    ]),
  ];
  const [{ data: items }, { data: prices, error: pricesErr }, { data: shippingRow }] = await Promise.all([
    itemIds.length
      ? admin.from("items").select("id, name, category").in("id", itemIds)
      : Promise.resolve({ data: [] as Array<{ id: number; name: string; category: string }> }),
    itemIds.length
      ? admin.from("item_prices").select("item_id, msrp").in("item_id", itemIds)
      : Promise.resolve({ data: [] as Array<{ item_id: number; msrp: number | null }>, error: null }),
    input.shippingMethodId
      ? admin
          .from("shipping_methods")
          .select("*")
          .eq("id", input.shippingMethodId)
          .eq("is_active", true)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (pricesErr) return NextResponse.json({ error: pricesErr.message }, { status: 500 });
  if (input.shippingMethodId && !shippingRow) {
    return NextResponse.json({ error: "Invalid shipping method" }, { status: 400 });
  }
  const shippingAddress = shippingRow
    ? await resolveShippingAddress(admin, shippingRow, input.shippingAddress!)
    : null;
  if (shippingAddress && !shippingAddress.ok) {
    return NextResponse.json({ error: shippingAddress.error }, { status: shippingAddress.status });
  }

  const categoryById = new Map((items ?? []).map((i) => [i.id as number, String(i.category)]));
  for (const line of input.preferenceLines) {
    const cat = categoryById.get(line.item_id);
    if (!cat || !itemMatchesPreferenceRole(cat, line.category)) {
      return NextResponse.json({ error: `Invalid preference item ${line.item_id}` }, { status: 400 });
    }
  }
  const itemById = new Map((items ?? []).map((i) => [i.id as number, i]));
  for (const line of input.addonLines) {
    const error = addonLineError(line.item_id, itemById.get(line.item_id), { staff: true });
    if (error) return NextResponse.json({ error }, { status: 400 });
  }

  const addons = addonLinesToSave({
    sent: input.addonLines,
    stored: null,
    staff: true,
    msrpByItem: new Map((prices ?? []).flatMap((p) => (p.msrp == null ? [] : [[p.item_id as number, Number(p.msrp)]]))),
    nameByItem: new Map((items ?? []).map((i) => [i.id as number, String(i.name)])),
  });
  if (!addons.ok) return NextResponse.json({ error: addons.error }, { status: 400 });

  const placementRows = input.placements as PillowPlacementRow[];
  let persistedTemplateId: number | null = row.filling_template_id as number | null;
  let fingerprint: string | null | undefined;
  if (placementRows.length > 0) {
    const cats = await lookupPlacementKinds(admin, placedItemIds(placementRows));
    if (!cats.ok) return NextResponse.json({ error: cats.error }, { status: 400 });
    const valid = validatePillowPlacements(
      rowsToPillowPlacements(placementRows),
      cats.byId,
      { tier: input.assignedTier, requireNeckFilling: true },
    );
    if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });

    const claimed = input.fillingTemplateId ?? null;
    const saved = rowsToPillowPlacements(placementRows);
    if (claimed == null) {
      persistedTemplateId = null;
      fingerprint = fingerprintPlacements(saved);
    } else {
      const { data: tplPl, error: tplErr } = await admin
        .from("filling_template_placements")
        .select("section, sub_section, slot, item_id, made_of_item_id")
        .eq("template_id", claimed);
      if (tplErr) return NextResponse.json({ error: tplErr.message }, { status: 500 });
      const decision = decideFillingAssign({
        confirmedTemplateId: claimed,
        saved,
        templatePlacements: rowsToPillowPlacements((tplPl ?? []) as PillowPlacementRow[]),
      });
      persistedTemplateId = decision.fillingTemplateId;
      fingerprint = decision.fillingFingerprint;
    }
  } else {
    const kept = await keptNeckFillingError(admin, id, persistedTemplateId);
    if (kept) return NextResponse.json({ error: kept.error }, { status: kept.status });
  }

  let shippingPatch: {
    shipping_method: string;
    shipping_address: Record<string, unknown>;
    shipping_rate: number | string | null;
  } | null = null;
  if (shippingRow && shippingAddress?.ok) {
    const unchanged =
      shippingRow.slug === row.shipping_method &&
      row.shipping_rate != null &&
      sameQuoteDestination(row.shipping_address, shippingAddress.address);
    let rate: number | string | null = row.shipping_rate as number | string | null;
    if (!unchanged) {
      const quoted = await quoteResultShipping(admin, {
        method: shippingRow as ShippingMethod,
        parcelTypes: resultParcelTypes({ ...row, id: row.id as string, product_type: "pillow" }),
        destination: shippingAddress.address,
      });
      if (!quoted.ok) return NextResponse.json({ error: quoted.error }, { status: 400 });
      rate = quoted.rate;
    }
    shippingPatch = {
      shipping_method: shippingRow.slug as string,
      shipping_address: shippingAddress.address as Record<string, unknown>,
      shipping_rate: rate,
    };
  }

  const rewritten = {
    assigned_size: input.assignedSize,
    assigned_tier: input.assignedTier,
    preference_lines: input.preferenceLines.map((l) => ({
      item_id: l.item_id,
      quantity: l.quantity,
      category: l.category,
    })),
    addon_lines: addons.lines,
    filling_template_id: persistedTemplateId,
    ...(shippingPatch ?? {}),
    ...(input.measurements ? { data: await keepOnlyTrustedPillowFor(admin, id, input.measurements) } : {}),
    ...(fingerprint !== undefined ? { filling_fingerprint: fingerprint } : {}),
  };

  const build = await loadAssignedBuild(
    admin,
    {
      id: row.id as string,
      product_type: "pillow",
      assigned_length: null,
      currency: row.currency as string | null,
      measured_by_type: row.measured_by_type as string | null,
      coupon_terms: row.coupon_terms,
      ...rewritten,
      shipping_method: shippingPatch?.shipping_method ?? (row.shipping_method as string | null),
      shipping_address: shippingPatch?.shipping_address ?? row.shipping_address,
      shipping_rate: shippingPatch ? shippingPatch.shipping_rate : (row.shipping_rate as number | string | null),
    },
    placementRows.length > 0 ? { fillingPlacements: placementRows } : undefined,
  );
  if (!build.ok) return NextResponse.json({ error: build.error }, { status: 400 });
  if (build.shortages.length > 0) {
    const detail = build.shortages
      .map((s) => `${s.name}: need ${s.needed}, have ${s.available}`)
      .join("; ");
    return NextResponse.json(
      { error: `Not enough stock for this build: ${detail}`, shortages: build.shortages },
      { status: 409 },
    );
  }

  let saving = admin
    .from("mp_config_responses")
    .update({ ...rewritten, final_amount: build.pricing.total })
    .eq("id", id)
    .eq("status", row.status)
    .is("order_id", null);
  // ponytail: refuses a customer submit that lands while this request runs, not one made since Staff opened the editor, which is still written over. Upgrade: the editor posts the updated_at it loaded, read after the detail page's own one-time write to the Result.
  if (row.status === "held" && row.updated_at) saving = saving.eq("updated_at", row.updated_at);
  const { data: updated, error: updateErr } = await saving.select("id");
  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 });
  if (!updated?.length) {
    return NextResponse.json(
      { error: "This Result moved on while it was being re-configured" },
      { status: 409 },
    );
  }

  if (placementRows.length > 0) {
    const { error: delErr } = await admin
      .from("result_filling_placements")
      .delete()
      .eq("result_id", id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });
    const { error: insErr } = await admin.from("result_filling_placements").insert(
      placementRows.map((r) => ({
        result_id: id,
        section: r.section,
        sub_section: r.sub_section,
        slot: r.slot,
        item_id: r.item_id,
        row_index: r.row_index ?? null,
        insert_order: r.insert_order ?? null,
        offset_x_mm: r.offset_x_mm ?? null,
        offset_y_mm: r.offset_y_mm ?? null,
        made_of_item_id: r.made_of_item_id ?? null,
      })),
    );
    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
  }

  await recordResultWork({
    ctx: await currentStaff(),
    resultIds: [id],
    action: "result.reconfigure",
    before: { filling_template_id: row.filling_template_id },
    after: { status: row.status, filling_template_id: persistedTemplateId, final_amount: build.pricing.total },
  });

  return NextResponse.json({
    ok: true,
    resultId: id,
    status: row.status,
    assignedSize: input.assignedSize,
    assignedTier: input.assignedTier,
    fillingTemplateId: persistedTemplateId,
    finalAmount: build.pricing.total,
    currency: row.currency ?? "SGD",
  });
}
