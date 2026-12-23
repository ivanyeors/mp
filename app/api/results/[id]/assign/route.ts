import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { lookupPlacementKinds } from "@/lib/bom-sanitizer";
import { assembleBuild, findStockShortages, preferenceRoleOf } from "@/lib/build-assembly";
import { needsCustomerFinish } from "@/lib/results/needs-customer-finish";
import { currentStaff, recordResultWork } from "@/lib/results/staff-work-record";
import { filterSelectableFillingTemplates } from "@/lib/filling-templates";
import { loadTemplateKeys } from "@/lib/filling-templates/membership";
import { transitionResult } from "@/lib/result-lifecycle";
import { assignKeepsDropped, DRAFT_NOT_FINISHABLE, finishesDraft } from "@/lib/results/dropped-assignment";
import { decideFillingAssign } from "@/lib/results/filling-assign";
import { keptNeckFillingError } from "@/lib/results/kept-neck-filling";
import { madeOfLabel, neckNames, neckSupportsIn, shortageNames } from "@/lib/spatial-fillings/filling-groups";
import {
  CHOOSE_NECK_FILLING,
  derivePackList,
  MAX_LAYERS_PER_CELL,
  MAX_OFFSET_MM,
  madeOf,
  placedItemIds,
  placementKind,
  rowsToBolsterPlacements,
  rowsToPillowPlacements,
  toStockLines,
  validateBolsterPlacements,
  validatePillowPlacements,
  type AnyPlacement,
  type BolsterPlacementRow,
  type PillowPlacementRow,
} from "@/lib/spatial-fillings";
import type { AddonLine } from "@/lib/results/addon-discounts";
import { priceAddonLine, withDiscountLabel } from "@/lib/pricing/addon-lines";
import { priceResult } from "@/lib/result-pricing";
import { placedChargeLines, priceComposedBuild, resolvePreferences } from "@/lib/pricing/composed-price";
import { loadResultServiceLines, sumServiceLines } from "@/lib/pricing/service-lines";
import { holdAtAccept, pickPartner } from "@/lib/results/paired-build";
import { resultShippingAndTax } from "@/lib/results/shipping";
import { discountRowOf, resultCouponPricing } from "@/lib/results/discount";
import { getEmailTransport } from "@/lib/email";
import { getDefaultFromAddress } from "@/lib/email/transport";
import { getPublicOrigin } from "@/lib/site-url";
import { loadEmailCopy } from "@/lib/email/copy-store";
import {
  RESULT_EMAIL_COPY,
  renderResultAssignedEmail,
  type ResultPricing,
} from "@/lib/email/results";
import {
  BOLSTER_LENGTHS,
  isBolsterLength,
  loadComposedSellable,
} from "@/lib/results/composed-sellable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PILLOW_SIZES = ["XS", "S", "M", "L", "XL"] as const;

const AssignSchema = z.object({
  assignedSize: z.enum(PILLOW_SIZES).optional(),
  assignedTier: z.enum(["basic", "premium"]).optional(),
  assignedLength: z.enum(BOLSTER_LENGTHS).optional(),
  fillingTemplateId: z.number().int().positive(),
  placements: z
    .array(
      z.object({
        section: z.string().default(""),
        sub_section: z.string().default(""),
        slot: z.number().int(),
        item_id: z.number().int().positive(),
        row_index: z.number().int().min(0).max(MAX_LAYERS_PER_CELL - 1).nullable().optional(),
        insert_order: z.number().int().min(1).nullable().optional(),
        offset_x_mm: z.number().int().min(-MAX_OFFSET_MM).max(MAX_OFFSET_MM).nullable().optional(),
        offset_y_mm: z.number().int().min(-MAX_OFFSET_MM).max(MAX_OFFSET_MM).nullable().optional(),
        made_of_item_id: z.number().int().positive().nullable().optional(),
      }),
    )
    .optional(),
});

type PrefLine = { item_id: number; quantity: number; category: string };

