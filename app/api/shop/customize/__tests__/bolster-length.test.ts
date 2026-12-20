import { beforeEach, describe, expect, it, vi } from "vitest";

import { mbolsterSeedGraph } from "@/lib/rules-engine/seeds";
import type { RuleGraphRow } from "@/lib/rules-engine/types";

const h = vi.hoisted(() => ({
  graph: null as unknown,
  rows: {} as Record<string, unknown[]>,
  single: {} as Record<string, unknown>,
}));

vi.mock("@/lib/rules-engine/persist", async (orig) => ({
  ...(await orig<typeof import("@/lib/rules-engine/persist")>()),
  getLatestPublished: vi.fn(async (flow: string) => (flow === "mbolster" ? h.graph : null)),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "limit", "in", "or", "is", "not", "neq"]) b[m] = () => b;
      b.maybeSingle = async () => ({ data: h.single[table] ?? null, error: null });
      b.single = async () => ({ data: h.single[table] ?? null, error: null });
      b.then = (resolve: (v: unknown) => unknown) => resolve({ data: h.rows[table] ?? [], error: null });
      return b;
    },
  }),
}));

const { POST: customize } = await import("@/app/api/shop/customize/route");

const recommend = async (body: Record<string, unknown>) => {
  const res = await customize(
    new Request("https://x.test/api/shop/customize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bolster_preferences: { height_cm: 170, sleep_position: "side" }, ...body }),
    }),
  );
  expect(res.status).toBe(200);
  return res.json();
};

beforeEach(() => {
  h.graph = {
    id: "graph-mbolster",
    flow: "mbolster",
    version: 1,
    status: "published",
    graph: mbolsterSeedGraph({ short: "t-s", medium: "t-m", long: "t-l" }),
    author_id: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    published_at: "2026-12-01T00:00:00Z",
  } satisfies RuleGraphRow;
  h.rows = {
    products: [{ id: "prod-bolster", slug: "mbolster", product_type: "bolster" }],
    product_variants: [
      { id: "v-short", product_id: "prod-bolster", price: 130, currency: "SGD", title: "Mbolster Short", sku: null, option1: "short" },
      { id: "v-medium", product_id: "prod-bolster", price: 190, currency: "SGD", title: "Mbolster Medium", sku: null, option1: "medium" },
      { id: "v-long", product_id: "prod-bolster", price: 230, currency: "SGD", title: "Mbolster Long", sku: null, option1: "long" },
    ],
    items: [
      { id: 64, category: "bolster_case", subtype: null, name: "Camel", size: "S" },
      { id: 85, category: "bolster_case", subtype: null, name: "Camel", size: "M" },
      { id: 86, category: "bolster_case", subtype: null, name: "Camel", size: "L" },
    ],
    bolster_buildable: [
      { bolster_variant: "short", buildable: 1 },
      { bolster_variant: "medium", buildable: 2 },
      { bolster_variant: "long", buildable: 3 },
    ],
  };
  h.single = { bolster_length_config: { default_filling_template_id: 77 } };
});

describe("the Mbolster recommendation at a length Staff picked", () => {
  it("sizes from height, then serves the picked length's own price, cases and stock", async () => {
    const asked = await recommend({});
    const recommended = asked.recommended_bolster_variant as string;
    expect(asked.bolster_variant).toBe(recommended);
    const picked = recommended === "long" ? "short" : "long";

    const body = await recommend({ length: picked });
    expect(body.bolster_variant).toBe(picked);
    expect(body.recommended_bolster_variant).toBe(recommended);
    expect(body.variant).toMatchObject({ id: `v-${picked}`, price: picked === "long" ? 230 : 130 });
    expect(body.components.cases.map((c: { item_id: number }) => c.item_id)).toEqual([picked === "long" ? 86 : 64]);
    expect(body.composed_buildable).toBe(picked === "long" ? 3 : 1);
    expect(body.default_template_id).toBe(77);
  });

  it("prices every length from its own Variant, whatever order the Variants come in", async () => {
    h.rows.product_variants = [...h.rows.product_variants].reverse();
    for (const [length, price] of [["short", 130], ["medium", 190], ["long", 230]] as const) {
      expect((await recommend({ length })).variant.price).toBe(price);
    }
  });

  it("refuses a length the shop does not sell", async () => {
    const res = await customize(
      new Request("https://x.test/api/shop/customize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bolster_preferences: { height_cm: 170, sleep_position: "side" }, length: "xl" }),
      }),
    );
    expect(res.status).toBe(400);
  });
});
