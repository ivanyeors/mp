import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  writes: [] as Array<{ table: string; op: string }>,
  failCustomers: false,
  failSleepers: false,
  failInsert: new Set<string>(),
  atSleeperWrite: null as null | { stockRows: number; resultOrderId: unknown },
}));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeFrom } = await import("@/app/api/results/[id]/accept/__tests__/result-db.fake");
  return { supabaseAdmin: () => ({ from: fakeFrom(h) }) };
});
vi.mock("@/lib/auth/admin", () => ({ getAdminContext: async () => ({ userId: "staff" }) }));
vi.mock("@/lib/auth/permissions", () => ({ hasPermission: () => true }));

const { loadStaffEditResult } = await import("@/lib/results/staff-edit");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const load = (addon_lines: Row[]) => {
  h.db = {
    mp_config_responses: [
      { id: ID, status: "assigned", product_type: "pillow", order_id: null, assigned_size: "M", assigned_tier: "premium", addon_lines },
    ],
  };
  return loadStaffEditResult(ID);
};

beforeEach(() => vi.clearAllMocks());

describe("loadStaffEditResult: discounts on add-on lines", () => {
  it("reads each line's stored discount under its item, beside its quantity", async () => {
    const edit = await load([
      { item_id: 41, quantity: 2, discount: { kind: "amount", value: 15 } },
      { item_id: 42, quantity: 1, discount: { kind: "percent", value: 100 } },
      { item_id: 43, quantity: 1 },
    ]);
    expect(edit).toMatchObject({ addonItemIds: [41, 42, 43], addonQuantities: { 41: 2, 42: 1, 43: 1 } });
    expect(edit?.addonDiscounts).toEqual({ 41: { kind: "amount", value: 15 }, 42: { kind: "percent", value: 100 } });
  });

  it("drops a malformed stored discount and keeps its line", async () => {
    const edit = await load([
      { item_id: 41, quantity: 2, discount: { kind: "percent", value: 140 } },
      { item_id: 42, quantity: 1, discount: { kind: "gift", value: 5 } },
      { item_id: 43, quantity: 1, discount: "half" },
      { item_id: 44, quantity: 1, discount: { kind: "amount", value: 5 } },
    ]);
    expect(edit?.addonItemIds).toEqual([41, 42, 43, 44]);
    expect(edit?.addonDiscounts).toEqual({ 44: { kind: "amount", value: 5 } });
  });
});
