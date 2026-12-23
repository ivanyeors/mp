import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe/client";
import { attachHoldPaymentIntent } from "@/lib/authorization-hold";
import { announceHoldAuthorised } from "@/lib/results/hold-authorised";
import { getSiteOrigin } from "@/lib/site-url";
import type { AddonLine } from "@/lib/results/addon-discounts";
import { priceAddonLine, withDiscountLabel } from "@/lib/pricing/addon-lines";
import { priceResult } from "@/lib/result-pricing";
import { placedChargeLines, priceComposedBuild, resolvePreferences } from "@/lib/pricing/composed-price";
import { loadResultServiceLines, quotedServiceLines, sumServiceLines } from "@/lib/pricing/service-lines";
import { isBolsterLength, loadComposedSellable } from "@/lib/results/composed-sellable";
import { pickPartner } from "@/lib/results/paired-build";
import { resultShippingAndTax } from "@/lib/results/shipping";
import { discountRowOf, resultCouponPricing } from "@/lib/results/discount";
import { collectLocationOf } from "@/lib/shipping/self-collect";
import { authorizeResultAccess, resultEmailForCaller, signedInWithResultEmail } from "@/lib/results/access";
import { needsCustomerFinish } from "@/lib/results/needs-customer-finish";
import { derivePackList, madeOf, placedItemIds } from "@/lib/spatial-fillings";
import { madeOfLabel, neckNames } from "@/lib/spatial-fillings/filling-groups";
import { listConfigUploads } from "@/lib/config-upload";
import { asTheCustomerSees } from "@/lib/results/dropped-assignment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLIC_FIELDS =
  "id, status, product_type, suggested_size, suggested_tier, suggested_length, assigned_size, assigned_tier, assigned_length, filling_template_id, preference_lines, addon_lines, shipping_method, shipping_address, shipping_rate, authorized_amount, final_amount, currency, created_at, updated_at, customer_email, payment_intent_id, is_pre_order, paired_build_id";

type PrefLine = { item_id: number; quantity: number; category: string };

function itemLabel(name: string, subtype: string | null | undefined): string {
  return subtype ? `${name} (${subtype})` : name;
}

