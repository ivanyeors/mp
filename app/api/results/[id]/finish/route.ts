import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireResultAccess } from "@/lib/results/access";
import { ASSIGNED_BUILD_COLUMNS, loadAssignedBuild } from "@/lib/results/assigned-build";
import { needsCustomerFinish } from "@/lib/results/needs-customer-finish";
import { currentStaff, recordResultWork } from "@/lib/results/staff-work-record";
import { quoteResultShipping, resultParcelTypes } from "@/lib/results/shipping";
import { addonLineError, addonLinesAtCustomerFinish } from "@/lib/results/addons";
import { addonLinesToSave, type AddonLine } from "@/lib/results/addon-discounts";
import { AddonLineSchema, PreferenceLineSchema } from "@/lib/results/finish-schemas";
import { ShippingAddressInputSchema, resolveShippingAddress } from "@/lib/shipping/self-collect";
import {
  itemMatchesPreferenceRole,
} from "@/lib/shop/customization-inventory";
import { preferenceCategoryAllowed } from "@/lib/configurator/preference-policy";
import type { ShippingMethod } from "@/lib/types/ecommerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FinishSchema = z.object({
  token: z.string().uuid().nullish(),
  preferenceLines: z.array(PreferenceLineSchema).min(1),
  addonLines: z.array(AddonLineSchema).default([]),
  shippingMethodId: z.string().uuid(),
  shippingAddress: ShippingAddressInputSchema,
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = FinishSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const input = parsed.data;
  const admin = supabaseAdmin();

  const { data: row, error: loadErr } = await admin
    .from("mp_config_responses")
    .select(
      `${ASSIGNED_BUILD_COLUMNS}, status, source, access_token, customer_id, customer_email, order_id`,
    )
    .eq("id", id)
    .maybeSingle();
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const access = await requireResultAccess(row, input.token ?? null, {
    staffPermissions: ["results-edit"],
  });
  if (!access.ok) return access.response;

  if (row.status !== "assigned" || !needsCustomerFinish(row)) {
    return NextResponse.json(
      { error: "This build has already been finished" },
      { status: 409 },
    );
  }

  const productType = (row.product_type as "pillow" | "bolster" | null) ?? "pillow";
  for (const line of input.preferenceLines) {
    if (!preferenceCategoryAllowed(productType, line.category)) {
      return NextResponse.json({ error: `Invalid preference ${line.category}` }, { status: 400 });
    }
  }

  const storedAddonLines = (row.addon_lines ?? []) as AddonLine[];
  const itemIds = [
    ...new Set([
      ...input.preferenceLines.map((l) => l.item_id),
      ...input.addonLines.map((l) => l.item_id),
      ...storedAddonLines.map((l) => l.item_id),
    ]),
  ];
  const [{ data: items }, { data: prices, error: pricesErr }, { data: shippingRow }] = await Promise.all([
    admin.from("items").select("id, category, name").in("id", itemIds),
    admin.from("item_prices").select("item_id, msrp").in("item_id", itemIds),
    admin
      .from("shipping_methods")
      .select("*")
      .eq("id", input.shippingMethodId)
      .eq("is_active", true)
      .maybeSingle(),
  ]);
  if (pricesErr) return NextResponse.json({ error: pricesErr.message }, { status: 500 });
  if (!shippingRow) {
    return NextResponse.json({ error: "Invalid shipping method" }, { status: 400 });
  }
  const shippingAddress = await resolveShippingAddress(admin, shippingRow, input.shippingAddress);
  if (!shippingAddress.ok) {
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
    const error = addonLineError(line.item_id, itemById.get(line.item_id), { staff: false });
    if (error) return NextResponse.json({ error }, { status: 400 });
  }

  const kept = addonLinesToSave({
    sent: input.addonLines,
    stored: storedAddonLines,
    staff: false,
    msrpByItem: new Map((prices ?? []).flatMap((p) => (p.msrp == null ? [] : [[p.item_id as number, Number(p.msrp)]]))),
    nameByItem: new Map(),
  });
  if (!kept.ok) return NextResponse.json({ error: kept.error }, { status: 400 });

  const quoted = await quoteResultShipping(admin, {
    method: shippingRow as ShippingMethod,
    parcelTypes: resultParcelTypes(row),
    destination: shippingAddress.address,
  });
  if (!quoted.ok) return NextResponse.json({ error: quoted.error }, { status: 400 });

  const finished = {
    preference_lines: input.preferenceLines.map((l) => ({
      item_id: l.item_id,
      quantity: l.quantity,
      category: l.category,
    })),
    addon_lines: addonLinesAtCustomerFinish(storedAddonLines, kept.lines, categoryById),
    shipping_method: shippingRow.slug as string,
    shipping_address: shippingAddress.address,
    shipping_rate: quoted.rate,
  };

  const build = await loadAssignedBuild(admin, { ...row, ...finished });
  if (!build.ok) return NextResponse.json({ error: build.error }, { status: 400 });
  if (build.shortages.length > 0) {
    const detail = build.shortages
      .map((s) => `${s.name}: need ${s.needed}, have ${s.available}`)
      .join("; ");
    return NextResponse.json(
      { error: `Not enough stock for this finish: ${detail}`, shortages: build.shortages },
      { status: 409 },
    );
  }

  const { data: updated, error: updateErr } = await admin
    .from("mp_config_responses")
    .update({ ...finished, final_amount: build.pricing.total })
    .eq("id", id)
    .eq("status", "assigned")
    .is("shipping_address", null)
    .select("id");
  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 });
  if (!updated?.length) {
    return NextResponse.json(
      { error: "This build has already been finished" },
      { status: 409 },
    );
  }

  if (access.mode === "staff") {
    await recordResultWork({
      ctx: await currentStaff(),
      resultIds: [id],
      action: "result.finish_for_customer",
      after: { shipping_method: finished.shipping_method, final_amount: build.pricing.total },
    });
  }

  return NextResponse.json({
    ok: true,
    finalAmount: build.pricing.total,
    currency: row.currency ?? "SGD",
  });
}
