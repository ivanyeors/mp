import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { loadAlterationBases } from "../alteration-bases";

const ITEMS = [
  { id: 67, category: "filling", alteration_of_item_id: null },
  { id: 73, category: "filling", alteration_of_item_id: 67 },
  { id: 110, category: "filling", alteration_of_item_id: 67 },
  { id: 9, category: "cover", alteration_of_item_id: 67 },
];

function fakeAdmin(error: { message: string } | null = null) {
  const query = vi.fn(async (_column: string, ids: number[]) => ({
    data: error ? null : ITEMS.filter((item) => ids.includes(item.id)),
    error,
  }));
  return { query, admin: { from: () => ({ select: () => ({ in: query }) }) } as unknown as SupabaseClient };
}

describe("loadAlterationBases", () => {
  it("maps only the altered fillings asked for, in one query", async () => {
    const { admin, query } = fakeAdmin();
    expect(await loadAlterationBases(admin, [67, 73, 9, 73])).toEqual(new Map([[73, 67]]));
    expect(query.mock.calls).toEqual([["id", [67, 73, 9]]]);
  });

  it("asks nothing for no Items", async () => {
    const { admin, query } = fakeAdmin();
    expect(await loadAlterationBases(admin, [])).toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
  });

  it("throws when the read fails, so a check never treats an altered filling as plain", async () => {
    await expect(loadAlterationBases(fakeAdmin({ message: "down" }).admin, [73])).rejects.toThrow("down");
  });
});
