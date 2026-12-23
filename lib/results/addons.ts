import { NOT_SOLD_ALONE, soldOnItsOwn } from "@/lib/ecommerce/sold-on-its-own";
import { LineDiscountSchema } from "@/lib/staff-orders/shared";
import { MAX_ADDON_QUANTITY } from "@/lib/results/finish-schemas";
import { appliedDiscountLabel, priceAddonLine, priceAddonLines, withDiscountLabel } from "@/lib/pricing/addon-lines";
import { addonLineOf, type AddonDiscounts, type AddonLine } from "@/lib/results/addon-discounts";
import { EAR_PAD } from "@/lib/spatial-fillings/filling-groups";

export const PILLOW_SIZES = ["XS", "S", "M", "L", "XL"] as const;
export type PillowSize = (typeof PILLOW_SIZES)[number];

export const BOLSTER_LENGTHS = ["short", "medium", "long"] as const;
export type BolsterLength = (typeof BOLSTER_LENGTHS)[number];

const PILLOW_SIZE_SET = new Set<string>(PILLOW_SIZES);
const BOLSTER_LENGTH_SET = new Set<string>(BOLSTER_LENGTHS);

export function isBolsterLength(v: unknown): v is BolsterLength {
  return typeof v === "string" && BOLSTER_LENGTH_SET.has(v);
}

export type AddonProductType = "pillow" | "bolster";

export type AddonItemRow = {
  id: number;
  name: string;
  size: string | null;
  subtype?: string | null;
};

export type SuggestedAddon = {
  item_id: number;
  name: string;
  msrp: number;
  currency: string;
  size: string | null;
  matchRank: number;
};

function normSize(size: string | null | undefined): string | null {
  if (size == null) return null;
  const t = String(size).trim();
  if (!t || t === "-") return null;
  return t.toUpperCase();
}

function isOneSize(size: string | null): boolean {
  return size == null;
}

function isExplicitBolsterSize(size: string | null): boolean {
  if (!size) return false;
  const upper = size.toUpperCase();
  if (upper === "BOLSTER") return true;
  return BOLSTER_LENGTH_SET.has(size.toLowerCase() as BolsterLength);
}

function isPillowOnlySize(size: string | null): boolean {
  if (!size) return false;
  return size === "XS" || size === "XL";
}

export function accessoryFitsProduct(
  row: Pick<AddonItemRow, "size">,
  productType: AddonProductType,
  sizeKey: string | null = null,
): boolean {
  const size = normSize(row.size);
  if (productType === "pillow") {
    if (isExplicitBolsterSize(row.size)) return false;
    if (isOneSize(size)) return true;
    if (!PILLOW_SIZE_SET.has(size!)) return false;
    if (!sizeKey) return true;
    return size === sizeKey.toUpperCase();
  }
  if (isOneSize(size)) return false;
  if (isPillowOnlySize(size)) return false;
  if (PILLOW_SIZE_SET.has(size!)) return false;

  const length = sizeKey?.toLowerCase() ?? null;
  const raw = String(row.size ?? "").trim().toLowerCase();

  if (size === "BOLSTER") return true;
  if (length && raw === length) return true;
  if (!sizeKey && BOLSTER_LENGTH_SET.has(raw as BolsterLength)) return true;
  return false;
}

export function addonMatchRank(
  row: Pick<AddonItemRow, "size">,
  productType: AddonProductType,
  sizeKey: string | null,
): number {
  const size = normSize(row.size);
  if (productType === "pillow") {
    const want = sizeKey ? sizeKey.toUpperCase() : null;
    if (want && size === want) return 3;
    if (isOneSize(size)) return 1;
    return 2;
  }
  const length = sizeKey?.toLowerCase() ?? null;
  const raw = String(row.size ?? "").trim().toLowerCase();
  if (length && raw === length) return 3;
  if (size === "BOLSTER") return 2;
  return 1;
}

export const EAR_COMFORT = EAR_PAD;

export function addonsForAnswers<T extends { name: string }>(
  addons: T[],
  answers: { earDiscomfortSideSleep?: string | null },
): T[] {
  if (answers.earDiscomfortSideSleep === "yes") return addons;
  return addons.filter((a) => !EAR_COMFORT.test(a.name));
}

