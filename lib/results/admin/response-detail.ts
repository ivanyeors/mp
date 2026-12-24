import {
  getDiscoverySourceCatalog,
  resolveDiscoverySourceLabel,
} from "@/lib/discovery-source";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import {
  bolsterAnswersOf,
  storedHeightCm,
  type BolsterAnswers,
  type PairedSummary,
} from "@/lib/results/admin/detail-pair";
import { addonDisplayRows, type AddonDisplayRow } from "@/lib/results/addon-display-rows";
import { pickPartner } from "@/lib/results/paired-build";
import { isMbolsterResult } from "@/lib/results/product-kind";
import { withoutLinkMarks } from "@/lib/results/owner";
import {
  inputsFromMpConfigData,
  recommendWithEngine,
  toPersistedRecommendationRecord,
} from "@/lib/rules-engine";
import { supabaseAdmin } from "@/lib/supabase/server";

type BomLineRow = {
  quantity: string | number;
  item: {
    id: number;
    category: string;
    name: string;
    size: string | null;
    subtype: string | null;
  } | null;
};

export interface LinkedOrderDetail {
  id: string;
  order_number: string | null;
  status: string | null;
  total: number | null;
  currency: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  needs_attention: boolean | null;
  amount_refunded: number | null;
}

export interface MpConfigResponseDetailPayload {
  ok: true;
  response: Record<string, unknown> & {
    id: string;
    discovery_source_label: string | null;
    recommendation_record: unknown;
  };
  order_number: string | null;
  order: LinkedOrderDetail | null;
  suggestion: {
    recommended: { size: string; tier: string };
    product: { id: number; size: string; tier: "basic" | "premium" } | null;
    bom: BomLineRow[];
    reasons: string[];
    graph_version_id: unknown;
    recommendation_record: unknown;
  } | null;
  suggestion_missing: string[];
  bolster: BolsterAnswers | null;
  paired: PairedSummary | null;
  addons: AddonDisplayRow[];
}

export interface OwnerResultPayload {
  ok: true;
  response: {
    id: string;
    data: unknown;
    is_final: unknown;
  };
  suggestion: {
    recommended: { size: string; tier: string };
    product: { id: number; size: string; tier: "basic" | "premium" } | null;
  } | null;
}

export function toOwnerResultPayload(
  full: MpConfigResponseDetailPayload,
): OwnerResultPayload {
  return {
    ok: true,
    response: {
      id: full.response.id,
      data: withoutLinkMarks(full.response.data),
      is_final: full.response.is_final,
    },
    suggestion: full.suggestion
      ? {
          recommended: full.suggestion.recommended,
          product: full.suggestion.product,
        }
      : null,
  };
}

export type MpConfigResponseDetailResult =
  | { status: 200; body: MpConfigResponseDetailPayload }
  | { status: 404 | 500; body: { error: string } };

