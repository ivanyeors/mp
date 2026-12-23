import { alterationBaseId, basePouchesFor, drawOnBases, type StockInLine } from "./alteration-stock";

type BuildLine = { item_id: number; quantity: number };
type OnHand = (itemId: number) => number;

export type StockOutDraw = { baseId: number; own: number; made: number; baseAfter: number };

export function madeWhenUsedText(baseName: string, baseOnHand: number): string {
  return `Made from ${baseName} when used (${baseOnHand} on hand)`;
}

export function needsOf(lines: ReadonlyArray<{ itemId: number; quantity: number }>): Map<number, number> {
  const needs = new Map<number, number>();
  for (const { itemId, quantity } of lines) needs.set(itemId, (needs.get(itemId) ?? 0) + quantity);
  return needs;
}

export function stockOutDraws(
  stockIn: readonly StockInLine[],
  stockOut: readonly StockInLine[],
  onHand: OnHand,
): Map<number, StockOutDraw> {
  const received = new Map<number, number>();
  const receive = (itemId: number, quantity: number) => received.set(itemId, (received.get(itemId) ?? 0) + quantity);
  for (const { item, quantity } of stockIn) {
    const baseId = alterationBaseId(item);
    receive(item.id, quantity);
    if (baseId !== null) receive(baseId, -basePouchesFor(quantity));
  }
  const countOf = (itemId: number) => onHand(itemId) + (received.get(itemId) ?? 0);
  const baseOf = new Map(stockOut.map(({ item }) => [item.id, alterationBaseId(item)]));
  const { fromOwn, made, onShelf } = drawOnBases(
    needsOf(stockOut.map(({ item, quantity }) => ({ itemId: item.id, quantity }))),
    countOf,
    (itemId) => baseOf.get(itemId) ?? null,
  );
  return new Map(
    made.map(({ itemId, baseId, quantity }) => [
      itemId,
      { baseId, own: fromOwn.get(itemId) ?? 0, made: quantity, baseAfter: countOf(baseId) - (onShelf.get(baseId) ?? 0) },
    ]),
  );
}

export function buildableFrom(
  lines: readonly BuildLine[],
  onHand: OnHand,
  baseOf: (itemId: number) => number | null,
): number {
  if (lines.length === 0) return 0;
  const perBuild = needsOf(lines.map((l) => ({ itemId: l.item_id, quantity: Math.max(1, Number(l.quantity)) })));
  const reach = (itemId: number) => {
    const baseId = baseOf(itemId);
    return baseId === null ? onHand(itemId) : Math.max(0, onHand(itemId)) + Math.max(0, onHand(baseId));
  };
  const fits = (builds: number) => {
    const needs = new Map([...perBuild].map(([itemId, quantity]) => [itemId, quantity * builds]));
    return [...drawOnBases(needs, onHand, baseOf).onShelf].every(([itemId, quantity]) => quantity <= onHand(itemId));
  };
  let most = Math.max(0, Math.min(...[...perBuild].map(([itemId, quantity]) => Math.floor(reach(itemId) / quantity))));
  let least = 0;
  while (least < most) {
    const middle = Math.ceil((least + most) / 2);
    if (fits(middle)) least = middle;
    else most = middle - 1;
  }
  return least;
}
