import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import type { Permission } from "@/lib/auth/permissions";

type Row = Record<string, unknown>;

const PRODUCT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VARIANT = { id: "v1", product_id: PRODUCT_ID, title: "M", price: 39, cost_price: 12.5, is_active: true };

const h = vi.hoisted(() => ({
  permissions: new Set<string>(),
  inserts: [] as Row[],
  updates: [] as Row[],
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async (permission: string) =>
    h.permissions.has(permission) ? null : NextResponse.json({ error: "You don't have permission to change this" }, { status: 403 }),
  ),
  adminCanSeeCost: vi.fn(async () => h.permissions.has("costings")),
  adminCanSetCost: vi.fn(async () => h.permissions.has("costings-edit")),
}));
vi.mock("@/lib/stripe/sync", () => ({ syncProductToStripeSafe: vi.fn(async () => undefined) }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from(table: string) {
      let columns = "*";
      let op = "select";
      let payload: Row | null = null;
      const answer = async () => {
        if (table === "products" && columns === "is_auto_generated") return { data: { is_auto_generated: false }, error: null };
        if (op === "insert") {
          h.inserts.push(payload!);
          return { data: { id: "v2", ...payload }, error: null };
        }
        if (op === "update") {
          h.updates.push(payload!);
          return { data: { ...VARIANT, ...payload }, error: null };
        }
        return { data: [{ ...VARIANT }], error: null };
      };
      const q = {
        select: (cols = "*") => {
          if (op === "select") columns = cols;
          return q;
        },
        insert: (row: Row) => ((op = "insert"), (payload = row), q),
        update: (row: Row) => ((op = "update"), (payload = row), q),
        eq: () => q,
        order: () => q,
        single: answer,
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => answer().then(resolve, reject),
      };
      return q;
    },
  }),
}));

const variantsRoute = await import("@/app/api/shop/products/[id]/variants/route");
const variantRoute = await import("@/app/api/shop/products/[id]/variants/[variantId]/route");

const SEES_COST: Permission[] = ["products", "products-edit", "costings"];
const productParams = { params: Promise.resolve({ id: PRODUCT_ID }) };
const variantParams = { params: Promise.resolve({ id: PRODUCT_ID, variantId: "v1" }) };
const send = (method: "POST" | "PATCH", body: Row) =>
  new Request("http://x/api/shop/products/variants", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  h.inserts = [];
  h.updates = [];
  h.permissions = new Set(SEES_COST);
});

describe("a role that sees cost in Costings but cannot change it", () => {
  it("still reads each variant's cost", async () => {
    const res = await variantsRoute.GET(new Request("http://x"), productParams);
    expect(res.status).toBe(200);
    expect((await res.json()).rows[0].cost_price).toBe(12.5);
  });

  it.each([14, 0])("is refused a new variant that carries a cost of %s, and nothing is written", async (cost) => {
    const res = await variantsRoute.POST(send("POST", { title: "L", price: 45, cost_price: cost }), productParams);
    expect(res.status).toBe(403);
    expect(h.inserts).toEqual([]);
  });

  it("adds a variant without writing a cost_price column", async () => {
    const res = await variantsRoute.POST(send("POST", { title: "L", price: 45 }), productParams);
    expect(res.status).toBe(200);
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).not.toHaveProperty("cost_price");
  });

  it.each([3, 0])("is refused an edit that sets a cost of %s, and nothing is written", async (cost) => {
    const res = await variantRoute.PATCH(send("PATCH", { title: "M", cost_price: cost }), variantParams);
    expect(res.status).toBe(403);
    expect(h.updates).toEqual([]);
  });

  it("keeps the stored cost when an edit clears it", async () => {
    const res = await variantRoute.PATCH(send("PATCH", { title: "Medium", cost_price: null }), variantParams);
    expect(res.status).toBe(200);
    expect(h.updates).toEqual([{ title: "Medium" }]);
  });

  it("with costings-edit, sets and clears the cost", async () => {
    h.permissions = new Set([...SEES_COST, "costings-edit"]);
    expect((await variantsRoute.POST(send("POST", { title: "L", price: 45, cost_price: 14 }), productParams)).status).toBe(200);
    expect(h.inserts[0]!.cost_price).toBe(14);
    await variantRoute.PATCH(send("PATCH", { cost_price: null }), variantParams);
    expect(h.updates).toEqual([{ cost_price: null }]);
  });
});
