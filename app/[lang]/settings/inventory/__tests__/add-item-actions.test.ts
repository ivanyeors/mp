import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Answer = { data: unknown; error: { code?: string; message: string } | null };

const db = vi.hoisted(() => ({ items: [] as Row[], transactions: [] as Row[], nextId: 100 }));

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async () => ({ permissions: new Set(["inventory", "costings"]) })),
  assertAnyAdmin: vi.fn(),
}));

const uniqueKey = (r: Row) => [r.category, r.size ?? "~", r.subtype ?? "~", r.name].join("|");
const onHand = (itemId: unknown) =>
  db.transactions.filter((t) => t.item_id === itemId).reduce((sum, t) => sum + Number(t.quantity_signed), 0);

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let op = "select";
      let payload: Row | Row[] | null = null;
      const run = async (): Promise<Answer> => {
        const match = (r: Row) => filters.every((f) => f(r));
        if (table === "items" && op === "insert") {
          const row = { id: db.nextId++, ...(payload as Row) };
          if (db.items.some((r) => uniqueKey(r) === uniqueKey(row))) {
            return { data: null, error: { code: "23505", message: "duplicate key" } };
          }
          db.items.push(row);
          return { data: [row], error: null };
        }
        if (table === "items" && op === "update") {
          const rows = db.items.filter(match);
          rows.forEach((r) => Object.assign(r, payload));
          return { data: rows, error: null };
        }
        if (table === "items") return { data: db.items.filter(match), error: null };
        if (table === "inventory_transactions" && op === "insert") {
          db.transactions.push(...([] as Row[]).concat(payload as Row | Row[]));
          return { data: null, error: null };
        }
        if (table === "inventory_balances") {
          const ids = [...new Set(db.transactions.map((t) => t.item_id))];
          return { data: ids.map((id) => ({ item_id: id, on_hand: onHand(id) })).filter(match), error: null };
        }
        return { data: null, error: null };
      };
      const first = async (): Promise<Answer> => {
        const answer = await run();
        return Array.isArray(answer.data) ? { ...answer, data: answer.data[0] ?? null } : answer;
      };
      const write = (kind: string) => (row: Row | Row[]) => {
        op = kind;
        payload = row;
        return q;
      };
      const q = {
        select: () => q,
        eq: (column: string, value: unknown) => {
          filters.push((r) => r[column] === value);
          return q;
        },
        is: (column: string, value: unknown) => {
          filters.push((r) => (r[column] ?? null) === value);
          return q;
        },
        insert: write("insert"),
        update: write("update"),
        upsert: write("upsert"),
        single: first,
        maybeSingle: first,
        then: (resolve: (v: Answer) => unknown, reject: (e: unknown) => unknown) => run().then(resolve, reject),
      };
      return q;
    },
  }),
}));

const { addInventoryItem } = await import("../actions");

beforeEach(() => {
  db.items = [];
  db.transactions = [];
  db.nextId = 100;
});

describe("addInventoryItem", () => {
  it("starts a deleted item it brings back at the stock typed, not the stock it was deleted with", async () => {
    const { item } = await addInventoryItem({ category: "cover", name: "Green Full", size: "M", initialStock: 8 });
    db.items.find((r) => r.id === item.id)!.is_active = false;

    const again = await addInventoryItem({ category: "cover", name: "Green Full", size: "M", initialStock: 8 });

    expect(again.item.id).toBe(item.id);
    expect(onHand(item.id)).toBe(8);
    expect(db.transactions.at(-2)).toMatchObject({ item_id: item.id, quantity_signed: -8, reason: "adjustment" });
  });

  it("writes no clearing row when the deleted item had no stock left", async () => {
    const { item } = await addInventoryItem({ category: "cover", name: "Green Full", size: "M", initialStock: 0 });
    db.items.find((r) => r.id === item.id)!.is_active = false;

    await addInventoryItem({ category: "cover", name: "Green Full", size: "M", initialStock: 3 });

    expect(db.transactions).toEqual([{ item_id: item.id, quantity_signed: 3, reason: "receive" }]);
  });

  it("stores no subtype, even when one is sent", async () => {
    const input = { category: "cover", name: "Green", size: "M", initialStock: 0, subtype: "Full Cover" } as Parameters<
      typeof addInventoryItem
    >[0];
    await addInventoryItem(input);
    expect(db.items[0]).toMatchObject({ name: "Green", size: "M", subtype: null });
  });

  it("refuses a size the name already has, whatever subtype the existing item carries", async () => {
    db.items.push({ id: 1, category: "cover", name: "Green", size: "M", subtype: "Full Cover", is_active: true });

    await expect(addInventoryItem({ category: "cover", name: "Green", size: "M", initialStock: 8 })).rejects.toThrow(
      "Green Cover already has size M. Stock in on it instead.",
    );
    expect(db.items).toHaveLength(1);
    expect(db.transactions).toEqual([]);
  });

  it("adds another size under the same name", async () => {
    db.items.push({ id: 1, category: "cover", name: "Full", size: "S", subtype: null, is_active: true });

    await addInventoryItem({ category: "cover", name: "Full", size: "M", initialStock: 8 });

    expect(db.items.map((r) => r.size)).toEqual(["S", "M"]);
  });
});