export function keepOfferedAddons(
  selected: ReadonlySet<number>,
  offered: { item_id: number }[],
  sizeKey: string | null,
): Set<number> {
  if (!sizeKey) return new Set(selected);
  const valid = new Set(offered.map((a) => a.item_id));
  return new Set([...selected].filter((id) => valid.has(id)));
}

export function suggestAddons(
  rows: AddonItemRow[],
  prices: Map<number, { msrp: number; currency: string }>,
  opts: { productType: AddonProductType; sizeKey?: string | null },
): Array<{ item_id: number; name: string; msrp: number; currency: string }> {
  const sizeKey = opts.sizeKey?.trim() || null;
  const candidates: SuggestedAddon[] = [];

  for (const row of rows) {
    if (!accessoryFitsProduct(row, opts.productType, sizeKey)) continue;
    const priced = prices.get(row.id);
    if (!priced) continue;
    candidates.push({
      item_id: row.id,
      name: row.name,
      msrp: priced.msrp,
      currency: priced.currency,
      size: row.size,
      matchRank: addonMatchRank(row, opts.productType, sizeKey),
    });
  }

  const byName = new Map<string, SuggestedAddon>();
  for (const c of candidates) {
    const key = c.name.trim().toLowerCase();
    const existing = byName.get(key);
    if (!existing || c.matchRank > existing.matchRank) {
      byName.set(key, c);
    }
  }

  return [...byName.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ item_id, name, msrp, currency }) => ({ item_id, name, msrp, currency }));
}

export const STAFF_EXTRA_CATEGORIES = [
  "filling",
  "cover",
  "pillow_case",
  "pillow_protector",
  "bolster_case",
  "bolster_protector",
] as const;

const STAFF_EXTRA_GROUPS: Record<AddonProductType, Record<string, string>> = {
  pillow: {
    cover: "Spare covers",
    pillow_case: "Spare pillow cases",
    pillow_protector: "Spare protectors",
    filling: "Spare fillings",
  },
  bolster: {
    bolster_case: "Spare bolster cases",
    bolster_protector: "Spare protectors",
    filling: "Spare fillings",
  },
};

const BOLSTER_PART_SIZE: Record<string, string> = { short: "S", medium: "M", long: "L" };

function partFitsSize(size: string | null, productType: AddonProductType, sizeKey: string): boolean {
  const have = normSize(size);
  if (productType === "pillow") return have === sizeKey.toUpperCase();
  const length = sizeKey.toLowerCase();
  return have === "BOLSTER" || have === length.toUpperCase() || have === BOLSTER_PART_SIZE[length];
}

export type StaffExtraAddon = {
  item_id: number;
  name: string;
  msrp: number;
  currency: string;
  group: string;
};

export function staffExtraAddons(
  rows: Array<AddonItemRow & { category: string }>,
  prices: Map<number, { msrp: number; currency: string }>,
  opts: { productType: AddonProductType; sizeKey?: string | null },
): StaffExtraAddon[] {
  const sizeKey = opts.sizeKey?.trim() || null;
  const groups = STAFF_EXTRA_GROUPS[opts.productType];
  const order = Object.keys(groups);
  const extras: Array<StaffExtraAddon & { rank: number }> = [];
  for (const row of rows) {
    const group = groups[row.category];
    const priced = prices.get(row.id);
    if (!group || !priced) continue;
    const filling = row.category === "filling";
    if (!filling && (!sizeKey || !partFitsSize(row.size, opts.productType, sizeKey))) continue;
    const size = normSize(row.size) == null ? null : String(row.size).trim();
    extras.push({
      item_id: row.id,
      name: filling && size ? `${row.name} (${size})` : row.name,
      msrp: priced.msrp,
      currency: priced.currency,
      group,
      rank: order.indexOf(row.category),
    });
  }
  return extras
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .map((e) => ({ item_id: e.item_id, name: e.name, msrp: e.msrp, currency: e.currency, group: e.group }));
}

const STAFF_ONLY_ADDON_CATEGORIES = new Set([
  "filling",
  "case",
  "pillow_case",
  "bolster_case",
  "protector",
  "pillow_protector",
  "bolster_protector",
]);

export function addonCategoryAllowed(category: string | null | undefined, opts: { staff: boolean }): boolean {
  if (!category) return false;
  return opts.staff || !STAFF_ONLY_ADDON_CATEGORIES.has(category);
}

