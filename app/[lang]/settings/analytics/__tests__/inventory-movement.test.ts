import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]> }));

vi.mock("@/lib/auth/admin", () => ({ assertAdmin: vi.fn(async () => ({ email: "owner@example.com" })) }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      const keep: ((row: Row) => boolean)[] = [];
      let columns: string[] = [];
      const query = {
        select(list: string) {
          columns = list.split(",");
          return query;
        },
        order: () => query,
        lt(column: string, value: string) {
          keep.push((row) => String(row[column]) < value);
          return query;
        },
        in(column: string, values: unknown[]) {
          keep.push((row) => values.includes(row[column]));
          return query;
        },
        eq(column: string, value: unknown) {
          keep.push((row) => row[column] === value);
          return query;
        },
        async range(from: number, to: number) {
          const rows = (db.tables[table] ?? []).filter((row) => keep.every((test) => test(row)));
          const data = rows.slice(from, to + 1).map((row) => Object.fromEntries(columns.map((c) => [c, row[c]])));
          return { data, error: null };
        },
      };
      return query;
    },
  }),
}));

const { getInventoryMovementWaterfall } = await import("../actions");

const item = (id: number, category: string, is_active = true) => ({ id, category, size: "M", subtype: null, name: `Item ${id}`, is_active });
const tx = (item_id: number, quantity_signed: number, created_at: string) => ({ id: item_id * 100 + quantity_signed, item_id, quantity_signed, created_at });

async function report(group: "category" | "size" | "type" = "category", category: string | null = null) {
  const out = await getInventoryMovementWaterfall({ from: "2026-12-01T00:00:00+08:00", to: "2027-01-01T00:00:00+08:00", group, category });
  if (!out.ok) throw new Error("report failed");
  const total = (kind: string) => out.rows.find((row) => row.kind === kind)?.endQty;
  return { opening: total("total_start"), closing: total("total_end"), groups: out.rows.filter((row) => row.kind === "delta") };
}

describe("Analytics stock movement", () => {
  beforeEach(() => {
    db.tables = {
      items: [item(1, "cover"), item(2, "filling"), item(3, "cover", false), item(4, "packaging", false)],
      inventory_transactions: [
        tx(1, 10, "2026-11-10T00:00:00Z"),
        tx(1, -3, "2026-12-05T00:00:00Z"),
        tx(2, 40, "2026-12-06T00:00:00Z"),
        tx(3, 670, "2025-09-16T00:00:00Z"),
        tx(3, -330, "2025-09-17T00:00:00Z"),
        tx(4, 100, "2026-11-01T00:00:00Z"),
        tx(4, -2, "2026-12-07T00:00:00Z"),
      ],
    };
  });

  it("counts only the items Inventory shows, so closing stock is what Inventory has on hand", async () => {
    const { opening, closing, groups } = await report();
    expect(opening).toBe(10);
    expect(closing).toBe(7 + 40);
    expect(groups.map((g) => [g.key, g.startQty, g.stockIn, g.stockOut, g.endQty])).toEqual([
      ["filling", 0, 40, 0, 40],
      ["cover", 10, 0, 3, 7],
    ]);
  });

  it("leaves out what a deleted item still moves in the period", async () => {
    const { groups } = await report();
    expect(groups.find((g) => g.key === "packaging")).toBeUndefined();
  });

  describe("a conversion between a base filling (5) and one altered from it (6)", () => {
    const at = "2026-12-08T00:00:00Z";
    const row = (id: number, item_id: number, quantity_signed: number, reason: string, created_at = at) => ({ id, item_id, quantity_signed, reason, created_at });
    const opening = row(1, 5, 5, "receive", "2026-11-01T00:00:00Z");
    const moved = (groups: Awaited<ReturnType<typeof report>>["groups"]) =>
      Object.fromEntries(groups.map((g) => [g.key, [g.startQty, g.stockIn, g.stockOut, g.endQty]]));

    beforeEach(() => {
      db.tables.items = [item(5, "filling"), item(6, "filling")];
    });

    it("counts one sale made when used as 1 out and nothing in", async () => {
      db.tables.inventory_transactions = [opening, row(2, 6, -1, "sale"), row(3, 6, 1, "assemble"), row(4, 5, -1, "assemble")];
      expect(moved((await report()).groups)).toEqual({ filling: [5, 0, 1, 4] });
      expect(moved((await report("size", "filling")).groups)).toEqual({ M: [5, 0, 1, 4] });
    });

    it("counts a Stock in that converts as nothing in and nothing out of Fillings", async () => {
      db.tables.inventory_transactions = [opening, row(2, 6, 3, "assemble"), row(3, 5, -3, "assemble")];
      expect(moved((await report()).groups)).toEqual({ filling: [5, 0, 0, 5] });
    });

    it("shows both sides when the grouping keeps the two apart", async () => {
      db.tables.inventory_transactions = [opening, row(2, 6, 3, "assemble"), row(3, 5, -3, "assemble")];
      expect(moved((await report("type", "filling")).groups)).toEqual({ "Item 5": [5, 0, 3, 2], "Item 6": [0, 3, 0, 3] });
    });
  });

  it("keeps opening plus each group's change equal to closing", async () => {
    const { opening, closing, groups } = await report();
    expect(opening! + groups.reduce((sum, g) => sum + g.net, 0)).toBe(closing);
  });
});