export async function loadMpConfigResponseDetail(
  id: string,
): Promise<MpConfigResponseDetailResult> {
  const admin = supabaseAdmin();
  const { data: responseRow, error: rErr } = await admin
    .from("mp_config_responses")
    .select(
      "id,data,is_final,measured_by_type,measured_by_staff_id,source,order_id,order_item_id,created_at,updated_at,status,product_type,suggested_size,suggested_tier,suggested_length,assigned_size,assigned_tier,assigned_length,filling_template_id,preference_lines,addon_lines,shipping_method,authorized_amount,final_amount,currency,payment_intent_id,topup_payment_intent_id,topup_paid_at,assigned_at,customer_id,customer_email,customer_phone,discovery_source,discovery_source_other,is_pre_order,recommendation_record,filling_fingerprint,paired_build_id,coupon_code,attribution_source",
    )
    .eq("id", id)
    .maybeSingle();

  if (rErr) return { status: 500, body: { error: rErr.message } };
  if (!responseRow) return { status: 404, body: { error: "Not found" } };

  const catalog = await getDiscoverySourceCatalog();
  const discovery_source_label = resolveDiscoverySourceLabel(
    catalog,
    responseRow.discovery_source,
    DEFAULT_LOCALE,
  );

  let orderNumber: string | null = null;
  let order: LinkedOrderDetail | null = null;
  if (responseRow.order_id) {
    const { data: orderRow } = await admin
      .from("orders")
      .select(
        "id, order_number, status, total, currency, paid_at, shipped_at, delivered_at, tracking_number, tracking_url, needs_attention, amount_refunded",
      )
      .eq("id", responseRow.order_id)
      .maybeSingle();
    orderNumber = orderRow?.order_number ?? null;
    order = orderRow
      ? {
          id: orderRow.id,
          order_number: orderRow.order_number ?? null,
          status: orderRow.status ?? null,
          total: orderRow.total != null ? Number(orderRow.total) : null,
          currency: orderRow.currency ?? null,
          paid_at: orderRow.paid_at ?? null,
          shipped_at: orderRow.shipped_at ?? null,
          delivered_at: orderRow.delivered_at ?? null,
          tracking_number: orderRow.tracking_number ?? null,
          tracking_url: orderRow.tracking_url ?? null,
          needs_attention: orderRow.needs_attention ?? null,
          amount_refunded:
            orderRow.amount_refunded != null ? Number(orderRow.amount_refunded) : null,
        }
      : null;
  }

  const [paired, addons] = await Promise.all([
    loadPairedSummary(admin, responseRow),
    loadAddonRows(admin, responseRow.addon_lines, responseRow.currency),
  ]);
  const paired_result_id = paired?.id ?? null;

  if (isMbolsterResult(responseRow)) {
    return {
      status: 200,
      body: {
        ok: true,
        response: {
          ...responseRow,
          paired_result_id,
          discovery_source_label,
          recommendation_record: responseRow.recommendation_record ?? null,
        },
        order_number: orderNumber,
        order,
        suggestion: null,
        suggestion_missing: [],
        bolster: bolsterAnswersOf(responseRow),
        paired,
        addons,
      },
    };
  }

  const data = (responseRow.data ?? {}) as Record<string, unknown>;
  const engineResult = await recommendWithEngine("premium-mpillow", inputsFromMpConfigData(data));

  if ("error" in engineResult) {
    return {
      status: 200,
      body: {
        ok: true,
        response: {
          ...responseRow,
          paired_result_id,
          discovery_source_label,
          recommendation_record: responseRow.recommendation_record ?? null,
        },
        order_number: orderNumber,
        order,
        suggestion: null,
        suggestion_missing: engineResult.missing ?? [],
        bolster: null,
        paired,
        addons,
      },
    };
  }

  const size = String(engineResult.size ?? "M");
  const tier = engineResult.soldTier ?? "premium";
  const reasons: string[] = [
    `Rules Engine ${engineResult.usedLegacyBootstrap ? "(legacy bootstrap)" : `graph ${engineResult.graphVersionId}`}`,
    `Shoulder → size ${size}`,
    `Premium flow → tier ${tier}`,
  ];
  if (engineResult.tierSuggestion && engineResult.tierSuggestion !== tier) {
    reasons.push(`Advisory tier suggestion: ${engineResult.tierSuggestion}`);
  }

  if (!responseRow.recommendation_record) {
    await admin
      .from("mp_config_responses")
      .update({ recommendation_record: toPersistedRecommendationRecord(engineResult) })
      .eq("id", id);
  }

  const tryFindProduct = async (productTier: "basic" | "premium") => {
    return await admin
      .from("pillow_products")
      .select("id,size,kind,is_active")
      .eq("size", size)
      .eq("kind", productTier)
      .eq("is_active", true)
      .maybeSingle();
  };

  const { data: productPreferred, error: pErr1 } = await tryFindProduct(tier);
  if (pErr1) return { status: 500, body: { error: pErr1.message } };

  let product = productPreferred as { id: number; size: string; kind: "basic" | "premium" } | null;
  if (!product && tier === "premium") {
    const { data: fallback, error: pErr2 } = await tryFindProduct("basic");
    if (pErr2) return { status: 500, body: { error: pErr2.message } };
    if (fallback) {
      product = fallback as { id: number; size: string; kind: "basic" | "premium" };
      reasons.push("Preferred premium product not available; fell back to basic for this size");
    }
  }

  let bomLines: BomLineRow[] = [];
  if (product?.id) {
    const { data: lines, error: bErr } = await admin
      .from("bom_lines")
      .select("quantity,item:items(id,category,name,size,subtype)")
      .eq("product_id", product.id);
    if (bErr) return { status: 500, body: { error: bErr.message } };
    bomLines = (lines ?? []) as unknown as BomLineRow[];
  }

  return {
    status: 200,
    body: {
      ok: true,
      response: {
        ...responseRow,
        paired_result_id,
        discovery_source_label,
        recommendation_record:
          responseRow.recommendation_record ?? toPersistedRecommendationRecord(engineResult),
      },
      order_number: orderNumber,
      order,
      suggestion: {
        recommended: {
          size,
          tier,
        },
        product: product
          ? { id: product.id, size: product.size, tier: product.kind }
          : null,
        bom: bomLines,
        reasons,
        graph_version_id: engineResult.graphVersionId,
        recommendation_record: toPersistedRecommendationRecord(engineResult),
      },
      suggestion_missing: [],
      bolster: null,
      paired,
      addons,
    },
  };
}

