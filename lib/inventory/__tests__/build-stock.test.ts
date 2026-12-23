import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadShelf, shelfShortages } from "../build-stock";

const BASE = 67;
const HOME = 110;
const FOLD = 73;
const COVER = 1;

function fakeAdmin(onHand: Record<number, number>, failing?: string): SupabaseClient {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    items: [
      { id: BASE, name: "6D", subtype: "6D", size: "S", category: "filling", alteration_of_item_id: null },
      { id: HOME, name: "6D Home", subtype: "6D Home", size: "S", category: "filling", alteration_of_item_id: BASE },
      { id: FOLD, name: "6D Fold", subtype: "6D Fold", size: "S", category: "filling", alteration_of_item_id: BASE },
      { id: COVER, name: "Cover", subtype: null, size: "S", category: "cover", alteration_of_item_id: null },
    ],
    inventory_balances: Object.entries(onHand).map(([id, n]) => ({ item_id: Number(id), on_hand: n })),
  };
  return {
    from: (table: string) => ({
      select: () => ({
        in: async (column: string, ids: number[]) =>
          table === failing
            ? { data: null, error: { message: `${table} is down` } }
            : { data: tables[table].filter((r) => ids.includes(r[column] as number)), error: null },
      }),
    }),
  } as unknown as SupabaseClient;
}

async function short(needs: Array<[number, number]>, onHand: Record<number, number>, reserved: Array<[number, number]> = []) {
  const wanted = new Map(needs);
  const held = new Map(reserved);
  return shelfShortages(wanted, await loadShelf(fakeAdmin(onHand), [...wanted.keys(), ...held.keys()]), held);
}

describe("what a build is short of", () => {
  it("reads the base's count and name though the build does not name it", async () => {
    const shelf = await loadShelf(fakeAdmin({ [BASE]: 4 }), [HOME, COVER]);
    expect(shelf.onHand.get(BASE)).toBe(4);
    expect(shelf.items.get(BASE)?.name).toBe("6D");
    expect([...shelf.bases]).toEqual([[HOME, BASE]]);
  });

  it("throws when the counts cannot be read, rather than reading them as zero", async () => {
    await expect(loadShelf(fakeAdmin({}, "inventory_balances"), [HOME])).rejects.toThrow("inventory_balances is down");
  });

  it("needs a base pouch for one altered pouch nobody has made", async () => {
    expect(await short([[HOME, 1]], { [BASE]: 1 })).toEqual([]);
    expect(await short([[HOME, 1]], { [BASE]: 0 })).toEqual([
      { itemId: BASE, needed: 1, reserved: 0, onHand: 0, includes: [HOME] },
    ]);
  });

  it("counts the base's own use and every filling made from it as one number", async () => {
    const needs: Array<[number, number]> = [[BASE, 3], [HOME, 1], [FOLD, 3]];
    expect(await short(needs, { [BASE]: 5, [FOLD]: 2 })).toEqual([]);
    expect(await short(needs, { [BASE]: 4, [FOLD]: 2 })).toEqual([
      { itemId: BASE, needed: 5, reserved: 0, onHand: 4, includes: [HOME, FOLD] },
    ]);
  });

  it("counts what others hold of any filling made from the same base", async () => {
    expect(await short([[BASE, 1]], { [BASE]: 3 }, [[HOME, 2]])).toEqual([]);
    expect(await short([[BASE, 1]], { [BASE]: 2 }, [[HOME, 2]])).toEqual([
      { itemId: BASE, needed: 1, reserved: 2, onHand: 2, includes: [] },
    ]);
    expect(await short([[HOME, 1]], { [BASE]: 2 }, [[FOLD, 2]])).toMatchObject([{ itemId: BASE, includes: [HOME] }]);
  });

  it("lets a hold use up the ready-made pouches first", async () => {
    expect(await short([[FOLD, 1]], { [BASE]: 0, [FOLD]: 2 }, [[FOLD, 1]])).toEqual([]);
    expect(await short([[FOLD, 1]], { [BASE]: 0, [FOLD]: 2 }, [[FOLD, 2]])).toEqual([
      { itemId: BASE, needed: 1, reserved: 0, onHand: 0, includes: [FOLD] },
    ]);
  });

  it("does not refuse a build for a shortage only the holds have", async () => {
    expect(await short([[COVER, 1]], { [COVER]: 1, [BASE]: 0 }, [[HOME, 5]])).toEqual([]);
    expect(await short([[FOLD, 1]], { [FOLD]: 1, [BASE]: 0 }, [[HOME, 5]])).toEqual([]);
  });
});
