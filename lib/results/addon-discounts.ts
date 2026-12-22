import { priceAddonLine } from "@/lib/pricing/addon-lines";
import {
  LineDiscountSchema,
  lineDiscountTooMuch,
  LINE_TWICE_WITH_A_DISCOUNT,
  type LineDiscount,
} from "@/lib/staff-orders/shared";

export type AddonLine = { item_id: number; quantity: number; discount?: LineDiscount };

export type AddonDiscounts = Readonly<Record<number, LineDiscount>>;

export function addonLineOf(itemId: number, quantity: number, discount?: LineDiscount | null): AddonLine {
  return { item_id: itemId, quantity, ...(discount ? { discount } : {}) };
}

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

export function cappedAddon<T extends { msrp: number | null; quantity: number; discount?: LineDiscount }>(line: T): T {
  return priceAddonLine(line).tooMuch ? { ...line, discount: { kind: "percent", value: 100 } } : line;
}

export function addonDiscountsOf(lines: ReadonlyArray<AddonLine>): Record<number, LineDiscount> {
  return Object.fromEntries(lines.flatMap((l) => (l.discount ? [[l.item_id, l.discount]] : [])));
}

export function setAddonDiscount(
  discounts: AddonDiscounts,
  itemId: number,
  discount: LineDiscount | undefined,
): AddonDiscounts {
  if (!discount && !(itemId in discounts)) return discounts;
  const next = { ...discounts };
  if (discount) next[itemId] = discount;
  else delete next[itemId];
  return next;
}

type Prices = ReadonlyMap<number, number>;

function staffLines(
  sent: ReadonlyArray<AddonLine>,
  msrpByItem: Prices,
  nameByItem: ReadonlyMap<number, string>,
): { ok: true; lines: AddonLine[] } | { ok: false; error: string } {
  const lines: AddonLine[] = [];
  for (const l of sent) {
    const msrp = msrpByItem.get(l.item_id);
    if (!l.discount || msrp == null) {
      lines.push(addonLineOf(l.item_id, l.quantity));
      continue;
    }
    if (sent.filter((s) => s.item_id === l.item_id).length > 1) {
      return { ok: false, error: LINE_TWICE_WITH_A_DISCOUNT };
    }
    const priced = priceAddonLine({ msrp, quantity: l.quantity, discount: l.discount });
    if (priced.tooMuch) {
      return {
        ok: false,
        error: lineDiscountTooMuch(nameByItem.get(l.item_id) ?? `Item #${l.item_id}`, priced.gross, l.discount),
      };
    }
    lines.push(addonLineOf(l.item_id, l.quantity, priced.applied ? l.discount : null));
  }
  return { ok: true, lines };
}

function customerLines(
  sent: ReadonlyArray<AddonLine>,
  stored: ReadonlyArray<AddonLine>,
  msrpByItem: Prices,
): AddonLine[] {
  const given = new Map(stored.flatMap((l) => (l.discount ? [[l.item_id, l] as const] : [])));
  return sent.map((l) => {
    const kept = given.get(l.item_id);
    given.delete(l.item_id);
    if (!kept?.discount) return addonLineOf(l.item_id, l.quantity);
    if (l.quantity <= kept.quantity) return addonLineOf(l.item_id, l.quantity, kept.discount);
    const { off } = priceAddonLine({ msrp: msrpByItem.get(l.item_id) ?? null, quantity: kept.quantity, discount: kept.discount });
    return addonLineOf(l.item_id, l.quantity, off > 0 ? { kind: "amount", value: off } : null);
  });
}

export function addonLinesToSave(input: {
  sent: ReadonlyArray<AddonLine>;
  stored: unknown;
  staff: boolean;
  msrpByItem: Prices;
  nameByItem: ReadonlyMap<number, string>;
}): { ok: true; lines: AddonLine[] } | { ok: false; error: string } {
  if (input.staff) return staffLines(input.sent, input.msrpByItem, input.nameByItem);
  const stored = Array.isArray(input.stored) ? (input.stored as AddonLine[]) : [];
  return { ok: true, lines: customerLines(input.sent, stored, input.msrpByItem) };
}
