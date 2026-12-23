import { isEarPadItem, isNeckSupportItem } from "./filling-groups";

export type Section = "left" | "center" | "right";
export type SubSection = "front" | "middle" | "back";

export type PillowPlacement = {
  section: Section;
  subSection: SubSection;
  slot: number;
  itemId: number;
  row?: number;
  insertOrder?: number;
  offsetXMm?: number;
  offsetYMm?: number;
  madeOfItemId?: number;
  suggestedMadeOfItemId?: number;
};

export const MAX_OFFSET_MM = 200;

export type BolsterPlacement = {
  slot: number;
  itemId: number;
};

export type PillowPlacementRow = {
  section: string;
  sub_section: string;
  slot: number;
  item_id: number;
  row_index?: number | null;
  insert_order?: number | null;
  offset_x_mm?: number | null;
  offset_y_mm?: number | null;
  made_of_item_id?: number | null;
};

export type BolsterPlacementRow = {
  slot: number;
  item_id: number;
};

export type PackLine = { item_id: number; made_of_item_id?: number | null; count: number };

export function stockItemId(line: { item_id: number; made_of_item_id?: number | null }): number {
  return line.made_of_item_id ?? line.item_id;
}

export const POUCHES_PER_NECK_SUPPORT = 1;

type BuiltLine = { item_id: number; made_of_item_id?: number | null; quantity: number };

export type StockLine = { item_id: number; quantity: number; made_of_item_id?: never; made_into_item_id?: number };

export function toStockLines<T extends BuiltLine>(
  lines: readonly T[],
  neckSupports: { has(itemId: number): boolean },
): Array<Omit<T, "made_of_item_id"> & StockLine> {
  type Resolved = Omit<T, "made_of_item_id"> & StockLine;
  return lines.flatMap((line): Resolved[] => {
    const { made_of_item_id, ...own } = line;
    const rest = own as unknown as Resolved;
    if (made_of_item_id == null) return neckSupports.has(line.item_id) ? [] : [rest];
    return [
      {
        ...rest,
        item_id: stockItemId(line),
        quantity: line.quantity * POUCHES_PER_NECK_SUPPORT,
        made_into_item_id: line.item_id,
      },
    ];
  });
}

export function pieceCost(
  line: { item_id: number; made_of_item_id?: number | null },
  costByItem: ReadonlyMap<number, number | null>,
): number {
  const own = costByItem.get(line.item_id) ?? 0;
  if (line.made_of_item_id == null) return own;
  return own + POUCHES_PER_NECK_SUPPORT * (costByItem.get(line.made_of_item_id) ?? 0);
}

export function madeOf(line: { made_of_item_id?: number | null }): { made_of_item_id?: number } {
  return line.made_of_item_id == null ? {} : { made_of_item_id: line.made_of_item_id };
}

export function placedItemIds(
  lines: ReadonlyArray<{ item_id: number | string; made_of_item_id?: number | string | null }>,
): number[] {
  return [
    ...new Set(lines.flatMap((l) => (l.made_of_item_id == null ? [l.item_id] : [l.item_id, l.made_of_item_id])).map(Number)),
  ];
}

export const MAX_LAYERS_PER_CELL = 5;
export const MAX_PIECES_PER_LAYER = 5;
export const MAX_PIECES_PER_CELL = MAX_LAYERS_PER_CELL * MAX_PIECES_PER_LAYER;

export const SECTIONS: readonly Section[] = ["left", "center", "right"];
export const SUB_SECTIONS: readonly SubSection[] = ["front", "middle", "back"];

export function cellLayerGroups(pieces: readonly PillowPlacement[]): PillowPlacement[][] {
  const byLayer = new Map<number, PillowPlacement[]>();
  for (const piece of pieces) {
    const layer = piece.row ?? 0;
    const list = byLayer.get(layer);
    if (list) list.push(piece);
    else byLayer.set(layer, [piece]);
  }
  return [...byLayer.entries()].sort(([a], [b]) => a - b).map(([, list]) => list);
}

type Validation = { ok: true } | { ok: false; error: string };

export function rowsToPillowPlacements(rows: PillowPlacementRow[]): PillowPlacement[] {
  return rows.map((r) => ({
    section: r.section as Section,
    subSection: r.sub_section as SubSection,
    slot: r.slot,
    itemId: r.item_id,
    ...(r.row_index == null ? {} : { row: r.row_index }),
    ...(r.insert_order == null ? {} : { insertOrder: r.insert_order }),
    ...(r.offset_x_mm == null || r.offset_x_mm === 0 ? {} : { offsetXMm: r.offset_x_mm }),
    ...(r.offset_y_mm == null || r.offset_y_mm === 0 ? {} : { offsetYMm: r.offset_y_mm }),
    ...(r.made_of_item_id == null ? {} : { madeOfItemId: r.made_of_item_id }),
  }));
}

