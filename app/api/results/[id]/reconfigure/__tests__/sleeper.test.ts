import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({ result: {} as Row, updates: [] as Row[] }));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/shop/customization-inventory", () => ({
  isCaseInventoryCategory: () => false,
  isProtectorInventoryCategory: () => false,
  itemMatchesPreferenceRole: () => true,
}));
vi.mock("@/lib/results/assigned-build", () => ({
  loadAssignedBuild: vi.fn().mockResolvedValue({ ok: true, shortages: [], pricing: { total: 200 } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      let update: Row | null = null;
      const wanted: Array<[string, unknown]> = [];
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => (wanted.push([c, v]), b),
        is: () => b,
        in: () => b,
        update: (p: Row) => ((update = p), b),
        maybeSingle: async () => ({ data: table === "mp_config_responses" ? { ...h.result } : null, error: null }),
        then: (res: (v: unknown) => unknown) => {
          if (table === "items") return Promise.resolve({ data: [{ id: 1, category: "cover" }, { id: 5, name: "Travel Pouch", category: "accessories" }], error: null }).then(res);
          if (table === "item_prices") return Promise.resolve({ data: [{ item_id: 5, msrp: 50 }], error: null }).then(res);
          if (update && wanted.some(([c, v]) => (h.result[c] ?? null) !== v)) {
            return Promise.resolve({ data: [], error: null }).then(res);
          }
          if (update) {
            h.updates.push(update);
            h.result = { ...h.result, ...update };
            return Promise.resolve({ data: [{ id: h.result.id }], error: null }).then(res);
          }
          return Promise.resolve({ data: [], error: null }).then(res);
        },
      };
      return b;
    },
  }),
}));

const { POST } = await import("@/app/api/results/[id]/reconfigure/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MUM = "22222222-2222-4222-8222-222222222222";
const THEIR_MUM = "33333333-3333-4333-8333-333333333333";

const reconfigure = (measurements: Row, more: Row = {}) =>
  POST(
    new Request(`https://x.test/api/results/${ID}/reconfigure`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assignedSize: "M",
        assignedTier: "premium",
        measurements,
        preferenceLines: [{ item_id: 1, quantity: 1, category: "cover" }],
        ...more,
      }),
    }),
    { params: Promise.resolve({ id: ID }) },
  );

beforeEach(() => {
  h.updates = [];
  h.result = {
    id: ID,
    status: "assigned",
    product_type: "pillow",
    order_id: null,
    filling_template_id: null,
    currency: "SGD",
    data: { name: "Mum", pillowFor: "other", sleeperId: MUM },
  };
});

describe("POST /api/results/[id]/reconfigure — who the pillow is for", () => {
  it("does not store another Customer's person sent with the measurements", async () => {
    expect((await reconfigure({ name: "Mum", pillowFor: "other", sleeperId: THEIR_MUM })).status).toBe(200);
    expect(h.updates[0].data).toEqual({ name: "Mum", pillowFor: "other" });
  });

  it("keeps the person already on the Result", async () => {
    expect((await reconfigure({ name: "Mum", pillowFor: "other", sleeperId: MUM })).status).toBe(200);
    expect(h.updates[0].data).toEqual({ name: "Mum", pillowFor: "other", sleeperId: MUM });
  });
});

describe("POST /api/results/[id]/reconfigure: discounts on add-on lines", () => {
  it("saves the discount Staff gave", async () => {
    const line = { item_id: 5, quantity: 1, discount: { kind: "percent", value: 20 } };
    expect((await reconfigure({}, { addonLines: [line] })).status).toBe(200);
    expect(h.updates[0].addon_lines).toEqual([line]);
  });

  it("refuses an amount more than its line, writing nothing", async () => {
    const res = await reconfigure({}, { addonLines: [{ item_id: 5, quantity: 1, discount: { kind: "amount", value: 60 } }] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("Travel Pouch");
    expect(h.updates).toEqual([]);
  });
});

describe("POST /api/results/[id]/reconfigure on a Dropped Result", () => {
  it("MONEY: does not write Staff's build over a customer's new submit that landed while it ran", async () => {
    const { loadAssignedBuild } = await import("@/lib/results/assigned-build");
    h.result = { ...h.result, status: "held", updated_at: "t1", suggested_size: "M" };
    vi.mocked(loadAssignedBuild).mockImplementationOnce(async () => {
      h.result = { ...h.result, suggested_size: "L", updated_at: "t2" };
      return { ok: true, shortages: [], pricing: { total: 200 } } as never;
    });
    const res = await reconfigure({});
    expect(res.status).toBe(409);
    expect(h.updates).toEqual([]);
    expect(h.result).toMatchObject({ suggested_size: "L", updated_at: "t2" });
  });
});
