import { beforeEach, describe, expect, it, vi } from "vitest";

type OrderFixture = {
  id: string;
  status: string;
  paid_at: string | null;
  needs_attention: boolean;
  created_at: string;
};
type ResultFixture = {
  id: string;
  order_id: string | null;
  status: string;
  product_type: string | null;
  source: string | null;
  paired_build_id: string | null;
  assigned_size: string | null;
  assigned_tier: string | null;
  assigned_length: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
};

const db: { orders: OrderFixture[]; results: ResultFixture[] } = { orders: [], results: [] };

type Filter = (row: Record<string, unknown>) => boolean;

function ordersQuery() {
  const filters: Filter[] = [];
  let select = "";
  let head = false;
  let range: [number, number] | null = null;
  const q = {
    select(columns: string, opts?: { head?: boolean }) {
      select = columns;
      head = Boolean(opts?.head);
      return q;
    },
    eq(col: string, value: unknown) {
      filters.push((r) => r[col] === value);
      return q;
    },
    in(col: string, values: unknown[]) {
      filters.push((r) => values.includes(r[col]));
      return q;
    },
    not(col: string, op: string, value: unknown) {
      if (op !== "is" || value !== null) throw new Error(`fake: unsupported not(${col}, ${op})`);
      filters.push((r) => r[col] != null);
      return q;
    },
    order() {
      return q;
    },
    range(from: number, to: number) {
      range = [from, to];
      return q;
    },
    then(resolve: (v: unknown) => void) {
      const embed = /mp_config_responses(!inner)?\(/.exec(select);
      let rows = db.orders
        .map((o) => ({
          ...o,
          order_items: [{ quantity: 1 }],
          ...(embed ? { mp_config_responses: db.results.filter((r) => r.order_id === o.id) } : {}),
        }))
        .filter((r) => filters.every((f) => f(r)));
      if (embed?.[1]) rows = rows.filter((r) => (r.mp_config_responses ?? []).length > 0);
      const count = rows.length;
      if (range) rows = rows.slice(range[0], range[1] + 1);
      resolve({ data: head ? null : rows, count, error: null });
    },
  };
  return q;
}

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      if (table !== "orders") throw new Error(`fake: unexpected table ${table}`);
      return ordersQuery();
    },
  }),
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => null }));

const { listAdminOrders } = await import("../orders-list");
const { GET: inProgressCountRoute } = await import("@/app/api/shop/orders/in-progress-count/route");
const { ORDERS_IN_PROGRESS_HREF, parseOrderStatusFilter } = await import("@/lib/ecommerce/order-status-filter");

async function sidebarCount(): Promise<number> {
  const res = await inProgressCountRoute();
  expect(res.status).toBe(200);
  return ((await res.json()) as { count: number }).count;
}
async function sidebarLinkTotal(): Promise<number> {
  const query = Object.fromEntries(new URL(ORDERS_IN_PROGRESS_HREF, "http://x").searchParams);
  const status = parseOrderStatusFilter(query.status);
  return (await list({ ...query, ...(status === "all" ? {} : { status }) })).total;
}

const order = (id: string, over: Partial<OrderFixture> = {}): OrderFixture => ({
  id,
  status: "confirmed",
  paid_at: "2026-12-01T00:00:00Z",
  needs_attention: false,
  created_at: "2026-12-01T00:00:00Z",
  ...over,
});
const result = (id: string, orderId: string | null, over: Partial<ResultFixture> = {}): ResultFixture => ({
  id,
  order_id: orderId,
  status: "captured",
  product_type: "pillow",
  source: "online_purchase",
  paired_build_id: null,
  assigned_size: "M",
  assigned_tier: "premium",
  assigned_length: null,
  suggested_size: null,
  suggested_tier: null,
  suggested_length: null,
  ...over,
});

async function list(params: Record<string, string>) {
  const res = await listAdminOrders({ limit: "100", ...params }, { canSeeCost: false });
  if (res.status !== 200) throw new Error(JSON.stringify(res.body));
  return res.body;
}
const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

beforeEach(() => {
  db.orders = [
    order("stock-confirmed"),
    order("stock-shipped", { status: "shipped" }),
    order("custom-confirmed"),
    order("custom-shipped", { status: "shipped" }),
    order("paired-confirmed"),
    order("flagged-paid", { needs_attention: true }),
    order("flagged-custom-paid", { needs_attention: true, status: "processing" }),
    order("flagged-unpaid", { needs_attention: true, status: "pending", paid_at: null }),
    order("in-store-awaiting-mark-paid", { needs_attention: true, status: "pending", paid_at: null }),
    order("declined-only", { status: "pending", paid_at: null }),
    order("expired-only", { status: "pending", paid_at: null }),
    order("cancelled-only", { status: "cancelled", paid_at: null }),
    order("stock-with-blank-result"),
  ];
  db.results = [
    result("r1", "custom-confirmed"),
    result("r2", "custom-shipped", { assigned_size: "L", assigned_tier: "basic" }),
    result("anchor", "paired-confirmed", { paired_build_id: "anchor" }),
    result("companion", "paired-confirmed", { product_type: "bolster", paired_build_id: "anchor", assigned_size: null, assigned_tier: null, assigned_length: "medium" }),
    result("r3", "flagged-custom-paid"),
    result("r4", "in-store-awaiting-mark-paid", { status: "awaiting_payment", source: "staff_assisted" }),
    result("unlinked", null),
    result("declined", "declined-only", { status: "declined" }),
    result("expired", "expired-only", { status: "expired" }),
    result("cancelled", "cancelled-only", { status: "cancelled" }),
    result("blank-manual", "stock-with-blank-result", {
      status: "held",
      source: "manual",
      product_type: null,
      assigned_size: null,
      assigned_tier: null,
    }),
  ];
});

