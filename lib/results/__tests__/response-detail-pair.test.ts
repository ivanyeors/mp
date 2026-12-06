import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  queried: [] as string[],
  filters: [] as string[],
  update: vi.fn(),
  recommend: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      h.queried.push(table);
      const eqs: Array<[string, unknown]> = [];
      const neqs: Array<[string, unknown]> = [];
      const rows = () =>
        (h.tables[table] ?? []).filter(
          (r) => eqs.every(([k, v]) => r[k] === v) && neqs.every(([k, v]) => r[k] !== v),
        );
      const q = {
        select: () => q,
        order: () => q,
        eq: (k: string, v: unknown) => (eqs.push([k, v]), h.filters.push(`${table}.${k}`), q),
        neq: (k: string, v: unknown) => (neqs.push([k, v]), q),
        update: (...args: unknown[]) => (h.update(table, ...args), q),
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: rows(), error: null }),
      };
      return q;
    },
  }),
}));
vi.mock("@/lib/discovery-source", () => ({
  getDiscoverySourceCatalog: vi.fn().mockResolvedValue([]),
  resolveDiscoverySourceLabel: () => null,
}));
vi.mock("@/lib/rules-engine", async (orig) => ({
  ...(await orig<typeof import("@/lib/rules-engine")>()),
  recommendWithEngine: h.recommend,
}));

const { loadMpConfigResponseDetail } = await import("@/lib/results/admin/response-detail");

const ANCHOR = "00000000-0000-4000-a000-000000000001";
const BOLSTER = "00000000-0000-4000-a000-000000000002";
const LONE_BOLSTER = "00000000-0000-4000-a000-000000000003";
const LONE_PILLOW = "00000000-0000-4000-a000-000000000004";
const ORDER_BOLSTER = "00000000-0000-4000-a000-000000000005";

const mbolsterRecord = {
  graphVersionId: "g1",
  flow: "mbolster",
  entryFlow: "mbolster",
  finalFlow: "mbolster",
  size: "medium",
  templateId: null,
  tierSuggestion: null,
  soldTier: null,
  flowRoute: null,
  flowRouteDecision: null,
  firedTerminals: [],
  trace: [
    { nodeId: "in-height", type: "input", detail: "height_cm" },
    { nodeId: "rng-height", type: "range", detail: "band:medium" },
    { nodeId: "sz-medium", type: "size-output", detail: "medium" },
  ],
  usedFallback: false,
  usedLegacyBootstrap: false,
};

const anchorAnswers = { name: "Mei Lin Tan", gender: "female", shoulderLength: "43.18" };

beforeEach(() => {
  vi.clearAllMocks();
  h.queried = [];
  h.filters = [];
  h.tables = {
    mp_config_responses: [
      {
        id: ANCHOR,
        data: anchorAnswers,
        status: "held",
        product_type: "pillow",
        suggested_size: "M",
        suggested_tier: "premium",
        assigned_size: null,
        assigned_tier: null,
        paired_build_id: ANCHOR,
        recommendation_record: { flow: "premium-mpillow", size: "M" },
      },
      {
        id: BOLSTER,
        data: { height_cm: 170, sleep_position: "side" },
        status: "held",
        product_type: "bolster",
        suggested_length: "medium",
        assigned_length: null,
        preference_lines: [{ item_id: 91, quantity: 1, category: "case" }],
        filling_template_id: 7,
        paired_build_id: ANCHOR,
        recommendation_record: mbolsterRecord,
      },
      {
        id: LONE_BOLSTER,
        data: {},
        status: "held",
        product_type: "bolster",
        suggested_length: "long",
        paired_build_id: null,
        recommendation_record: null,
      },
      {
        id: ORDER_BOLSTER,
        data: { name: "Kai Lim", shoulderLength: "", height: "165", sleep_position: "back", online_recommended_size: "M" },
        status: null,
        source: "online_bolster_customization",
        product_type: null,
        order_id: null,
        paired_build_id: null,
        recommendation_record: null,
      },
      {
        id: LONE_PILLOW,
        data: anchorAnswers,
        status: "held",
        product_type: "pillow",
        paired_build_id: null,
        recommendation_record: null,
      },
    ],
    items: [{ id: 91, name: "Linen case" }],
    bom_templates: [{ id: 7, name: "Bolster medium standard" }],
    result_bolster_filling_placements: [
      { result_id: BOLSTER, slot: 1 },
      { result_id: BOLSTER, slot: 2 },
      { result_id: BOLSTER, slot: 3 },
    ],
  };
  h.recommend.mockResolvedValue({ ...mbolsterRecord, flow: "premium-mpillow", size: "M", soldTier: "premium" });
});

const load = async (id: string) => {
  const result = await loadMpConfigResponseDetail(id);
  if (result.status !== 200) throw new Error(`expected 200, got ${result.status}`);
  return result.body;
};

describe("a Result's detail for an Mbolster", () => {
  it("never runs the Mpillow engine nor reports missing pillow answers", async () => {
    const body = await load(BOLSTER);
    expect(h.recommend).not.toHaveBeenCalled();
    expect(body.suggestion).toBeNull();
    expect(body.suggestion_missing).toEqual([]);
  });

  it("writes no recommendation_record for a bolster", async () => {
    await load(LONE_BOLSTER);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("would have written one for an Mpillow, so the bolster case means something", async () => {
    await load(LONE_PILLOW);
    expect(h.recommend).toHaveBeenCalled();
    expect(h.update).toHaveBeenCalledWith("mp_config_responses", expect.objectContaining({ recommendation_record: expect.anything() }));
  });

  it("treats a shop-order Mbolster (no product_type) as an Mbolster and reads its height", async () => {
    const body = await load(ORDER_BOLSTER);
    expect(h.recommend).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
    expect(body.suggestion).toBeNull();
    expect(body.suggestion_missing).toEqual([]);
    expect(body.bolster).toMatchObject({ height_cm: 165, sleep_position: "back", length: "medium" });
  });

  it("shows the stored height, its band and the length it led to", async () => {
    const body = await load(BOLSTER);
    expect(body.bolster).toMatchObject({ height_cm: 170, sleep_position: "side", band: "medium", length: "medium" });
    expect(body.bolster?.basis).toMatch(/Height band medium.*Length medium/);
  });

  it("gives no height for one that has none stored, so the page says it is not recorded", async () => {
    const body = await load(LONE_BOLSTER);
    expect(body.bolster).toMatchObject({ height_cm: null, length: "long", band: null });
  });
});

describe("a Paired build's detail", () => {
  it("gives the anchor its Mbolster's summary", async () => {
    const body = await load(ANCHOR);
    expect(body.paired).toEqual({
      role: "companion",
      id: BOLSTER,
      status: "held",
      height_cm: 170,
      length: "medium",
      length_assigned: false,
      case_name: "Linen case",
      filling_template: "Bolster medium standard",
      pieces: 3,
    });
    expect(body.response.paired_result_id).toBe(BOLSTER);
  });

  it("gives the companion its anchor's summary and answers", async () => {
    const body = await load(BOLSTER);
    expect(body.paired).toEqual({
      role: "anchor",
      id: ANCHOR,
      status: "held",
      tier: "premium",
      size: "M",
      answers: anchorAnswers,
    });
  });

  it("skips the pair queries for an unpaired Result", async () => {
    const body = await load(LONE_PILLOW);
    expect(body.paired).toBeNull();
    expect(h.filters).not.toContain("mp_config_responses.paired_build_id");
    expect(h.filters.filter((f) => f === "mp_config_responses.id")).toHaveLength(2);
    expect(h.queried).not.toContain("result_bolster_filling_placements");
  });
});
