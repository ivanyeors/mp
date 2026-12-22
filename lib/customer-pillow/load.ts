import type { SupabaseClient } from "@supabase/supabase-js";

import { PILLOW_TEMPLATE_KEYS } from "@/lib/filling-templates/keys";
import { loadTemplateKeys } from "@/lib/filling-templates/membership";
import { fittingLabel, type FittingAnswersView } from "@/lib/fitting-import/view";
import { loadPlacedItems, loadXrayOverrides } from "@/lib/results/admin/filling-mix";
import { recipeRowsAsSuggestions, type PillowDraftRow, type PillowPlacementRow } from "@/lib/spatial-fillings/core";
import {
  boughtPillows,
  pillowOwnership,
  placementRows,
  type BoughtPillow,
  type PillowOrderItem,
  type PillowPurchaseLine,
} from "./bought";
import { fittingTypeCode, matchFittingTemplate, pillowSizeKey, type MatchableTemplate } from "./match";
import { pillowForOf } from "./pillow-for";
import { pillowsByPerson, type PillowAudience, type Sleeper, type UnitAnswer } from "./people";
import type { CustomerPillowView, PillowsOnRecord } from "./view";

type LinkRow = {
  sleeper_id: string | null;
  pillow_size: string;
  filling_template_id: number | string | null;
  filling_placements: unknown;
  linked_by_user_id: string | null;
  linked_by_profile_id: string | null;
  linked_at: string;
};

export type PillowFittingAnswers = Pick<FittingAnswersView, "id" | "fittedAt" | "recommendedSize" | "configurationType" | "profileSide">;
type Fitting = PillowFittingAnswers;

export function pillowFitting<F extends Fitting>(fittings: readonly F[]): F | null {
  return fittings.find((f) => fittingTypeCode(f.configurationType) !== null) ?? fittings[0] ?? null;
}

async function loadPillowTemplates(
  admin: SupabaseClient,
): Promise<{ ok: true; templates: MatchableTemplate[] } | { ok: false; error: string }> {
  const { data, error } = await admin
    .from("bom_templates")
    .select("id, name, key")
    .eq("role", "filling")
    .eq("kind", "pillow")
    .eq("is_active", true)
    .order("name");
  if (error) return { ok: false, error: error.message };
  const rows = (data ?? []) as { id: number | string; name: string; key: string | null }[];
  const keys = await loadTemplateKeys(admin, rows.map((r) => Number(r.id)));
  if (!keys.ok) return keys;
  return {
    ok: true,
    templates: rows.map((r) => {
      const id = Number(r.id);
      const members = keys.byId.get(id) ?? (r.key ? [r.key] : []);
      return { id, name: r.name, keys: PILLOW_TEMPLATE_KEYS.filter((k) => members.includes(k)) };
    }),
  };
}

