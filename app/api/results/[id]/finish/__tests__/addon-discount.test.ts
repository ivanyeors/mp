import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({ result: {} as Row, updates: [] as Row[], priced: [] as Row[] }));

const PAD = 3;
const CUSHION = 4;
const SPARE = 5;

vi.mock("@/lib/results/access", () => ({
  requireResultAccess: async () => ({ ok: true, mode: "owner" }),
  authorizeResultAccess: async () => true,
}));
vi.mock("@/lib/shop/customization-inventory", () => ({
  isCaseInventoryCategory: () => false,
  isProtectorInventoryCategory: () => false,
  itemMatchesPreferenceRole: () => true,
}));
vi.mock("@/lib/results/assigned-build", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/assigned-build")>()),
  loadAssignedBuild: async (_admin: unknown, row: Row) => {
    h.priced.push(row);
    return { ok: true, shortages: [], pricing: { total: 200 } };
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      let update: Row | null = null;
      const rows = (): Row[] => {
        if (table === "items") {
          return [
            { id: 1, category: "cover" },
            { id: 2, category: "case" },
            { id: PAD, category: "accessories" },
            { id: CUSHION, category: "accessories" },
            { id: SPARE, category: "pillow_case" },
          ];
        }
        if (table === "item_prices") return [PAD, CUSHION, SPARE].map((item_id) => ({ item_id, msrp: 50 }));
        if (table === "shipping_methods") return [{ id: "m", slug: "standard", rate_source: "flat", base_rate: 10, countries: ["SG"] }];
        if (table !== "mp_config_responses") return [];
        if (update) {
          h.updates.push(update);
          return [{ id: h.result.id }];
        }
        return [{ ...h.result }];
      };
      const b = {
        select: () => b,
        eq: () => b,
        is: () => b,
        in: () => b,
        order: () => b,
        update: (p: Row) => ((update = p), b),
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(res),
      };
      return b;
    },
  }),
}));

const { POST } = await import("@/app/api/results/[id]/finish/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const half = { kind: "percent", value: 50 };

async function finish(addonLines: unknown[]) {
  await POST(
    new Request(`https://x.test/api/results/${ID}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        preferenceLines: [
          { item_id: 1, quantity: 1, category: "cover" },
          { item_id: 2, quantity: 1, category: "case" },
        ],
        addonLines,
        shippingMethodId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        shippingAddress: { recipient: "Ada", line1: "1 Road", city: "Singapore", postal_code: "123456", country: "SG" },
      }),
    }),
    { params: Promise.resolve({ id: ID }) },
  );
  return h.updates[0]?.addon_lines;
}

beforeEach(() => {
  h.updates = [];
  h.priced = [];
  h.result = {
    id: ID,
    status: "assigned",
    source: "staff_assisted",
    product_type: "pillow",
    assigned_size: "M",
    assigned_tier: "premium",
    shipping_address: null,
    order_id: null,
    currency: "SGD",
    addon_lines: [
      { item_id: PAD, quantity: 1, discount: half },
      { item_id: SPARE, quantity: 2, discount: { kind: "amount", value: 10 } },
    ],
  };
});

describe("POST /api/results/[id]/finish: Staff's discounts on add-on lines", () => {
  const spare = { item_id: SPARE, quantity: 2, discount: { kind: "amount", value: 10 } };

  it("a line the customer keeps keeps its stored discount, and that is what is priced", async () => {
    expect(await finish([{ item_id: PAD, quantity: 1 }])).toEqual([{ item_id: PAD, quantity: 1, discount: half }, spare]);
    expect(h.priced[0].addon_lines).toEqual([{ item_id: PAD, quantity: 1, discount: half }, spare]);
  });

  it("the customer cannot add, raise or move one", async () => {
    expect(
      await finish([
        { item_id: PAD, quantity: 1, discount: { kind: "percent", value: 100 } },
        { item_id: CUSHION, quantity: 1, discount: half },
      ]),
    ).toEqual([{ item_id: PAD, quantity: 1, discount: half }, { item_id: CUSHION, quantity: 1 }, spare]);
  });

  it("a line the customer drops takes its discount with it", async () => {
    expect(await finish([{ item_id: CUSHION, quantity: 1 }])).toEqual([{ item_id: CUSHION, quantity: 1 }, spare]);
  });
});