export function pillowPlacementsToRows(placements: PillowPlacement[]): PillowPlacementRow[] {
  return placements.map((p) => ({
    section: p.section,
    sub_section: p.subSection,
    slot: p.slot,
    item_id: p.itemId,
    row_index: p.row ?? null,
    insert_order: p.insertOrder ?? null,
    offset_x_mm: p.offsetXMm || null,
    offset_y_mm: p.offsetYMm || null,
    made_of_item_id: p.madeOfItemId ?? null,
  }));
}

export function recipeRowsAsSuggestions(rows: PillowPlacementRow[]): PillowDraftRow[] {
  return rows.map((r) =>
    r.made_of_item_id == null ? r : { ...r, made_of_item_id: null, suggested_made_of_item_id: r.made_of_item_id },
  );
}

export function asSuggestions(placements: PillowPlacement[]): PillowPlacement[] {
  return placements.map(({ madeOfItemId, ...p }) =>
    madeOfItemId === undefined ? p : { ...p, suggestedMadeOfItemId: madeOfItemId },
  );
}

export type PillowDraftRow = PillowPlacementRow & { suggested_made_of_item_id?: number | null };

export function pillowPlacementsToDraftRows(placements: PillowPlacement[]): PillowDraftRow[] {
  return pillowPlacementsToRows(placements).map((row, i) => {
    const suggested = placements[i].suggestedMadeOfItemId;
    return suggested === undefined ? row : { ...row, suggested_made_of_item_id: suggested };
  });
}

export function draftRowsToPillowPlacements(rows: PillowDraftRow[]): PillowPlacement[] {
  return rowsToPillowPlacements(rows).map((p, i) => {
    const suggested = rows[i].suggested_made_of_item_id;
    return suggested == null ? p : { ...p, suggestedMadeOfItemId: suggested };
  });
}

export function rowsToBolsterPlacements(rows: BolsterPlacementRow[]): BolsterPlacement[] {
  return rows.map((r) => ({ slot: r.slot, itemId: r.item_id }));
}

export function bolsterPlacementsToRows(placements: BolsterPlacement[]): BolsterPlacementRow[] {
  return placements.map((p) => ({ slot: p.slot, item_id: p.itemId }));
}

export function placementKind(item: { category: string; name: string }): string {
  if (isNeckSupportItem(item)) return "neck_support";
  if (isEarPadItem(item)) return "ear_pad";
  return item.category;
}

const ACCESSORY_NAME: Readonly<Record<string, string>> = {
  neck_support: "A Cervical Neck Support",
  ear_pad: "An Ear Comfort Pad",
};

const premiumOnly = (accessory: string) => `${accessory} is for premium pillows only`;

export const NECK_SUPPORT_PREMIUM_ONLY = premiumOnly(ACCESSORY_NAME.neck_support);

function assertFillingItem(
  itemId: number,
  itemCategories: ReadonlyMap<number, string>,
  accessory: { allowed: boolean },
): string | null {
  const kind = itemCategories.get(itemId);
  if (kind === undefined) return `Unknown item_id: ${itemId}`;
  const name = ACCESSORY_NAME[kind];
  if (name && !accessory.allowed) return premiumOnly(name);
  if (kind !== "filling" && !name) {
    return `Placements may only use filling items, a neck support or an ear pad (rejected item_id: ${itemId})`;
  }
  return null;
}

export const CHOOSE_NECK_FILLING = "Choose which filling the Cervical Neck Support is made of.";

function assertMadeOf(
  p: PillowPlacement,
  itemCategories: ReadonlyMap<number, string>,
  requireNeckFilling: boolean,
): string | null {
  const isNeckSupport = itemCategories.get(p.itemId) === "neck_support";
  if (p.madeOfItemId == null) {
    return isNeckSupport && requireNeckFilling
      ? CHOOSE_NECK_FILLING
      : null;
  }
  if (!isNeckSupport) {
    return `Only a Cervical Neck Support can be made of a filling (rejected item_id: ${p.itemId})`;
  }
  const kind = itemCategories.get(p.madeOfItemId);
  if (kind === undefined) return `Unknown item_id: ${p.madeOfItemId}`;
  if (kind !== "filling") {
    return `A Cervical Neck Support must be made of a filling (rejected item_id: ${p.madeOfItemId})`;
  }
  return null;
}