describe("Custom builds filter", () => {
  it("returns Orders that carry a Result and no others, an ended or blank Result included", async () => {
    const body = await list({ custom: "1" });
    expect(ids(body.rows)).toEqual(
      [
        "custom-confirmed",
        "custom-shipped",
        "flagged-custom-paid",
        "in-store-awaiting-mark-paid",
        "paired-confirmed",
        "declined-only",
        "expired-only",
        "cancelled-only",
        "stock-with-blank-result",
      ].sort(),
    );
    expect(body.total).toBe(9);
    expect(ids(body.rows)).not.toContain("stock-confirmed");
  });

  it("shows no spec line for an Order whose only Result ended, or whose Result carries no build", async () => {
    const spec = Object.fromEntries((await list({ custom: "1" })).rows.map((r) => [r.id, r.build_spec]));
    expect(spec["declined-only"]).toBeNull();
    expect(spec["expired-only"]).toBeNull();
    expect(spec["cancelled-only"]).toBeNull();
    expect(spec["stock-with-blank-result"]).toBeNull();
  });

  it("combines with the status filter", async () => {
    const confirmed = await list({ custom: "1", status: "confirmed" });
    expect(ids(confirmed.rows)).toEqual(["custom-confirmed", "paired-confirmed", "stock-with-blank-result"]);
    const shipped = await list({ custom: "1", status: "shipped" });
    expect(ids(shipped.rows)).toEqual(["custom-shipped"]);
  });

  it("off, lists stock Orders too", async () => {
    const body = await list({});
    expect(body.total).toBe(db.orders.length);
  });

  it("gives each custom row its build spec, one line for a Paired build", async () => {
    const body = await list({ custom: "1" });
    const spec = Object.fromEntries(body.rows.map((r) => [r.id, r.build_spec]));
    expect(spec["custom-confirmed"]).toBe("Mpillow Premium, size M");
    expect(spec["custom-shipped"]).toBe("Mpillow Basic, size L");
    expect(spec["paired-confirmed"]).toBe("Mpillow Premium, size M + Mbolster, medium length");
    const all = await list({});
    expect(all.rows.find((r) => r.id === "stock-confirmed")?.build_spec).toBeNull();
  });
});

describe("Needs attention filter", () => {
  it("lists every flagged Order, with and without a status", async () => {
    expect(ids((await list({ attention: "1" })).rows)).toEqual(
      ["flagged-custom-paid", "flagged-paid", "flagged-unpaid", "in-store-awaiting-mark-paid"].sort(),
    );
    expect(ids((await list({ attention: "1", status: "processing" })).rows)).toEqual(["flagged-custom-paid"]);
    expect(ids((await list({ attention: "1", custom: "1", status: "pending" })).rows)).toEqual(["in-store-awaiting-mark-paid"]);
  });

  it("paid only leaves out unpaid flagged Orders and in-store ones awaiting Mark as paid", async () => {
    expect(ids((await list({ attention: "paid" })).rows)).toEqual(["flagged-custom-paid", "flagged-paid"]);
  });
});

describe("Orders in progress sidebar count", () => {
  const inProgress = [
    "custom-confirmed",
    "custom-shipped",
    "declined-only",
    "expired-only",
    "flagged-custom-paid",
    "flagged-paid",
    "flagged-unpaid",
    "in-store-awaiting-mark-paid",
    "paired-confirmed",
    "stock-confirmed",
    "stock-shipped",
    "stock-with-blank-result",
  ];

  it("counts every Order from Pending to Shipped, and its link lists exactly those", async () => {
    expect(ORDERS_IN_PROGRESS_HREF).toBe("/settings/orders?status=in_progress");
    const count = await sidebarCount();
    expect(count).toBe(inProgress.length);
    expect(await sidebarLinkTotal()).toBe(count);
    expect(ids((await list({ status: "in_progress" })).rows)).toEqual([...inProgress].sort());
  });

  it("leaves out cancelled, and drops an Order once it is delivered", async () => {
    expect(ids((await list({ status: "in_progress" })).rows)).not.toContain("cancelled-only");
    db.orders.find((o) => o.id === "stock-shipped")!.status = "delivered";
    expect(await sidebarCount()).toBe(inProgress.length - 1);
    expect(await sidebarLinkTotal()).toBe(inProgress.length - 1);
  });

  it("keeps an Order as it moves from Pending through Processing to Shipped", async () => {
    const o = db.orders.find((x) => x.id === "flagged-unpaid")!;
    for (const status of ["pending", "confirmed", "processing", "shipped"]) {
      o.status = status;
      expect(await sidebarCount()).toBe(inProgress.length);
    }
  });

  it("reads the status filter from the URL only when it is a listed status or in_progress", () => {
    expect(parseOrderStatusFilter("in_progress")).toBe("in_progress");
    expect(parseOrderStatusFilter("confirmed")).toBe("confirmed");
    expect(parseOrderStatusFilter("paid")).toBe("all");
    expect(parseOrderStatusFilter(undefined)).toBe("all");
  });
});
