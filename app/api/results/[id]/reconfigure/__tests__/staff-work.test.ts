import { beforeEach, describe, expect, it, vi } from "vitest";
import { kindOfWork } from "@/lib/results/staff-work-record";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({ result: {} as Row, audit: vi.fn() }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn().mockResolvedValue(null),
  getAdminContext: async () => ({ userId: "auth-solo", email: "solo@mpillow.test", memberId: "m-solo" }),
}));
vi.mock("@/lib/auth/audit", () => ({ adminActionRecorded: h.audit, recordAdminAction: h.audit }));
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
          if (table === "items") return Promise.resolve({ data: [{ id: 1, category: "cover" }], error: null }).then(res);
          if (update && wanted.some(([c, v]) => (h.result[c] ?? null) !== v)) {
            return Promise.resolve({ data: [], error: null }).then(res);
          }
          if (update) {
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

const reconfigure = (body: Row = {}) =>
  POST(
    new Request(`https://x.test/api/results/${ID}/reconfigure`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        assignedSize: "M",
        assignedTier: "premium",
        measurements: { name: "Ada" },
        preferenceLines: [{ item_id: 1, quantity: 1, category: "cover" }],
        ...body,
      }),
    }),
    { params: Promise.resolve({ id: ID }) },
  );

const recorded = () => h.audit.mock.calls.map(([input]) => input as Row);

beforeEach(() => {
  h.audit.mockReset();
  h.audit.mockResolvedValue(true);
  h.result = {
    id: ID,
    status: "assigned",
    product_type: "pillow",
    order_id: null,
    filling_template_id: 3,
    currency: "SGD",
    paired_build_id: null,
    data: { name: "Ada" },
  };
});

describe("Reconfigure records Built work on the Result it changed", () => {
  it("writes result.reconfigure once, keyed by this Result, naming the Staff login", async () => {
    expect((await reconfigure()).status).toBe(200);
    expect(recorded()).toEqual([
      expect.objectContaining({
        action: "result.reconfigure",
        entityType: "mp_config_response",
        entityId: ID,
        actor: { userId: "auth-solo", email: "solo@mpillow.test", memberId: "m-solo" },
        before: { filling_template_id: 3 },
        after: expect.objectContaining({ status: "assigned", final_amount: 200 }),
      }),
    ]);
    expect(kindOfWork("result.reconfigure")).toBe("built");
  });

  it("a reconfigure refused before it saves records nothing", async () => {
    expect((await reconfigure({ assignedSize: 42 })).status).toBe(400);
    h.result = { ...h.result, order_id: "order-1" };
    expect((await reconfigure()).status).not.toBe(200);
    expect(recorded()).toEqual([]);
  });
});