type Admin = ReturnType<typeof supabaseAdmin>;

async function loadAddonRows(admin: Admin, stored: unknown, currency: string | null | undefined): Promise<AddonDisplayRow[]> {
  const ids = addonDisplayRows(stored, []).map((r) => r.item_id);
  if (!ids.length) return [];
  const { data, error } = await admin.from("items").select("id, name, item_prices(msrp)").in("id", ids);
  if (error) console.error("[result-detail] add-on Items not loaded:", error.message);
  return addonDisplayRows(
    stored,
    (data ?? []).map((i) => ({
      id: i.id as number,
      name: i.name as string | null,
      msrp: (Array.isArray(i.item_prices) ? i.item_prices[0] : i.item_prices)?.msrp ?? null,
    })),
    currency ?? undefined,
  );
}

async function loadPairedSummary(
  admin: Admin,
  row: { id: string; paired_build_id?: string | null },
): Promise<PairedSummary | null> {
  if (!row.paired_build_id) return null;
  if (row.paired_build_id === row.id) {
    const { data: companions } = await admin
      .from("mp_config_responses")
      .select("id,status,data,suggested_length,assigned_length,preference_lines,filling_template_id")
      .eq("paired_build_id", row.id)
      .neq("id", row.id);
    const companion = pickPartner(companions ?? [], row.id);
    return companion ? await mbolsterSummary(admin, companion) : null;
  }
  const { data: anchor } = await admin
    .from("mp_config_responses")
    .select("id,status,data,suggested_size,suggested_tier,assigned_size,assigned_tier")
    .eq("id", row.paired_build_id)
    .maybeSingle();
  if (!anchor) return null;
  return {
    role: "anchor",
    id: anchor.id,
    status: anchor.status ?? null,
    tier: anchor.assigned_tier ?? anchor.suggested_tier ?? null,
    size: anchor.assigned_size ?? anchor.suggested_size ?? null,
    answers: (anchor.data ?? {}) as Record<string, unknown>,
  };
}

async function mbolsterSummary(
  admin: Admin,
  companion: {
    id: string;
    status: string | null;
    data: unknown;
    suggested_length: string | null;
    assigned_length: string | null;
    preference_lines: unknown;
    filling_template_id: number | null;
  },
): Promise<PairedSummary> {
  const lines = Array.isArray(companion.preference_lines)
    ? (companion.preference_lines as Array<{ item_id?: unknown; category?: unknown }>)
    : [];
  const caseId = lines.find((l) => l.category === "case")?.item_id;
  const [caseRes, templateRes, piecesRes] = await Promise.all([
    caseId != null
      ? admin.from("items").select("name").eq("id", Number(caseId)).maybeSingle()
      : Promise.resolve({ data: null }),
    companion.filling_template_id != null
      ? admin.from("bom_templates").select("name").eq("id", companion.filling_template_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from("result_bolster_filling_placements").select("slot").eq("result_id", companion.id),
  ]);
  return {
    role: "companion",
    id: companion.id,
    status: companion.status ?? null,
    height_cm: storedHeightCm(companion.data),
    length: companion.assigned_length ?? companion.suggested_length ?? null,
    length_assigned: companion.assigned_length != null,
    case_name: (caseRes.data as { name?: string } | null)?.name ?? null,
    filling_template: (templateRes.data as { name?: string } | null)?.name ?? null,
    pieces: Array.isArray(piecesRes.data) ? piecesRes.data.length : 0,
  };
}