export function validatePillowPlacements(
  placements: PillowPlacement[],
  itemCategories: ReadonlyMap<number, string>,
  opts: { tier?: string | null; requireNeckFilling?: boolean } = {},
): Validation {
  const accessory = { allowed: opts.tier == null || opts.tier === "premium" };
  const seen = new Set<string>();
  const perLayer = new Map<string, number>();
  for (const p of placements) {
    if (!SECTIONS.includes(p.section) || !SUB_SECTIONS.includes(p.subSection)) {
      return { ok: false, error: `Invalid cell address: ${p.section}/${p.subSection}` };
    }
    if (!Number.isInteger(p.slot) || p.slot < 1 || p.slot > MAX_PIECES_PER_CELL) {
      return {
        ok: false,
        error: `Slot must be an integer 1–${MAX_PIECES_PER_CELL}, max ${MAX_PIECES_PER_CELL} pieces per cell (got ${p.slot})`,
      };
    }
    if (p.row !== undefined && (!Number.isInteger(p.row) || p.row < 0 || p.row > MAX_LAYERS_PER_CELL - 1)) {
      return { ok: false, error: `Layer must be an integer 0–${MAX_LAYERS_PER_CELL - 1} (got ${p.row})` };
    }
    if (p.insertOrder !== undefined && (!Number.isInteger(p.insertOrder) || p.insertOrder < 1)) {
      return { ok: false, error: `Insert order must be an integer ≥ 1 (got ${p.insertOrder})` };
    }
    for (const [axis, v] of [["x", p.offsetXMm], ["y", p.offsetYMm]] as const) {
      if (v !== undefined && (!Number.isInteger(v) || Math.abs(v) > MAX_OFFSET_MM)) {
        return { ok: false, error: `Offset ${axis} must be an integer −${MAX_OFFSET_MM}…${MAX_OFFSET_MM} mm (got ${v})` };
      }
    }
    const layerKey = `${p.section}/${p.subSection}/${p.row ?? 0}`;
    const inLayer = (perLayer.get(layerKey) ?? 0) + 1;
    if (inLayer > MAX_PIECES_PER_LAYER) {
      return {
        ok: false,
        error: `Max ${MAX_PIECES_PER_LAYER} pieces per layer (${p.section}/${p.subSection} layer ${(p.row ?? 0) + 1})`,
      };
    }
    perLayer.set(layerKey, inLayer);
    const slotKey = `${p.section}/${p.subSection}/${p.slot}`;
    if (seen.has(slotKey)) return { ok: false, error: `Duplicate placement at ${slotKey}` };
    seen.add(slotKey);
    const itemError = assertFillingItem(p.itemId, itemCategories, accessory);
    if (itemError) return { ok: false, error: itemError };
    const madeOfError = assertMadeOf(p, itemCategories, opts.requireNeckFilling ?? false);
    if (madeOfError) return { ok: false, error: madeOfError };
  }
  return { ok: true };
}

export function validateBolsterPlacements(
  placements: BolsterPlacement[],
  itemCategories: ReadonlyMap<number, string>,
): Validation {
  const seen = new Set<number>();
  for (const p of placements) {
    if (!Number.isInteger(p.slot) || p.slot < 1) {
      return { ok: false, error: `Slot must be a positive integer (got ${p.slot})` };
    }
    if (seen.has(p.slot)) return { ok: false, error: `Duplicate slot ${p.slot}` };
    seen.add(p.slot);
    const itemError = assertFillingItem(p.itemId, itemCategories, { allowed: false });
    if (itemError) return { ok: false, error: itemError };
  }
  return { ok: true };
}

function tally(entries: PackLine[]): PackLine[] {
  const lines = new Map<string, PackLine>();
  for (const { item_id, made_of_item_id, count } of entries) {
    const key = `${item_id}:${made_of_item_id ?? ""}`;
    const line = lines.get(key);
    if (line) line.count += count;
    else lines.set(key, { item_id, ...(made_of_item_id == null ? {} : { made_of_item_id }), count });
  }
  return [...lines.values()].sort(
    (a, b) => a.item_id - b.item_id || (a.made_of_item_id ?? 0) - (b.made_of_item_id ?? 0),
  );
}

export function flattenToPackList(placements: Array<{ itemId: number; madeOfItemId?: number }>): PackLine[] {
  return tally(placements.map((p) => ({ item_id: p.itemId, made_of_item_id: p.madeOfItemId, count: 1 })));
}

export function derivePackList(
  placementRows: Array<{ item_id: number; made_of_item_id?: number | null }>,
  lines: Array<{ item_id: number; quantity: number }>,
): PackLine[] {
  if (placementRows.length > 0) {
    return tally(placementRows.map((r) => ({ item_id: r.item_id, made_of_item_id: r.made_of_item_id, count: 1 })));
  }
  return tally(lines.map((l) => ({ item_id: l.item_id, count: Number(l.quantity) })));
}

export type AnyPlacement = PillowPlacement | BolsterPlacement;

export function canonicalizePlacements(placements: AnyPlacement[]): Array<[string, number[]]> {
  const cells = new Map<string, number[]>();
  for (const p of placements) {
    const key = "section" in p ? `${p.section}/${p.subSection}` : "compartment";
    const ids = cells.get(key) ?? [];
    ids.push(p.itemId);
    cells.set(key, ids);
  }
  return Array.from(cells.entries())
    .map(([key, ids]): [string, number[]] => [key, [...ids].sort((a, b) => a - b)])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export function placementsExactMatch(a: AnyPlacement[], b: AnyPlacement[]): boolean {
  return JSON.stringify(canonicalizePlacements(a)) === JSON.stringify(canonicalizePlacements(b));
}

export function sameMix(a: PillowPlacement[], b: PillowPlacement[]): boolean {
  const pieces = (mix: PillowPlacement[]) =>
    JSON.stringify(mix.map((p) => `${p.section}/${p.subSection}/${p.itemId}:${p.madeOfItemId ?? ""}`).sort());
  return pieces(a) === pieces(b);
}
