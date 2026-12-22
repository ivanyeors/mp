import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import {
  BOLSTER_LENGTHS,
  PILLOW_SIZES,
  STAFF_EXTRA_CATEGORIES,
  staffExtraAddons,
  suggestAddons,
  type AddonProductType,
} from "@/lib/results/addons";
import { resolveAddonImageUrls, type AddonMediaAsset } from "@/lib/results/addon-images";
import { getAdminContext } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { soldOnItsOwn } from "@/lib/ecommerce/sold-on-its-own";
import { familyKey } from "@/lib/ecommerce/inventory-families";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const productTypeParam = url.searchParams.get("productType")?.trim().toLowerCase();
  const productType: AddonProductType =
    productTypeParam === "bolster" ? "bolster" : "pillow";

  const sizeKeyRaw =
    url.searchParams.get("size")?.trim() ||
    url.searchParams.get("length")?.trim() ||
    null;

  let sizeKey = sizeKeyRaw;
  if (productType === "pillow" && sizeKey) {
    const upper = sizeKey.toUpperCase();
    sizeKey = (PILLOW_SIZES as readonly string[]).includes(upper) ? upper : sizeKey;
  }
  if (productType === "bolster" && sizeKey) {
    const lower = sizeKey.toLowerCase();
    sizeKey = (BOLSTER_LENGTHS as readonly string[]).includes(lower) ? lower : sizeKey;
  }

  const staffCtx = await getAdminContext();
  const forStaff = Boolean(staffCtx && hasPermission(staffCtx, "results-edit"));

  const admin = supabaseAdmin();
  const { data: items, error } = await admin
    .from("items")
    .select("id, name, category, size, subtype, alteration_of_item_id, primary_media_asset_id")
    .eq("is_active", true)
    .in("category", forStaff ? ["accessories", ...STAFF_EXTRA_CATEGORIES] : ["accessories"])
    .is("alteration_of_item_id", null);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const allRows = (items ?? []).map((i) => ({
    category: String(i.category),
    id: i.id as number,
    name: String(i.name),
    size: (i.size as string | null) ?? null,
    subtype: (i.subtype as string | null) ?? null,
  }));

  const rows = allRows.filter((r) => r.category === "accessories" && soldOnItsOwn(r));
  const ids = allRows.map((r) => r.id);
  if (ids.length === 0) {
    return NextResponse.json({ addons: [], productType, sizeKey });
  }

  const mediaRefs = (items ?? []).map((i) => ({
    id: i.id as number,
    primary_media_asset_id: (i.primary_media_asset_id as string | null) ?? null,
    family: familyKey(String(i.category), String(i.name)),
  }));
  const assetIds = [
    ...new Set(
      mediaRefs.map((r) => r.primary_media_asset_id).filter((v): v is string => Boolean(v)),
    ),
  ];

  const [pricesResult, assetsResult] = await Promise.all([
    admin.from("item_prices").select("item_id, msrp, currency").in("item_id", ids),
    assetIds.length > 0
      ? admin.from("media_assets").select("id, kind, hosted_url").in("id", assetIds)
      : Promise.resolve({ data: [] as AddonMediaAsset[] }),
  ]);

  const msrpByItem = new Map<number, { msrp: number; currency: string }>();
  for (const p of pricesResult.data ?? []) {
    if (p.msrp == null) continue;
    msrpByItem.set(p.item_id as number, {
      msrp: Number(p.msrp),
      currency: (p.currency as string) ?? "SGD",
    });
  }

  const suggested = suggestAddons(rows, msrpByItem, { productType, sizeKey });

  const imageByItem = resolveAddonImageUrls(
    mediaRefs,
    (assetsResult.data ?? []) as AddonMediaAsset[],
  );

  const offered = forStaff
    ? [...suggested, ...staffExtraAddons(allRows, msrpByItem, { productType, sizeKey })]
    : suggested;
  const addons = offered.map((a) => ({
    ...a,
    image_url: imageByItem.get(a.item_id) ?? null,
  }));
  return NextResponse.json({ addons, productType, sizeKey });
}
