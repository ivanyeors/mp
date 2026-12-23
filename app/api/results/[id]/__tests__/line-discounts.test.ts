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
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => null }));
vi.mock("@/lib/auth/admin", () => ({
  requireAnyAdmin: async () => new Response(null, { status: 401 }),
}));
vi.mock("@/lib/config-upload", () => ({ listConfigUploads: async () => [] }));
vi.mock("@/lib/results/composed-sellable", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/composed-sellable")>()),
  loadComposedSellable: async () => ({
    ok: true,
    sellable: {
      bomLines: [
        { item_id: 21, quantity: 1, category: "cover" },
        { item_id: 31, quantity: 1, category: "case" },
      ],
      msrpByFamily: { "": 300 },
      defaultCover: { item_id: 21, msrp: 20 },
      defaultCase: { item_id: 31, msrp: 30 },
      caseOptions: [],
      coverOptions: [],
      currency: "SGD",
    },
  }),
}));
vi.mock("@/lib/pricing/service-lines", async (orig) => ({
  ...(await orig<typeof import("@/lib/pricing/service-lines")>()),
  loadResultServiceLines: async () => [],
}));
vi.mock("@/lib/ecommerce/tax", async (orig) => {
  const real = await orig<typeof import("@/lib/ecommerce/tax")>();
  return { ...real, resolveTaxRuleForRegion: async () => real.SG_GST_RULE };
});

const { GET } = await import("@/app/api/results/[id]/route");
const { POST: reorder } = await import("@/app/api/results/[id]/reorder/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ id: ID }) };

const seed = (extra: Row) => {
  const items = [
    { id: 21, name: "Cotton Cover", category: "cover", msrp: 20 },
    { id: 31, name: "Pillow Case", category: "case", msrp: 30 },
    { id: 41, name: "Travel Pouch", category: "accessories", msrp: 25 },
    { id: 55, name: "6D", category: "filling", msrp: 12 },
  ];
  h.writes = [];
  h.db = {
    mp_config_responses: [
      {
        id: ID,
        access_token: TOKEN,
        source: "online_purchase",
        product_type: "pillow",
        assigned_size: "M",
        assigned_tier: "premium",
        filling_template_id: null,
        preference_lines: [
          { item_id: 21, quantity: 1, category: "cover" },
          { item_id: 31, quantity: 1, category: "case" },
        ],
        addon_lines: [
          { item_id: 41, quantity: 2, discount: { kind: "amount", value: 15 } },
          { item_id: 55, quantity: 1, discount: { kind: "percent", value: 100 } },
        ],
        shipping_method: "standard",
        shipping_address: { line1: "1 Road", city: "Singapore", postal_code: "123456", country: "SG" },
        shipping_rate: null,
        currency: "SGD",
        customer_email: "ada@example.com",
        measured_by_type: "by_user",
        final_amount: 374.05,
        payment_intent_id: null,
        ...extra,
      },
    ],
    result_filling_placements: [
      { result_id: ID, section: "center", sub_section: "front", slot: 1, item_id: 55, row_index: null, offset_x_mm: null, offset_y_mm: null },
    ],
    items: items.map((i) => ({ id: i.id, name: i.name, category: i.category, subtype: null, price_family: null })),
    item_prices: items.map((i) => ({ item_id: i.id, msrp: i.msrp, cost_price: 2 })),
    inventory_balances: items.map((i) => ({ item_id: i.id, on_hand: 50 })),
    shipping_methods: [{ id: "ship-1", slug: "standard", base_rate: 8, free_above: null, is_active: true }],
  };
};

beforeEach(() => vi.clearAllMocks());

describe("GET /api/results/[id]: Staff's discounts on add-on lines", () => {
  it("gives the customer the list price, what came off, and the total after it", async () => {
    seed({ status: "assigned" });
    const res = await GET(new Request(`https://x.test/api/results/${ID}?token=${TOKEN}`), params);
    expect(res.status).toBe(200);
    const { build } = (await res.json()).result;
    expect(build.pricing).toMatchObject({ subtotal: 362, lineDiscounts: 27, shipping: 8, tax: 30.15, total: 373.15 });
    expect(build.addons).toEqual(["Travel Pouch ×2 (SGD 15.00 off)", "6D ×1 (Free)"]);
  });
});

describe("POST /api/results/[id]/reorder: Staff's discounts on add-on lines", () => {
  it("MONEY: carries the add-ons and quantities without their discounts, priced at list", async () => {
    seed({ status: "expired" });
    const res = await reorder(
      new Request(`https://x.test/api/results/${ID}/reorder`, { method: "POST", body: JSON.stringify({ token: TOKEN }) }),
      params,
    );
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    const [source, fresh] = h.db.mp_config_responses;
    expect(fresh.addon_lines).toEqual([
      { item_id: 41, quantity: 2 },
      { item_id: 55, quantity: 1 },
    ]);
    expect(body).toMatchObject({ resultId: fresh.id, total: 402.58, priceChanged: true });
    expect(fresh.final_amount).toBe(402.58);
    expect((source.addon_lines as Row[])[0].discount).toEqual({ kind: "amount", value: 15 });
  });
});
