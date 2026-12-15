type Row = Record<string, unknown>;
type Filter = (r: Row) => boolean;

type DbError = { message: string; code?: string };

export type FakeDb = {
  tables: Record<string, Row[]>;
  from: (table: string) => Query;
  before?: (op: "insert" | "update" | "upsert" | "delete", table: string, row: Row | null) => DbError | void;
  onSelect?: (table: string, columns: string) => DbError | void;
};

const sleeperKey = (r: Row) => `${String(r.customer_id)}|${String(r.name ?? "").trim().toLowerCase()}`;

function uniqueSleeperName(rows: Row[]): DbError | null {
  const keys = rows.map(sleeperKey);
  return new Set(keys).size === keys.length
    ? null
    : { message: 'duplicate key value violates unique constraint "customer_sleepers_name_idx"', code: "23505" };
}

class Query implements PromiseLike<{ data: unknown; error: null | DbError }> {
  private filters: Filter[] = [];
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: Row | null = null;
  private conflict: string[] = [];
  private returning = false;
  private one: "single" | "maybe" | null = null;
  private columns = "*";

  constructor(
    private db: FakeDb,
    private table: string,
  ) {}

  private rows() {
    return (this.db.tables[this.table] ??= []);
  }

  select(columns = "*") {
    if (this.op !== "select") this.returning = true;
    else this.columns = columns;
    return this;
  }
  insert(row: Row) {
    this.op = "insert";
    this.payload = row;
    return this;
  }
  update(row: Row) {
    this.op = "update";
    this.payload = row;
    return this;
  }
  upsert(row: Row, opts: { onConflict: string }) {
    this.op = "upsert";
    this.payload = row;
    this.conflict = opts.onConflict.split(",");
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push((r) => r[col] === v);
    return this;
  }
  is(col: string, v: null) {
    this.filters.push((r) => (r[col] ?? null) === v);
    return this;
  }
  in(col: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[col]));
    return this;
  }
  order() {
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }

  private run(): { data: unknown; error: null | DbError } {
    if (this.op === "select") {
      const refused = this.db.onSelect?.(this.table, this.columns);
      if (refused) return { data: null, error: refused };
    } else {
      const refused = this.db.before?.(this.op, this.table, this.payload);
      if (refused) return { data: null, error: refused };
    }
    const snapshot = this.rows().map((r) => ({ ...r }));
    const result = this.apply();
    if (this.table === "customer_sleepers") {
      const clash = uniqueSleeperName(this.rows());
      if (clash) {
        this.db.tables[this.table] = snapshot;
        return { data: null, error: clash };
      }
    }
    return result;
  }

  private apply(): { data: unknown; error: null | DbError } {
    const rows = this.rows();
    const match = (r: Row) => this.filters.every((f) => f(r));
    let out: Row[];
    if (this.op === "insert") {
      const row = { id: crypto.randomUUID(), ...this.payload };
      rows.push(row);
      out = [row];
    } else if (this.op === "upsert") {
      const row = this.payload as Row;
      const at = rows.findIndex((r) => this.conflict.every((c) => (r[c] ?? null) === (row[c] ?? null)));
      if (at >= 0) rows[at] = { ...rows[at], ...row };
      else rows.push({ ...row });
      out = [row];
    } else if (this.op === "update") {
      out = rows.filter(match);
      for (const r of out) Object.assign(r, this.payload);
    } else if (this.op === "delete") {
      out = rows.filter(match);
      this.db.tables[this.table] = rows.filter((r) => !match(r));
    } else {
      out = rows.filter(match);
    }
    const data = this.one ? (out[0] ?? null) : this.op === "select" || this.returning ? out : null;
    if (this.one === "single" && !out[0]) return { data: null, error: { message: "no row" } };
    return { data, error: null };
  }

  then<T1, T2>(ok?: ((v: { data: unknown; error: null | DbError }) => T1 | PromiseLike<T1>) | null, bad?: ((e: unknown) => T2 | PromiseLike<T2>) | null) {
    return Promise.resolve(this.run()).then(ok, bad);
  }
}

export function fakeDb(tables: Record<string, Row[]>): FakeDb {
  const db: FakeDb = { tables, from: (table: string) => new Query(db, table) };
  return db;
}
