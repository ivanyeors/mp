import type { AddonLine } from "@/lib/results/addon-discount-lines";
import { LineDiscountSchema, type LineDiscount } from "@/lib/staff-orders/shared";

export * from "@/lib/results/addon-discount-lines";

export function parseAddonDiscounts(raw: unknown): Record<number, LineDiscount> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<number, LineDiscount> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(key);
    const parsed = LineDiscountSchema.safeParse(value);
    if (Number.isInteger(id) && id > 0 && parsed.success) out[id] = parsed.data;
  }
  return out;
}

export function addonDiscountsOf(lines: ReadonlyArray<AddonLine>): Record<number, LineDiscount> {
  return parseAddonDiscounts(Object.fromEntries(lines.map((l) => [l.item_id, l.discount])));
}
