import type { SupabaseClient } from "@supabase/supabase-js";
import { loadAlterationBases } from "./alteration-bases";
import { drawOnBases } from "./alteration-stock";

type Counts = ReadonlyMap<number, number>;

export type ShelfItem = {
  id: number;
  name: string;
  subtype: string | null;
  size: string | null;
  category: string | null;
};

export type Shelf = { onHand: Counts; bases: Counts };

export type LoadedShelf = Shelf & { items: Map<number, ShelfItem> };

export async function loadShelf(admin: SupabaseClient, itemIds: Iterable<number>): Promise<LoadedShelf> {
  const asked = new Set(itemIds);
  const bases = await loadAlterationBases(admin, asked);
  const ids = [...new Set([...asked, ...bases.values()])];
  if (ids.length === 0) return { onHand: new Map(), bases, items: new Map() };
  const [balances, items] = await Promise.all([
    admin.from("inventory_balances").select("item_id, on_hand").in("item_id", ids),
    admin.from("items").select("id, name, subtype, size, category").in("id", ids),
  ]);
  if (balances.error) throw new Error(balances.error.message);
  if (items.error) throw new Error(items.error.message);
  return {
    onHand: new Map(
      ((balances.data ?? []) as Array<{ item_id: number; on_hand: number | null }>).map((b) => [
        Number(b.item_id),
        Number(b.on_hand ?? 0),
      ]),
    ),
    bases,
    items: new Map(((items.data ?? []) as ShelfItem[]).map((i) => [Number(i.id), { ...i, id: Number(i.id) }])),
  };
}

export type ShelfShortage = {
  itemId: number;
  needed: number;
  reserved: number;
  onHand: number;
  includes: number[];
};

export function shelfShortages(needs: Counts, shelf: Shelf, reserved: Counts = new Map()): ShelfShortage[] {
  const onHand = (itemId: number) => shelf.onHand.get(itemId) ?? 0;
  const draw = (wanted: Counts) => {
    if (![...wanted.keys()].some((id) => shelf.bases.has(id))) return { onShelf: wanted, made: new Map<number, number>() };
    const { onShelf, made } = drawOnBases(wanted, onHand, (id) => shelf.bases.get(id) ?? null);
    return { onShelf, made: new Map(made.map((m) => [m.itemId, m.quantity])) };
  };
  const wanted = new Map(needs);
  for (const [itemId, quantity] of reserved) wanted.set(itemId, (wanted.get(itemId) ?? 0) + quantity);
  const all = draw(wanted);
  const held = draw(reserved);

  const short: ShelfShortage[] = [];
  for (const [itemId, total] of all.onShelf) {
    const heldHere = held.onShelf.get(itemId) ?? 0;
    const needed = total - heldHere;
    if (!needs.has(itemId) && needed <= 0) continue;
    if (onHand(itemId) >= total) continue;
    const includes = [...all.made]
      .filter(([id, made]) => shelf.bases.get(id) === itemId && made > (held.made.get(id) ?? 0))
      .map(([id]) => id);
    short.push({ itemId, needed, reserved: heldHere, onHand: onHand(itemId), includes });
  }
  return short;
}

export function nameWithIncludes(shortage: Pick<ShelfShortage, "itemId" | "includes">, nameOf: (itemId: number) => string): string {
  const name = nameOf(shortage.itemId);
  return shortage.includes.length === 0 ? name : `${name} (includes ${shortage.includes.map(nameOf).join(", ")})`;
}
