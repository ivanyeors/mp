import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { loadTemplateKeys } from "@/lib/filling-templates/membership";
import type { RetiredItem } from "@/lib/costings/build-costs";
import { toCents } from "@/lib/ecommerce/inventory-families";
import { derivePackList } from "@/lib/spatial-fillings";
import { placedItemIds } from "@/lib/spatial-fillings/core";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE = 1000;

type PlacementRow = { template_id: number; item_id: number; made_of_item_id?: number | null };

async function readPlacements(
  admin: ReturnType<typeof supabaseAdmin>,
  table: "filling_template_placements" | "bolster_template_placements",
  templateIds: number[],
): Promise<PlacementRow[]> {
  if (templateIds.length === 0) return [];
  const rows: PlacementRow[] = [];
  const bolster = table === "bolster_template_placements";
  for (let from = 0; ; from += PAGE) {
    let query = admin
      .from(table)
      .select(bolster ? "template_id,slot,item_id" : "template_id,item_id,made_of_item_id")
      .in("template_id", templateIds)
      .order("template_id")
      .order("item_id");
    if (!bolster) query = query.order("section").order("sub_section");
    const { data, error } = await query.order("slot").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as unknown as PlacementRow[]));
    if (!data || data.length < PAGE) return rows;
  }
}

type Pricing = { cost_price: string | number | null; msrp: string | number | null };
type RetiredRow = Omit<RetiredItem, "costCents" | "msrpCents"> & { pricing: Pricing | Pricing[] | null };

async function readRetired(admin: ReturnType<typeof supabaseAdmin>, itemIds: number[]): Promise<RetiredItem[]> {
  if (itemIds.length === 0) return [];
  const { data, error } = await admin
    .from("items")
    .select("id,category,name,size,subtype,pricing:item_prices!left(cost_price,msrp)")
    .in("id", itemIds)
    .eq("is_active", false);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as RetiredRow[]).map(({ id, category, name, size, subtype, pricing }) => {
    const price = Array.isArray(pricing) ? pricing[0] : pricing;
    return {
      id: Number(id),
      category,
      name,
      size,
      subtype,
      costCents: toCents(price?.cost_price),
      msrpCents: toCents(price?.msrp),
    };
  });
}

export async function GET() {
  const denied = await requireAdmin("costings");
  if (denied) return denied;

  const admin = supabaseAdmin();
  try {
    const { data: templateRows, error: templateError } = await admin
      .from("bom_templates")
      .select("id,kind,name")
      .eq("role", "filling")
      .eq("is_active", true)
      .order("name");
    if (templateError) throw new Error(templateError.message);
    const templates = (templateRows ?? []) as Array<{ id: number; kind: string; name: string }>;
    const ids = templates.map((t) => Number(t.id));
    const idsOf = (kind: string) => templates.filter((t) => t.kind === kind).map((t) => Number(t.id));

    const [keys, lines, pillowPlacements, bolsterPlacements] = await Promise.all([
      loadTemplateKeys(admin, ids),
      ids.length
        ? admin.from("bom_template_lines").select("template_id,item_id,quantity").in("template_id", ids)
        : Promise.resolve({ data: [], error: null }),
      readPlacements(admin, "filling_template_placements", idsOf("pillow")),
      readPlacements(admin, "bolster_template_placements", idsOf("bolster")),
    ]);
    if (!keys.ok) throw new Error(keys.error);
    if (lines.error) throw new Error(lines.error.message);

    const linesById = new Map<number, Array<{ item_id: number; quantity: number }>>();
    for (const l of (lines.data ?? []) as Array<{ template_id: number; item_id: number; quantity: number | string }>) {
      const id = Number(l.template_id);
      linesById.set(id, [...(linesById.get(id) ?? []), { item_id: Number(l.item_id), quantity: Number(l.quantity) }]);
    }
    const placementsById = new Map<number, PlacementRow[]>();
    for (const p of [...pillowPlacements, ...bolsterPlacements]) {
      const id = Number(p.template_id);
      placementsById.set(id, [...(placementsById.get(id) ?? []), p]);
    }

    const packs = new Map(ids.map((id) => [id, derivePackList(placementsById.get(id) ?? [], linesById.get(id) ?? [])]));
    const retiredItems = await readRetired(admin, placedItemIds([...packs.values()].flat()));

    return NextResponse.json({
      ok: true,
      retiredItems,
      templates: templates.map((t) => {
        const id = Number(t.id);
        return {
          id,
          kind: t.kind,
          name: t.name,
          keys: keys.byId.get(id) ?? [],
          pack: (packs.get(id) ?? []).map((l) => ({
            itemId: l.item_id,
            ...(l.made_of_item_id == null ? {} : { madeOfItemId: l.made_of_item_id }),
            count: l.count,
          })),
        };
      }),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Couldn't load Filling Templates." },
      { status: 500 },
    );
  }
}
