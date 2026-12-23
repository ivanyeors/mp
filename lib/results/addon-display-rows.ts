import { appliedDiscountLabel, priceAddonLine } from "@/lib/pricing/addon-lines";
import { addonQuantityOf } from "@/lib/results/addons";
import { LineDiscountSchema } from "@/lib/staff-orders/shared";

export type AddonDisplayRow = { item_id: number; name: string; quantity: number; amount: number | null; net: number | null; discount: string | null };

export function addonDisplayRows(
  stored: unknown,
  items: ReadonlyArray<{ id: number; name: string | null; msrp: number | string | null }>,
  currency = "SGD",
): AddonDisplayRow[] {
  if (!Array.isArray(stored)) return [];
  const itemById = new Map(items.map((i) => [i.id, i]));
  return stored.flatMap((line: unknown) => {
    if (!line || typeof line !== "object") return [];
    const { item_id, quantity: rawQuantity, discount: rawDiscount } = line as { item_id?: unknown; quantity?: unknown; discount?: unknown };
    const id = Number(item_id);
    if (!Number.isInteger(id) || id <= 0) return [];
    const quantity = addonQuantityOf({ [id]: Number(rawQuantity ?? 1) }, id);
    const item = itemById.get(id);
    const msrp = item?.msrp == null ? null : Number(item.msrp);
    const priced = priceAddonLine({ msrp, quantity, discount: LineDiscountSchema.safeParse(rawDiscount).data });
    const known = msrp != null && Number.isFinite(msrp);
    return [
      {
        item_id: id,
        name: item?.name || `Item #${id}`,
        quantity,
        amount: known ? priced.gross : null,
        net: known ? priced.net : null,
        discount: priced.applied ? appliedDiscountLabel(priced.applied, (n) => `${currency} ${n.toFixed(2)}`) : null,
      },
    ];
  });
}