async function buildPublicSummary(row: {
  id: string;
  status: string | null;
  product_type: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  filling_template_id: number | null;
  preference_lines: unknown;
  addon_lines: unknown;
  shipping_method: string | null;
  shipping_address: unknown;
  shipping_rate?: number | string | null;
  authorized_amount: number | null;
  final_amount: number | null;
  currency: string | null;
  payment_intent_id: string | null;
  measured_by_type?: string | null;
  paired_build_id?: string | null;
  coupon_code?: string | null;
  coupon_terms?: unknown;
}) {
  if (row.status !== "assigned" && row.status !== "accepted" && row.status !== "captured") {
    return null;
  }

  const admin = supabaseAdmin();
  const preferenceLines = (row.preference_lines ?? []) as PrefLine[];
  const addonLines = (row.addon_lines ?? []) as AddonLine[];
  const fillIds: number[] = [];

  let fillingTemplateName: string | null = null;
  let fillingSummary: string[] = [];

  const { data: snapRows } = await admin
    .from("result_filling_placements")
    .select("item_id, made_of_item_id")
    .eq("result_id", row.id);
  let fillLines: Array<{ item_id: number; made_of_item_id?: number; quantity: number }> = derivePackList(
    (snapRows ?? []) as Array<{ item_id: number; made_of_item_id: number | null }>,
    [],
  ).map((l) => ({ item_id: l.item_id, ...madeOf(l), quantity: l.count }));

  if (row.filling_template_id || fillLines.length > 0) {
    if (row.filling_template_id) {
      const { data: template } = await admin
        .from("bom_templates")
        .select("id, name")
        .eq("id", row.filling_template_id)
        .maybeSingle();
      fillingTemplateName = template?.name ?? null;

      if (fillLines.length === 0) {
        const { data: tplLines } = await admin
          .from("bom_template_lines")
          .select("item_id, quantity")
          .eq("template_id", row.filling_template_id);
        fillLines = (tplLines ?? []).map((l) => ({
          item_id: l.item_id as number,
          quantity: Number(l.quantity),
        }));
      }
    }
    fillIds.push(...placedItemIds(fillLines));

    const allIds = [
      ...new Set([
        ...fillIds,
        ...preferenceLines.map((l) => l.item_id),
        ...addonLines.map((l) => l.item_id),
      ]),
    ];
    const { data: items } = allIds.length
      ? await admin.from("items").select("id, name, subtype, size, category, price_family").in("id", allIds)
      : { data: [] as Array<{ id: number; name: string; subtype: string | null }> };
    const { data: prices } = allIds.length
      ? await admin.from("item_prices").select("item_id, msrp").in("item_id", allIds)
      : { data: [] as Array<{ item_id: number; msrp: number | null }> };
    const msrpByItem = new Map(
      (prices ?? [])
        .filter((p) => p.msrp != null)
        .map((p) => [p.item_id as number, Number(p.msrp)]),
    );
    const nameByItem = new Map(
      (items ?? []).map((i) => [i.id as number, itemLabel(i.name, i.subtype)]),
    );

    const itemById = new Map((items ?? []).map((i) => [i.id as number, i as { name: string; subtype: string | null; size?: string | null }]));
    fillingSummary = fillLines.map(
      (l) => `${madeOfLabel(neckNames(l, itemById), nameByItem.get(l.item_id) ?? `Item #${l.item_id}`)} ×${l.quantity}`,
    );

    const preferences = preferenceLines.map(
      (l) => `${l.category}: ${nameByItem.get(l.item_id) ?? `Item #${l.item_id}`}`,
    );
    const addons = addonLines.map((l) =>
      withDiscountLabel(
        `${nameByItem.get(l.item_id) ?? `Item #${l.item_id}`} ×${l.quantity}`,
        priceAddonLine({ ...l, msrp: msrpByItem.get(l.item_id) ?? null }).applied,
        (n) => `${row.currency ?? "SGD"} ${n.toFixed(2)}`,
      ),
    );

    let pricing: {
      subtotal: number;
      lineDiscounts: number;
      services: Array<{ label: string; amount: number }>;
      discount?: { code: string; amount: number };
      shipping: number;
      tax: number;
      total: number;
    } | null = null;

    if (row.final_amount != null || row.payment_intent_id != null) {
      const productType = row.product_type ?? "pillow";
      const composedKey =
        productType === "bolster"
          ? row.assigned_length && isBolsterLength(row.assigned_length)
            ? ({ productType: "bolster", length: row.assigned_length } as const)
            : null
          : row.assigned_size && row.assigned_tier
            ? ({
                productType: "pillow",
                size: row.assigned_size,
                tier: row.assigned_tier,
              } as const)
            : null;

      const composed = composedKey ? await loadComposedSellable(admin, composedKey) : null;
      if (composed?.ok) {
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
            ...placedChargeLines(
              fillLines.map((l) => ({ item_id: l.item_id, count: l.quantity })),
              new Map((items ?? []).map((i) => [i.id as number, i as { category?: string; name: string }])),
              msrpByItem,
            ),
          ],
        });
        const serviceLines = goods.ok
          ? await loadResultServiceLines(admin, {
              measured_by_type: row.measured_by_type ?? null,
              product_type: productType,
              assigned_tier: row.assigned_tier,
            }).catch((e) => {
              console.error("[results/status] service fees not usable", e);
              return null;
            })
          : null;
        if (goods.ok && serviceLines) {
          const services = sumServiceLines(serviceLines);
          const coupon = resultCouponPricing(row.coupon_terms, goods.net);
          const { shippingAmount, taxAmount } = await resultShippingAndTax(admin, row, {
            goods: goods.net,
            services,
            discount: coupon.discount,
            freeShipping: coupon.freeShipping,
          });
          const repriced = priceResult({
            goods: goods.subtotal,
            lineDiscounts: goods.lineDiscounts,
            services,
            shipping: shippingAmount,
            tax: taxAmount,
            discount: coupon.discount,
          });
          const quoted = quotedServiceLines(
            row.final_amount != null ? Number(row.final_amount) : null,
            repriced,
            serviceLines,
          );
          const priced =
            quoted.length === serviceLines.length
              ? repriced
              : priceResult({
                  goods: goods.subtotal,
                  lineDiscounts: goods.lineDiscounts,
                  services: sumServiceLines(quoted),
                  shipping: shippingAmount,
                  tax: taxAmount,
                  discount: coupon.discount,
                });
          pricing = {
            subtotal: priced.subtotal,
            lineDiscounts: priced.lineDiscounts,
            services: quoted.map((l) => ({ label: l.label, amount: l.msrp })),
            discount: discountRowOf(row.coupon_code, row.coupon_terms, priced.discount),
            shipping: priced.shipping,
            tax: priced.tax,
            total: priced.total,
          };
        }
      }
    }

    return {
      fillingTemplateName,
      fillingSummary,
      preferences,
      addons,
      pricing,
    };
  }

  return {
    fillingTemplateName: null,
    fillingSummary: [],
    preferences: preferenceLines.map((l) => `${l.category}: item #${l.item_id}`),
    addons: addonLines.map((l) => `item #${l.item_id} ×${l.quantity}`),
    pricing: null,
  };
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  const sessionId = url.searchParams.get("session_id");

  const admin = supabaseAdmin();
  const { data: row, error } = await admin
    .from("mp_config_responses")
    .select(`${PUBLIC_FIELDS}, access_token, customer_id, source, measured_by_type, coupon_code, coupon_terms, data`)
    .eq("id", id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const allowed = await authorizeResultAccess(row, token);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (sessionId && !row.payment_intent_id) {
    try {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.metadata?.result_id === id) {
        const attached = await attachHoldPaymentIntent(admin, session);
        if (attached.ok) {
          row.payment_intent_id = attached.paymentIntentId;
          await announceHoldAuthorised(admin, id, getSiteOrigin());
        }
      }
    } catch (e) {
      console.error("Failed to sync payment intent from session", e);
    }
  }

  const build = await buildPublicSummary(row);
  let paired: {
    role: "anchor" | "companion";
    partner: Record<string, unknown> & { build: Awaited<ReturnType<typeof buildPublicSummary>> };
  } | null = null;
  if (row.paired_build_id) {
    const anchorSide = row.paired_build_id === row.id;
    let partnerQuery = admin
      .from("mp_config_responses")
      .select(`${PUBLIC_FIELDS}, customer_id, measured_by_type, coupon_code, coupon_terms, data`);
    partnerQuery = anchorSide
      ? partnerQuery.eq("paired_build_id", row.id).neq("id", row.id)
      : partnerQuery.eq("id", row.paired_build_id);
    const { data: partners } = await partnerQuery;
    const partner = pickPartner(partners ?? [], row.id);
    if (partner) {
      const partnerPublic: Record<string, unknown> = { ...asTheCustomerSees(partner), customer_email: await resultEmailForCaller(partner) };
      delete partnerPublic.customer_id;
      delete partnerPublic.data;
      delete partnerPublic.shipping_address;
      delete partnerPublic.shipping_rate;
      delete partnerPublic.measured_by_type;
      delete partnerPublic.coupon_terms;
      paired = {
        role: anchorSide ? "anchor" : "companion",
        partner: { ...partnerPublic, build: await buildPublicSummary(partner) },
      };
    }
  }
  const needs_finish = needsCustomerFinish(row);
  const collect_at = collectLocationOf(row.shipping_address)?.name ?? null;
  const publicRow = { ...asTheCustomerSees(row), customer_email: await resultEmailForCaller(row) };
  delete (publicRow as { data?: unknown }).data;
  delete (publicRow as { access_token?: string }).access_token;
  delete (publicRow as { customer_id?: string }).customer_id;
  delete (publicRow as { shipping_address?: unknown }).shipping_address;
  delete (publicRow as { shipping_rate?: unknown }).shipping_rate;
  delete (publicRow as { source?: string | null }).source;
  delete (publicRow as { measured_by_type?: string | null }).measured_by_type;
  delete (publicRow as { coupon_terms?: unknown }).coupon_terms;
  const referenceImages = (await signedInWithResultEmail(row))
    ? await listConfigUploads(id).catch(() => []) // ponytail: tolerate empty/error
    : [];
  return NextResponse.json({
    result: { ...publicRow, needs_finish, collect_at, build, referenceImages, paired },
  });
}
