export const BASE_POUCHES_PER_PIECE = 1;

export type StockItem = { id: number; category: string | null; alteration_of_item_id: number | null };

export type StockInRow = {
  item_id: number;
  quantity_signed: number;
  reason: "receive" | "assemble";
  metadata?: Record<string, number>;
};

export type StockInLine<T extends StockItem = StockItem> = { item: T; quantity: number };

export type BaseConversion = {
  baseId: number;
  onHand: number;
  received: number;
  converting: number;
  after: number;
  short: boolean;
};

export function alterationBaseId(item: StockItem): number | null {
  const base = Number(item.alteration_of_item_id);
  return item.category === "filling" && Number.isFinite(base) && base > 0 ? base : null;
}

export function assertWholePieces(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error(`Stock in must be a whole number of pieces above zero, not ${quantity}.`);
  }
}

export function basePouchesFor(pieces: number): number {
  assertWholePieces(pieces);
  return pieces * BASE_POUCHES_PER_PIECE;
}

export function assertConvertible(quantity: number, baseOnHand: number): void {
  if (basePouchesFor(quantity) > baseOnHand) {
    throw new Error(`Only ${Math.max(0, baseOnHand)} of the base filling on hand, so ${quantity} can't be converted.`);
  }
}

export function stockInRows(item: StockItem, quantity: number, baseOnHand: number): StockInRow[] {
  assertWholePieces(quantity);
  const baseId = alterationBaseId(item);
  if (baseId === null) return [{ item_id: item.id, quantity_signed: quantity, reason: "receive" }];
  assertConvertible(quantity, baseOnHand);
  return [
    { item_id: item.id, quantity_signed: quantity, reason: "assemble", metadata: { converted_from_item_id: baseId } },
    { item_id: baseId, quantity_signed: -basePouchesFor(quantity), reason: "assemble", metadata: { converted_to_item_id: item.id } },
  ];
}

export function stockInOrder<T extends StockInLine>(lines: readonly T[]): T[] {
  const converts = (line: T) => alterationBaseId(line.item) !== null;
  return [...lines.filter((line) => !converts(line)), ...lines.filter(converts)];
}

export function conversionPlan(
  lines: readonly StockInLine[],
  onHand: (itemId: number) => number,
): Map<number, BaseConversion> {
  const plan = new Map<number, BaseConversion>();
  for (const { item, quantity } of lines) {
    const baseId = alterationBaseId(item);
    if (baseId === null || quantity <= 0) continue;
    const entry = plan.get(baseId) ?? { baseId, onHand: onHand(baseId), received: 0, converting: 0, after: 0, short: false };
    entry.converting += basePouchesFor(quantity);
    plan.set(baseId, entry);
  }
  for (const { item, quantity } of lines) {
    const entry = alterationBaseId(item) === null && quantity > 0 ? plan.get(item.id) : undefined;
    if (entry) entry.received += quantity;
  }
  for (const entry of plan.values()) {
    const available = entry.onHand + entry.received;
    entry.after = available - entry.converting;
    entry.short = entry.converting > available;
  }
  return plan;
}

export type MadeFromBase = { itemId: number; baseId: number; quantity: number };

export type BaseDraw = {
  fromOwn: Map<number, number>;
  made: MadeFromBase[];
  onShelf: Map<number, number>;
};

export function drawOnBases(
  needs: ReadonlyMap<number, number>,
  onHand: (itemId: number) => number,
  baseOf: (itemId: number) => number | null,
): BaseDraw {
  const fromOwn = new Map<number, number>();
  const made: MadeFromBase[] = [];
  const onShelf = new Map<number, number>();
  const take = (itemId: number, quantity: number) => onShelf.set(itemId, (onShelf.get(itemId) ?? 0) + quantity);
  for (const [itemId, need] of needs) {
    if (need <= 0) continue;
    const baseId = baseOf(itemId);
    if (baseId === null) {
      take(itemId, need);
      continue;
    }
    const own = Math.min(need, Math.max(0, onHand(itemId)));
    if (own > 0) {
      fromOwn.set(itemId, own);
      take(itemId, own);
    }
    if (need > own) {
      made.push({ itemId, baseId, quantity: need - own });
      take(baseId, basePouchesFor(need - own));
    }
  }
  return { fromOwn, made, onShelf };
}

export type MadeWhenUsedRow = {
  item_id: number;
  quantity_signed: number;
  reason: "assemble";
  metadata: Record<string, unknown>;
};

export type MadeForMetadata = Readonly<Record<string, unknown>> & { readonly sale_line?: never };

export function madeWhenUsedRows(
  made: readonly MadeFromBase[],
  metadata: MadeForMetadata = {},
): MadeWhenUsedRow[] {
  return made.flatMap(({ itemId, baseId, quantity }): MadeWhenUsedRow[] => [
    {
      item_id: itemId,
      quantity_signed: quantity,
      reason: "assemble",
      metadata: { ...metadata, converted_from_item_id: baseId, made_when_used: true },
    },
    {
      item_id: baseId,
      quantity_signed: -basePouchesFor(quantity),
      reason: "assemble",
      metadata: { ...metadata, converted_to_item_id: itemId, made_when_used: true },
    },
  ]);
}