function itemLabel(name: string, subtype: string | null | undefined): string {
  return subtype ? `${name} (${subtype})` : name;
}

async function sendAssignedEmail(opts: {
  to: string;
  resultId: string;
  accessToken: string;
  origin: string;
  size: string | null;
  tier: string | null;
  length: string | null;
  productType: string;
  fillingSummary: string[];
  preferences: string[];
  addons: string[];
  pricing: ResultPricing | null;
  needsFinish: boolean;
  paired: { label: string; total: number } | null;
}) {
  try {
    const copy = await loadEmailCopy(RESULT_EMAIL_COPY.assigned);
    await getEmailTransport().send({
      to: opts.to,
      from: getDefaultFromAddress(),
      ...renderResultAssignedEmail(opts, copy),
    });
    return "sent" as const;
  } catch (e) {
    console.error("Result assigned email failed", e);
    return "failed" as const;
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin("results-edit");
  if (denied) return denied;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = AssignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const input = parsed.data;
  const admin = supabaseAdmin();
  const origin = getPublicOrigin(req);

  const { data: row, error: loadErr } = await admin
    .from("mp_config_responses")
    .select(
      "id, status, source, product_type, suggested_size, suggested_tier, suggested_length, preference_lines, addon_lines, shipping_method, shipping_address, shipping_rate, authorized_amount, currency, payment_intent_id, filling_template_id, customer_email, access_token, measured_by_type, coupon_code, coupon_terms, paired_build_id, created_at, order_id, topup_paid_at, assigned_at, updated_at, attribution_source",
    )
    .eq("id", id)
    .maybeSingle();

  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const productType = (row.product_type as "pillow" | "bolster" | null) ?? "pillow";
  const assignedSize =
    productType === "pillow"
      ? (input.assignedSize ?? (row.suggested_size as (typeof PILLOW_SIZES)[number] | null))
      : null;
  const assignedTier =
    productType === "pillow"
      ? (input.assignedTier ?? (row.suggested_tier as "basic" | "premium" | null))
      : null;
  const assignedLengthRaw =
    productType === "bolster"
      ? (input.assignedLength ?? (row.suggested_length as string | null))
      : null;
  const assignedLength =
    assignedLengthRaw && isBolsterLength(assignedLengthRaw) ? assignedLengthRaw : null;

  if (productType === "pillow") {
    if (!assignedSize || !assignedTier) {
      return NextResponse.json(
        { error: "Pillow assignment requires size and tier" },
        { status: 400 },
      );
    }
  } else if (!assignedLength) {
    return NextResponse.json(
      { error: "Bolster assignment requires length (short, medium, or long)" },
      { status: 400 },
    );
  }

  const sizeKey = productType === "pillow" ? assignedSize! : assignedLength!;

  const { data: template, error: tplErr } = await admin
    .from("bom_templates")
    .select("id, kind, key, role, is_active, name")
    .eq("id", input.fillingTemplateId)
    .maybeSingle();
  if (tplErr) return NextResponse.json({ error: tplErr.message }, { status: 500 });
  if (!template) {
    return NextResponse.json({ error: "Filling Template not found" }, { status: 400 });
  }

  const tplKeys = await loadTemplateKeys(admin, [Number(template.id)]);
  if (!tplKeys.ok) return NextResponse.json({ error: tplKeys.error }, { status: 500 });
  const selectable = filterSelectableFillingTemplates(
    [{ ...template, keys: tplKeys.byId.get(Number(template.id)) ?? [template.key] }],
    { productType, size: sizeKey },
  );
  if (selectable.length === 0) {
    return NextResponse.json(
      {
        error: `Filling Template must be an active filling template for ${productType} size ${sizeKey}`,
      },
      { status: 400 },
    );
  }

  const finishing = finishesDraft(row);
  if (row.status == null && !finishing) {
    return NextResponse.json({ error: DRAFT_NOT_FINISHABLE }, { status: 400 });
  }
  if (row.status !== "held" && !finishing) {
    return NextResponse.json(
      { error: `Cannot assign from status ${row.status ?? "unset"}` },
      { status: 400 },
    );
  }

  const isBolster = productType === "bolster";
  const toPlacements = (
    rows: Array<{ section?: string; sub_section?: string; slot: number; item_id: number }>,
  ): AnyPlacement[] =>
    isBolster
      ? rowsToBolsterPlacements(rows.map((r) => ({ slot: r.slot, item_id: r.item_id })))
      : rowsToPillowPlacements(rows as PillowPlacementRow[]);

  let placementRows: Array<{ section: string; sub_section: string; slot: number; item_id: number; row_index?: number | null; insert_order?: number | null; offset_x_mm?: number | null; offset_y_mm?: number | null; made_of_item_id?: number | null }> | null =
    input.placements ?? null;
  let tplPlacementRows: Array<PillowPlacementRow | BolsterPlacementRow> = [];
  let templateHasNoLayout = false;
  if (placementRows) {
    const { data: tplPl, error: tplPlErr } = await admin
      .from(isBolster ? "bolster_template_placements" : "filling_template_placements")
      .select(isBolster ? "slot, item_id" : "section, sub_section, slot, item_id, made_of_item_id")
      .eq("template_id", input.fillingTemplateId);
    if (tplPlErr) return NextResponse.json({ error: tplPlErr.message }, { status: 500 });
    tplPlacementRows = (tplPl ?? []) as unknown as Array<PillowPlacementRow | BolsterPlacementRow>;

    if (placementRows.length === 0) {
      if (tplPlacementRows.length > 0) {
        return NextResponse.json(
          { error: "Place at least one filling piece (or reload the template)" },
          { status: 400 },
        );
      }
      placementRows = null;
      templateHasNoLayout = true;
    } else {
      const cats = await lookupPlacementKinds(admin, placedItemIds(placementRows));
      if (!cats.ok) return NextResponse.json({ error: cats.error }, { status: 400 });
      const valid = isBolster
        ? validateBolsterPlacements(rowsToBolsterPlacements(placementRows), cats.byId)
        : validatePillowPlacements(rowsToPillowPlacements(placementRows), cats.byId, { tier: assignedTier, requireNeckFilling: true });
      if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
    }
  }

  const lifecycle = transitionResult(
    {
      status: "held",
      filling_template_id: row.filling_template_id,
      payment_intent_id: row.payment_intent_id,
    },
    { action: "assign", filling_template_id: input.fillingTemplateId },
  );
  if (!lifecycle.ok) {
    return NextResponse.json({ error: lifecycle.error }, { status: 400 });
  }
  const staysDropped = finishing || assignKeepsDropped(row);
  const savedStatus = staysDropped ? "held" : lifecycle.status;

  const composed = await loadComposedSellable(
    admin,
    productType === "pillow"
      ? { productType: "pillow", size: assignedSize!, tier: assignedTier! }
      : { productType: "bolster", length: assignedLength! },
  );
  if (!composed.ok) {
    return NextResponse.json({ error: composed.error }, { status: 400 });
  }

  const preferenceLines = (row.preference_lines ?? []) as PrefLine[];
  const addonLines = (row.addon_lines ?? []) as AddonLine[];

  const { data: tplLines, error: linesErr } = await admin
    .from("bom_template_lines")
    .select("item_id, quantity")
    .eq("template_id", input.fillingTemplateId);
  if (linesErr) return NextResponse.json({ error: linesErr.message }, { status: 500 });

  const composedBomRaw = composed.sellable.bomLines;

  const fillPack = derivePackList(placementRows ?? [], tplLines ?? []);
  const fillItemIds = placedItemIds(fillPack);
  const allItemIds = [
    ...new Set([
      ...composedBomRaw.map((l) => l.item_id),
      ...fillItemIds,
      ...preferenceLines.map((l) => l.item_id),
      ...addonLines.map((l) => l.item_id),
    ]),
  ];

  const [{ data: items }, { data: balances }, { data: itemPrices }] = await Promise.all([
    allItemIds.length
      ? admin.from("items").select("id, name, subtype, size, category, price_family").in("id", allItemIds)
      : Promise.resolve({ data: [] as Array<{ id: number; name: string; subtype: string | null; category: string }> }),
    allItemIds.length
      ? admin.from("inventory_balances").select("item_id, on_hand").in("item_id", allItemIds)
      : Promise.resolve({ data: [] as Array<{ item_id: number; on_hand: number }> }),
    allItemIds.length
      ? admin.from("item_prices").select("item_id, msrp, cost_price").in("item_id", allItemIds)
      : Promise.resolve({ data: [] as Array<{ item_id: number; msrp: number | null; cost_price: number | null }> }),
  ]);

  const itemById = new Map(
    (items ?? []).map((i) => [i.id as number, i as { id: number; name: string; subtype: string | null; size?: string | null; category: string }]),
  );
  const nameByItem = new Map(
    [...itemById.entries()].map(([id, i]) => [id, itemLabel(i.name, i.subtype)]),
  );
  const onHandByItem = new Map(
    (balances ?? []).map((b) => [b.item_id as number, Number(b.on_hand)]),
  );
  const costByItem = new Map<number, number>();
  const msrpByItem = new Map<number, number>();
  for (const p of itemPrices ?? []) {
    if (p.cost_price != null) costByItem.set(p.item_id, Number(p.cost_price));
    if (p.msrp != null) msrpByItem.set(p.item_id, Number(p.msrp));
  }

  const fillingTemplateLines = fillPack.map((l) => {
    const item = itemById.get(l.item_id);
    return { item_id: l.item_id, ...madeOf(l), quantity: l.count, category: item ? placementKind(item) : "unknown" };
  });

  if (!isBolster && !placementRows) {
    if (fillingTemplateLines.some((l) => l.category === "neck_support")) {
      return NextResponse.json({ error: CHOOSE_NECK_FILLING }, { status: 400 });
    }
    const kept = templateHasNoLayout ? null : await keptNeckFillingError(admin, id, null);
    if (kept) return NextResponse.json({ error: kept.error }, { status: kept.status });
  }

  const assembled = assembleBuild({
    composedBomLines: composedBomRaw,
    fillingTemplateLines,
    preferenceLines,
    addonLines: addonLines.map((l) => ({ item_id: l.item_id, quantity: l.quantity })),
    costByItem,
  });
  if (!assembled.ok) {
    return NextResponse.json({ error: assembled.error }, { status: 400 });
  }

  const finishLater = needsCustomerFinish(row);
  const checkedNow = finishLater
    ? assembled.lines.filter((l) => !(l.role === "composed" && preferenceRoleOf(l.category ?? "")))
    : assembled.lines;
  const shortages = findStockShortages(
    toStockLines(checkedNow, neckSupportsIn([...itemById.values()])),
    onHandByItem,
    shortageNames(itemById, nameByItem),
  );
  if (shortages.length > 0) {
    const detail = shortages
      .map((s) => `${s.name}: need ${s.needed}, have ${s.available}`)
      .join("; ");
    return NextResponse.json(
      { error: `Insufficient stock to assign: ${detail}`, shortages },
      { status: 409 },
    );
  }

  const familyByItem = new Map<number, string | null>(
    (items ?? []).map((i) => [
      i.id as number,
      (i as { price_family?: string | null }).price_family ?? null,
    ]),
  );
  const { chosenCover, chosenCase } = resolvePreferences(preferenceLines, msrpByItem, familyByItem);
  const goods = priceComposedBuild({
    msrpByFamily: composed.sellable.msrpByFamily,
    defaultCover: composed.sellable.defaultCover,
    defaultCase: composed.sellable.defaultCase,
    caseOptions: composed.sellable.caseOptions,
    chosenCover,
    chosenCase,
    addonLines: [
      ...addonLines.map((l) => ({
        msrp: msrpByItem.get(l.item_id) ?? null,
        quantity: l.quantity,
        discount: l.discount,
      })),
      ...placedChargeLines(fillPack, itemById, msrpByItem),
    ],
  });
  if (!goods.ok) {
    console.error(`[results/assign] pricing not usable (${goods.code}): ${goods.error}`);
    return NextResponse.json(
      { error: "This build cannot be priced yet. Check Costings." },
      { status: 409 },
    );
  }

  let serviceLines;
  try {
    serviceLines = await loadResultServiceLines(admin, {
      measured_by_type: row.measured_by_type as string | null,
      product_type: productType,
      assigned_tier: assignedTier,
    });
  } catch (e) {
    console.error(`[results/assign] service fees not usable: ${e instanceof Error ? e.message : e}`);
    return NextResponse.json(
      { error: "This build cannot be priced yet. Check Costings → Service fees." },
      { status: 409 },
    );
  }
  const services = sumServiceLines(serviceLines);
  const coupon = resultCouponPricing(row.coupon_terms, goods.net);

  const { shippingAmount, taxAmount } = await resultShippingAndTax(admin, row, {
    goods: goods.net,
    services,
    discount: coupon.discount,
    freeShipping: coupon.freeShipping,
  });

  const priced = priceResult({
    goods: goods.subtotal,
    lineDiscounts: goods.lineDiscounts,
    services,
    shipping: shippingAmount,
    tax: taxAmount,
    discount: coupon.discount,
  });
  const finalAmount = priced.total;
  const pricingBreakdown: ResultPricing = {
    subtotal: priced.subtotal,
    lineDiscounts: priced.lineDiscounts,
    discount: discountRowOf(row.coupon_code as string | null, row.coupon_terms, priced.discount),
    services: serviceLines.map((l) => ({ label: l.label, amount: l.msrp })),
    shipping: priced.shipping,
    tax: priced.tax,
    total: priced.total,
    currency: composed.sellable.currency ?? row.currency ?? "SGD",
    authorized:
      row.authorized_amount != null && row.payment_intent_id ? Number(row.authorized_amount) : null,
  };

  let persistedTemplateId: number | null = input.fillingTemplateId;
  let fingerprint: string | null | undefined;
  if (placementRows) {
    const decision = decideFillingAssign({
      confirmedTemplateId: input.fillingTemplateId,
      saved: toPlacements(placementRows),
      templatePlacements: toPlacements(tplPlacementRows),
    });
    persistedTemplateId = decision.fillingTemplateId;
    fingerprint = decision.fillingFingerprint;
  }

  const saving = admin
    .from("mp_config_responses")
    .update({
      assigned_size: assignedSize,
      assigned_tier: assignedTier,
      assigned_length: assignedLength,
      filling_template_id: persistedTemplateId,
      final_amount: finalAmount,
      status: savedStatus,
      ...(staysDropped ? {} : { assigned_at: new Date().toISOString() }),
      ...(templateHasNoLayout ? { filling_fingerprint: null } : fingerprint !== undefined ? { filling_fingerprint: fingerprint } : {}),
    })
    .eq("id", id);
  const fromStatus = finishing ? saving.is("status", null) : saving.eq("status", "held");
  const { data: updatedRows, error: updateErr } = await (staysDropped
    ? fromStatus.eq("updated_at", row.updated_at)
    : fromStatus
  ).select("id");

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }
  if (!updatedRows?.length) {
    return NextResponse.json(
      { error: staysDropped ? "This Result changed while you were saving. Refresh and save again." : "This Result has already moved on" },
      { status: 409 },
    );
  }

  if (templateHasNoLayout) {
    const { error: clearErr } = await admin
      .from(isBolster ? "result_bolster_filling_placements" : "result_filling_placements")
      .delete()
      .eq("result_id", id);
    if (clearErr) return NextResponse.json({ error: clearErr.message }, { status: 500 });
  }

  if (placementRows) {
    const snapshotTable = isBolster ? "result_bolster_filling_placements" : "result_filling_placements";
    const { error: delErr } = await admin.from(snapshotTable).delete().eq("result_id", id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });
    const { error: insErr } = await admin.from(snapshotTable).insert(
      placementRows.map((r) =>
        isBolster
          ? { result_id: id, slot: r.slot, item_id: r.item_id }
          : {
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
            },
      ),
    );
    if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
  }

  const fillingSummary = fillingTemplateLines.map(
    (l) => `${madeOfLabel(neckNames(l, itemById), nameByItem.get(l.item_id) ?? `Item #${l.item_id}`)} ×${l.quantity}`,
  );
  const preferenceLabels = preferenceLines.map(
    (l) =>
      `${l.category}: ${nameByItem.get(l.item_id) ?? `Item #${l.item_id}`}`,
  );
  const addonLabels = addonLines.map((l) =>
    withDiscountLabel(
      `${nameByItem.get(l.item_id) ?? `Item #${l.item_id}`} ×${l.quantity}`,
      priceAddonLine({ ...l, msrp: msrpByItem.get(l.item_id) ?? null }).applied,
      (n) => `${pricingBreakdown.currency} ${n.toFixed(2)}`,
    ),
  );

  let emailResultId = id;
  let emailPricing = pricingBreakdown;
  let pairedLine: { label: string; total: number } | null = null;
  let pairStillBuilding = false;
  if (row.paired_build_id) {
    const { data: members } = await admin
      .from("mp_config_responses")
      .select("id, status, paired_build_id, product_type, assigned_size, assigned_tier, assigned_length, final_amount, authorized_amount, payment_intent_id")
      .eq("paired_build_id", row.paired_build_id);
    const partner = pickPartner(members ?? [], id);
    const acceptsOn = (members ?? []).find((m) => m.id === row.paired_build_id);
    pairStillBuilding = partner?.status === "held";
    emailResultId = row.paired_build_id;
    emailPricing = {
      ...pricingBreakdown,
      authorized: acceptsOn ? holdAtAccept(acceptsOn, members ?? []) : null,
    };
    if (partner?.status === "assigned" && partner.final_amount != null) {
      pairedLine = {
        label:
          partner.product_type === "bolster"
            ? `Mbolster ${partner.assigned_length ?? ""}`.trim()
            : `Mpillow ${partner.assigned_size ?? ""} · ${partner.assigned_tier ?? ""}`.trim(),
        total: Number(partner.final_amount),
      };
    }
  }

  let emailStatus: "sent" | "failed" | "skipped" = "skipped";
  if (row.customer_email && row.access_token && !pairStillBuilding && !staysDropped) {
    emailStatus = await sendAssignedEmail({
      to: row.customer_email,
      resultId: emailResultId,
      accessToken: row.access_token,
      origin,
      size: assignedSize,
      tier: assignedTier,
      length: assignedLength,
      productType,
      fillingSummary,
      preferences: preferenceLabels,
      addons: addonLabels,
      pricing: emailPricing,
      needsFinish: finishLater,
      paired: pairedLine,
    });
  }

  await recordResultWork({
    ctx: await currentStaff(),
    resultIds: [id],
    action: "result.assign",
    before: { status: row.status, filling_template_id: row.filling_template_id },
    after: {
      status: savedStatus,
      finished_draft: finishing,
      stays_dropped: staysDropped,
      filling_template_id: persistedTemplateId,
      final_amount: finalAmount,
      email: emailStatus,
    },
  });

  return NextResponse.json({
    ok: true,
    resultId: id,
    status: savedStatus,
    staysDropped,
    finishedDraft: finishing,
    assignedSize,
    assignedTier,
    assignedLength,
    fillingTemplateId: persistedTemplateId,
    fillingTemplateName: persistedTemplateId != null ? template.name : null,
    finalAmount,
    pricing: pricingBreakdown,
    emailStatus,
  });
}
