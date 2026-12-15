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
      const b = {
        select: () => b,
        eq: () => b,
        is: () => b,
        in: () => b,
        update: (p: Row) => ((update = p), b),
        maybeSingle: async () => ({ data: table === "mp_config_responses" ? { ...h.result } : null, error: null }),
        then: (res: (v: unknown) => unknown) => {
          if (table === "items") return Promise.resolve({ data: [{ id: 1, category: "cover" }], error: null }).then(res);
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

const reconfigure = (measurements: Row) =>
  POST(
    new Request(`https://x.test/api/results/${ID}/reconfigure`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assignedSize: "M",
        assignedTier: "premium",
        measurements,
        preferenceLines: [{ item_id: 1, quantity: 1, category: "cover" }],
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