async function linkedByName(admin: SupabaseClient, link: LinkRow): Promise<string | null> {
  if (link.linked_by_profile_id) {
    const { data } = await admin.from("mp_staff").select("name").eq("id", link.linked_by_profile_id).maybeSingle();
    if (data?.name) return String(data.name);
  }
  if (link.linked_by_user_id) {
    const { data } = await admin.from("admin_users").select("email").eq("auth_user_id", link.linked_by_user_id).maybeSingle();
    if (data?.email) return String(data.email);
  }
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadBoughtPillows(
  admin: SupabaseClient,
  customerId: string,
): Promise<
  | { ok: true; bought: BoughtPillow[]; answers: UnitAnswer[]; forOthers: Set<string>; orderNumbers: Map<string, string> }
  | { ok: false; error: string }
> {
  const { data, error } = await admin
    .from("customer_purchase_lines")
    .select("order_id, order_item_id, paid_at, size")
    .eq("customer_id", customerId)
    .eq("product_type", "pillow");
  if (error) return { ok: false, error: error.message };
  const lines = (data ?? []) as PillowPurchaseLine[];
  if (!lines.length) return { ok: true, bought: [], answers: [], forOthers: new Set(), orderNumbers: new Map() };
  const itemIds = [...new Set(lines.map((l) => l.order_item_id))];
  const [itemsRes, ordersRes, answersRes] = await Promise.all([
    admin.from("order_items").select("id, quantity, returned_quantity, customization_snapshot").in("id", itemIds),
    admin
      .from("orders")
      .select("id, order_number")
      .in("id", [...new Set(lines.map((l) => l.order_id))]),
    admin.from("order_item_sleepers").select("order_item_id, unit, sleeper_id, removed_at").in("order_item_id", itemIds),
  ]);
  if (itemsRes.error) return { ok: false, error: itemsRes.error.message };
  if (ordersRes.error) return { ok: false, error: ordersRes.error.message };
  if (answersRes.error) return { ok: false, error: answersRes.error.message };
  const orderNumbers = new Map(
    ((ordersRes.data ?? []) as { id: string; order_number: string | null }[]).flatMap((o) =>
      o.order_number ? [[String(o.id), String(o.order_number)] as const] : [],
    ),
  );
  const answers = (
    (answersRes.data ?? []) as { order_item_id: string; unit: number | string; sleeper_id: string | null; removed_at: string | null }[]
  ).map((a) => ({
    orderItemId: String(a.order_item_id),
    unit: Number(a.unit),
    sleeperId: a.sleeper_id === null ? null : String(a.sleeper_id),
    removedAt: a.removed_at ?? null,
  }));
  const bought = boughtPillows(lines, (itemsRes.data ?? []) as PillowOrderItem[]);
  const resultIds = [...new Set(bought.flatMap((b) => (b.resultId && UUID.test(b.resultId) ? [b.resultId] : [])))];
  if (!resultIds.length) return { ok: true, bought, answers, forOthers: new Set(), orderNumbers };
  const resultsRes = await admin.from("mp_config_responses").select("id, data").in("id", resultIds);
  if (resultsRes.error) return { ok: false, error: resultsRes.error.message };
  const forOthers = new Set(
    ((resultsRes.data ?? []) as { id: string; data: unknown }[])
      .filter((r) => pillowForOf(r.data) === "other")
      .map((r) => String(r.id)),
  );
  return { ok: true, bought, answers, forOthers, orderNumbers };
}

type Shared = {
  templates: MatchableTemplate[];
  colorOverrides: CustomerPillowView["colorOverrides"];
  dimensionOverrides: CustomerPillowView["dimensionOverrides"];
  orderNumbers: Map<string, string>;
  shopifyOrders: number | null;
};

async function pillowOnRecord(
  admin: SupabaseClient,
  shared: Shared,
  person: { sleeper: Sleeper | null; bought: BoughtPillow[]; link: LinkRow | null; fittings: Fitting[] },
): Promise<{ ok: true; pillow: CustomerPillowView } | { ok: false; error: string }> {
  const { link, fittings } = person;
  const readjusted = link !== null && link.filling_placements !== null && link.filling_placements !== undefined;

  const fitting = pillowFitting(fittings);
  const match = fitting ? matchFittingTemplate(fitting, shared.templates) : null;
  const built = person.bought.find((b) => b.placements.length > 0) ?? null;
  const ownership = pillowOwnership({
    boughtHere: person.bought.length > 0,
    linked: link !== null,
    shopifyOrders: shared.shopifyOrders,
    fittings: fittings.length,
  });

  let source: CustomerPillowView["source"] = "none";
  let size: CustomerPillowView["size"] = null;
  let template: MatchableTemplate | null = null;
  let placements: PillowPlacementRow[] = [];
  if (link) {
    source = "linked";
    size = pillowSizeKey(link.pillow_size);
    const linkedId = link.filling_template_id === null ? null : Number(link.filling_template_id);
    template = linkedId === null ? null : (shared.templates.find((t) => t.id === linkedId) ?? null);
    if (linkedId !== null && !template) {
      const { data } = await admin.from("bom_templates").select("id, name, key").eq("id", linkedId).maybeSingle();
      if (data) template = { id: Number(data.id), name: String(data.name), keys: data.key ? [String(data.key)] : [] };
    }
    if (readjusted) placements = placementRows(link.filling_placements);
  } else if (built) {
    source = "order";
    size = built.size;
    placements = built.placements;
    const now = built.templateId === null ? undefined : shared.templates.find((t) => t.id === built.templateId);
    if (built.templateId !== null) {
      template = { id: built.templateId, name: built.templateName ?? now?.name ?? `Template #${built.templateId}`, keys: now?.keys ?? [] };
    }
  } else if (match && (match.template || match.size)) {
    source = "fitting";
    size = match.size;
    template = match.template;
  }

  const fromRecipe = template !== null && source !== "order" && !readjusted;
  if (template && fromRecipe) {
    const { data, error } = await admin
      .from("filling_template_placements")
      .select("section, sub_section, slot, item_id, row_index, insert_order, offset_x_mm, offset_y_mm, made_of_item_id")
      .eq("template_id", template.id)
      .order("slot");
    if (error) return { ok: false, error: error.message };
    placements = (data ?? []) as unknown as PillowPlacementRow[];
  }
  const items = await loadPlacedItems(admin, placements);
  if (!items.ok) return items;
  const shown: PillowDraftRow[] = fromRecipe ? recipeRowsAsSuggestions(placements) : placements;

  return {
    ok: true,
    pillow: {
      sleeper: person.sleeper,
      source,
      size,
      template,
      link: link ? { linkedAt: link.linked_at, linkedBy: await linkedByName(admin, link), readjusted } : null,
      order: built
        ? {
            orderId: built.orderId,
            orderNumber: shared.orderNumbers.get(built.orderId) ?? null,
            paidAt: built.paidAt,
            size: built.size,
            templateName: built.templateName,
          }
        : null,
      fitting: fitting ? { id: fitting.id, fittedAt: fitting.fittedAt, label: fittingLabel(fitting) } : null,
      match,
      placements: shown,
      items: items.items,
      colorOverrides: shared.colorOverrides,
      dimensionOverrides: shared.dimensionOverrides,
      templates: shared.templates,
      ownership,
      onProfile: ownership !== null && source !== "none" && placements.length > 0,
    },
  };
}

export async function loadCustomerPillow(
  admin: SupabaseClient,
  customerId: string,
  fittings: readonly Fitting[],
  audience: PillowAudience,
): Promise<{ ok: true; pillows: PillowsOnRecord } | { ok: false; error: string }> {
  const [linksRes, sleepersRes, fittingSleepersRes, tpl, overrides, bought, migratedRes] = await Promise.all([
    admin
      .from("customer_pillows")
      .select("sleeper_id, pillow_size, filling_template_id, filling_placements, linked_by_user_id, linked_by_profile_id, linked_at")
      .eq("customer_id", customerId),
    admin.from("customer_sleepers").select("id, name, created_at").eq("customer_id", customerId).order("created_at"),
    admin.from("customer_fittings").select("id, sleeper_id").eq("customer_id", customerId),
    loadPillowTemplates(admin),
    loadXrayOverrides(admin),
    loadBoughtPillows(admin, customerId),
    admin.from("migrated_customers").select("shopify_orders_count").eq("customer_id", customerId).maybeSingle(),
  ]);
  if (linksRes.error) return { ok: false, error: linksRes.error.message };
  if (sleepersRes.error) return { ok: false, error: sleepersRes.error.message };
  if (fittingSleepersRes.error) return { ok: false, error: fittingSleepersRes.error.message };
  if (!tpl.ok) return tpl;
  if (!overrides.ok) return overrides;
  if (!bought.ok) return bought;
  if (migratedRes.error) return { ok: false, error: migratedRes.error.message };

  const people = pillowsByPerson({
    audience,
    sleepers: ((sleepersRes.data ?? []) as { id: string; name: string }[]).map((s) => ({ id: String(s.id), name: String(s.name) })),
    bought: bought.bought,
    answers: bought.answers,
    forOthers: bought.forOthers,
    links: (linksRes.data ?? []) as LinkRow[],
    fittings,
    fittingSleepers: new Map(
      ((fittingSleepersRes.data ?? []) as { id: string; sleeper_id: string | null }[]).map((f) => [String(f.id), f.sleeper_id ?? null]),
    ),
  });
  const shared: Shared = {
    templates: tpl.templates,
    colorOverrides: overrides.colorOverrides,
    dimensionOverrides: overrides.dimensionOverrides,
    orderNumbers: bought.orderNumbers,
    shopifyOrders: migratedRes.data ? Number(migratedRes.data.shopify_orders_count ?? 0) : null,
  };
  const pillows: CustomerPillowView[] = [];
  for (const read of await Promise.all(people.map((p) => pillowOnRecord(admin, shared, p)))) {
    if (!read.ok) return read;
    pillows.push(read.pillow);
  }
  const [buyer, ...others] = pillows;
  return buyer ? { ok: true, pillows: [buyer, ...others] } : { ok: false, error: "No pillow on record for the buyer." };
}