export function addonLineError(
  itemId: number,
  item: { category?: string | null; name?: string | null } | undefined,
  opts: { staff: boolean; label?: string },
): string | null {
  if (item && !soldOnItsOwn(item)) return NOT_SOLD_ALONE;
  return addonCategoryAllowed(item?.category, opts) ? null : `Invalid ${opts.label ?? "add-on"} item ${itemId}`;
}

export type AddonQuantities = Readonly<Record<number, number>>;

export function addonQuantityOf(quantities: AddonQuantities, itemId: number): number {
  const n = Math.floor(Number(quantities[itemId] ?? 1));
  return Number.isFinite(n) ? Math.min(MAX_ADDON_QUANTITY, Math.max(1, n)) : 1;
}

export function addonLinesOf(
  selected: Iterable<number>,
  quantities: AddonQuantities,
  discounts: AddonDiscounts = {},
): AddonLine[] {
  return [...selected].map((item_id) => addonLineOf(item_id, addonQuantityOf(quantities, item_id), discounts[item_id]));
}

export type AddonTotals = { gross: number; off: number; tooMuch: string | null };

export function addonTotals(
  addons: ReadonlyArray<{ item_id: number; name: string; msrp: number }>,
  selected: ReadonlySet<number>,
  quantities: AddonQuantities,
  discounts: AddonDiscounts = {},
): AddonTotals {
  const lines = addons
    .filter((a) => selected.has(a.item_id))
    .map((a) => ({
      name: a.name,
      msrp: a.msrp,
      quantity: addonQuantityOf(quantities, a.item_id),
      discount: discounts[a.item_id],
    }));
  const over = lines.find((l) => priceAddonLine(l).tooMuch);
  return { ...priceAddonLines(lines.map((l) => (priceAddonLine(l).tooMuch ? { ...l, discount: null } : l))), tooMuch: over?.name ?? null };
}

export function chosenAddonLabels(
  addons: ReadonlyArray<{ item_id: number; name: string; msrp: number }>,
  selected: ReadonlySet<number>,
  quantities: AddonQuantities,
  discounts: AddonDiscounts,
  money: (n: number) => string,
): string[] {
  return addons
    .filter((a) => selected.has(a.item_id))
    .map((a) => {
      const quantity = addonQuantityOf(quantities, a.item_id);
      const { applied } = priceAddonLine({ msrp: a.msrp, quantity, discount: discounts[a.item_id] });
      return withDiscountLabel(addonNameWithQuantity(a.name, quantity), applied, money);
    });
}

export function parseAddonQuantities(raw: unknown): Record<number, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<number, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(key);
    if (Number.isInteger(id) && id > 0 && typeof value === "number") out[id] = addonQuantityOf({ [id]: value }, id);
  }
  return out;
}

export function addonNameWithQuantity(name: string, quantity: number): string {
  return quantity > 1 ? `${name} × ${quantity}` : name;
}

export function addonLinesAtCustomerFinish(
  stored: ReadonlyArray<AddonLine>,
  sent: ReadonlyArray<AddonLine>,
  categoryById: ReadonlyMap<number, string>,
): AddonLine[] {
  const sentIds = new Set(sent.map((l) => l.item_id));
  const staffSpares = stored.filter((l) => {
    const category = categoryById.get(l.item_id);
    return !sentIds.has(l.item_id) && category != null && category !== "accessories";
  });
  return [...sent, ...staffSpares].map((l) => addonLineOf(l.item_id, l.quantity, l.discount));
}

export type KeptStaffSpare = AddonLine & { name: string; msrp: number };

export function staffSparesKeptAtFinish(
  stored: ReadonlyArray<AddonLine>,
  items: ReadonlyArray<{ id: number; name: string; category: string; msrp: number | null }>,
): KeptStaffSpare[] {
  const itemById = new Map(items.map((i) => [i.id, i]));
  const categoryById = new Map(items.map((i) => [i.id, i.category]));
  return addonLinesAtCustomerFinish(stored, [], categoryById).flatMap((l) => {
    const item = itemById.get(l.item_id);
    return item && item.msrp != null
      ? [{ ...l, name: item.name, msrp: Number(item.msrp) }]
      : [];
  });
}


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
