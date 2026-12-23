import { CHOOSE_NECK_FILLING, toStockLines, type StockLine } from "@/lib/spatial-fillings/core";

export type TemplateLine = Pick<StockLine, "item_id" | "quantity" | "made_of_item_id">;

type PackLine = { item_id: number; made_of_item_id?: number | null; quantity: number };
type NeckSupports = { has(itemId: number): boolean };

export type NeckFilling = { itemId: number; madeOfItemId: number };

export function neckPieces(
  pack: readonly PackLine[],
  necks: NeckSupports,
): Array<{ itemId: number; suggestedItemId: number | null }> {
  return pack
    .filter((l) => necks.has(l.item_id))
    .flatMap((l) =>
      Array.from({ length: l.quantity }, () => ({ itemId: l.item_id, suggestedItemId: l.made_of_item_id ?? null })),
    );
}

export function answeredStockLines(
  pack: readonly PackLine[],
  necks: NeckSupports,
  answers: readonly NeckFilling[],
): { ok: true; lines: TemplateLine[] } | { ok: false; error: string } {
  const left = [...answers];
  const answered: PackLine[] = [];
  for (const piece of neckPieces(pack, necks)) {
    const at = left.findIndex((a) => a.itemId === piece.itemId);
    if (at < 0) return { ok: false, error: CHOOSE_NECK_FILLING };
    answered.push({ item_id: piece.itemId, made_of_item_id: left[at].madeOfItemId, quantity: 1 });
    left.splice(at, 1);
  }
  if (left.length > 0) {
    return { ok: false, error: "The neck support fillings don't match this filling mix. Pick the mix again." };
  }
  const loose = pack.filter((l) => !necks.has(l.item_id));
  return { ok: true, lines: toStockLines([...loose, ...answered], necks) };
}

export function sumByItem(
  lines: ReadonlyArray<{ item_id: number; quantity: number }>,
): Array<{ item_id: number; quantity: number }> {
  const total = new Map<number, number>();
  for (const l of lines) total.set(l.item_id, (total.get(l.item_id) ?? 0) + l.quantity);
  return [...total].map(([item_id, quantity]) => ({ item_id, quantity }));
}

export function aggregateSignedQuantities(
  rows: Array<{ item_id: number; quantity_signed: number }>,
): Array<{ item_id: number; quantity_signed: number }> {
  const byId = new Map<number, number>();
  rows.forEach((r) => {
    const id = Number(r.item_id);
    const qty = Number(r.quantity_signed);
    if (!Number.isFinite(id) || id <= 0) return;
    if (!Number.isFinite(qty) || qty === 0) return;
    byId.set(id, (byId.get(id) ?? 0) + qty);
  });
  return Array.from(byId.entries()).map(([item_id, quantity_signed]) => ({ item_id, quantity_signed }));
}

export function combineTemplateSaleLines(
  warehouseLines: TemplateLine[],
  fillingLines: TemplateLine[],
  saleQty: number,
): Array<{ item_id: number; quantity_signed: number }> {
  const qty = Math.max(1, Math.floor(saleQty));
  const rows = [...warehouseLines, ...fillingLines].map((l) => ({
    item_id: l.item_id,
    quantity_signed: -1 * Number(l.quantity) * qty,
  }));
  return aggregateSignedQuantities(rows);
}
