import { fakeDeductOrderStock } from "@/lib/ecommerce/__tests__/deduct-order-stock.fake";

type Row = Record<string, unknown>;

export type ResultDbState = {
  db: Record<string, Row[]>;
  writes: Array<{ table: string; op: string }>;
  failCustomers: boolean;
  failSleepers: boolean;
  failInsert: Set<string>;
  failUpdate?: ((table: string, patch: Row) => string | null) | null;
  onInsert?: ((table: string) => void | Promise<void>) | null;
  atSleeperWrite: null | { stockRows: number; resultOrderId: unknown };
};

export function resultDbState(): ResultDbState {
  return { db: {}, writes: [], failCustomers: false, failSleepers: false, failInsert: new Set(), atSleeperWrite: null };
}

export const tick = () => new Promise((r) => setTimeout(r, 0));

class InsertRefused extends Error {}

export function fakeRpc(h: ResultDbState) {
  return async (fn: string, args: Row = {}) => {
    await tick();
    if (fn !== "deduct_order_stock") return { data: null, error: { message: `rpc ${fn} is not faked` } };
    if (h.failInsert.has("inventory_transactions")) {
      return { data: null, error: { message: "inventory_transactions insert refused" } };
    }
    const answer = fakeDeductOrderStock(h.db, args);
    if (answer.data === "deducted") h.writes.push({ table: "inventory_transactions", op: "insert" });
    return answer;
  };
}

export function fakeFrom(h: ResultDbState) {
  return function query(table: string) {
    let op = "select";
    let patch: Row | Row[] = {};
    let conflictCols: string[] = [];
    let columns = "";
    const filters: Array<(r: Row) => boolean> = [];
    const run = async (): Promise<Row[]> => {
      await tick();
      if (table === "customers" && h.failCustomers) throw new Error("connection reset");
      if (table === "customer_sleepers") {
        h.atSleeperWrite ??= {
          stockRows: h.db.inventory_transactions?.length ?? 0,
          resultOrderId: h.db.mp_config_responses?.[0]?.order_id,
        };
        if (h.failSleepers) throw new Error("connection reset");
      }
      if (op === "insert" && h.failInsert.has(table)) throw new InsertRefused(`${table} insert refused`);
      if (op === "update" && !Array.isArray(patch)) {
        const refused = h.failUpdate?.(table, patch);
        if (refused) throw new InsertRefused(refused);
      }
      if (op === "insert" && h.onInsert) await h.onInsert(table);
      const rows = (h.db[table] ??= []);
      if (op !== "select") h.writes.push({ table, op });
      if (op === "upsert") {
        const key = (r: Row) => conflictCols.map((c) => String(r[c])).join("#");
        const taken = new Set(rows.map(key));
        const fresh = (Array.isArray(patch) ? patch : [patch]).filter((r) => !taken.has(key(r)));
        rows.push(...fresh);
        return fresh;
      }
      if (op === "insert") {
        const inserted = (Array.isArray(patch) ? patch : [patch]).map((r) => ({
          id: `${table}-${rows.length + 1}`,
          ...r,
        }));
        rows.push(...inserted);
        return inserted;
      }
      if (op === "select" && table === "orders" && columns.includes("mp_config_responses")) {
        const inner = columns.includes("mp_config_responses!inner(");
        return rows
          .map((o) => ({
            ...o,
            order_items: (h.db.order_items ?? []).filter((i) => i.order_id === o.id),
            mp_config_responses: (h.db.mp_config_responses ?? []).filter((r) => r.order_id === o.id),
          }))
          .filter((o) => filters.every((f) => f(o)) && (!inner || o.mp_config_responses.length > 0));
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, patch));
      if (op === "delete") h.db[table] = rows.filter((r) => !hit.includes(r));
      return hit;
    };
    const settle = async () => {
      try {
        const data = await run();
        return { data, error: null, count: data.length };
      } catch (e) {
        if (e instanceof InsertRefused) return { data: null, error: { message: e.message } };
        throw e;
      }
    };
    const b = {
      select: (cols = "") => ((columns = cols), b),
      order: () => b,
      range: () => b,
      limit: () => b,
      not: (c: string) => (filters.push((r) => r[c] != null), b),
      update: (p: Row) => ((op = "update"), (patch = p), b),
      insert: (p: Row | Row[]) => ((op = "insert"), (patch = p), b),
      delete: () => ((op = "delete"), b),
      upsert: (p: Row | Row[], o: { onConflict: string; ignoreDuplicates?: boolean }) => (
        (op = "upsert"), (patch = p), (conflictCols = o.ignoreDuplicates ? o.onConflict.split(",") : []), b
      ),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
      neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), b),
      is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
      in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
      ilike: (c: string, v: string) => (
        filters.push((r) => String(r[c] ?? "").toLowerCase() === v.replace(/\\([\\%_*])/g, "$1").toLowerCase()), b
      ),
      maybeSingle: async () => {
        const { data, error } = await settle();
        return { data: data?.[0] ?? null, error };
      },
      single: async () => {
        const { data, error } = await settle();
        return { data: data?.[0] ?? null, error };
      },
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => settle().then(res, rej),
    };
    return b;
  };
}
