import { beforeEach, describe, expect, it, vi } from "vitest";

import { basicSeedGraph, mbolsterSeedGraph } from "@/lib/rules-engine/seeds";
import { DEFAULT_TEMPLATE_IDS } from "@/lib/rules-engine/fixtures";
import type { RangeNode, RuleFlow, RuleGraphJson, RuleGraphRow } from "@/lib/rules-engine/types";

const h = vi.hoisted(() => ({ graphs: {} as Partial<Record<string, unknown>> }));

vi.mock("@/lib/rules-engine/persist", async (orig) => ({
  ...(await orig<typeof import("@/lib/rules-engine/persist")>()),
  getLatestPublished: vi.fn(async (flow: string) => h.graphs[flow] ?? null),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const b: Record<string, unknown> = {};
    for (const m of ["from", "select", "eq", "order", "limit", "in"]) b[m] = () => b;
    b.maybeSingle = async () => ({ data: null, error: null });
    b.single = async () => ({ data: null, error: null });
    return b;
  },
}));

const { POST: customize } = await import("@/app/api/shop/customize/route");
const { POST: basicRecommend } = await import("@/app/api/mp-basic/recommend/route");

function published(flow: RuleFlow, graph: RuleGraphJson): RuleGraphRow {
  return {
    id: `graph-${flow}`,
    flow,
    version: 1,
    status: "published",
    graph,
    author_id: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    published_at: "2026-12-01T00:00:00Z",
  };
}

function closeEdges(graph: RuleGraphJson, rangeId: string, minCm: number, maxCm: number): RuleGraphJson {
  const g = structuredClone(graph);
  const range = g.nodes.find((n) => n.id === rangeId) as RangeNode;
  range.bands = range.bands.map((b) => ({
    ...b,
    minCm: b.minCm == null ? minCm : b.minCm,
    maxCm: b.maxCm == null ? maxCm : b.maxCm,
  }));
  return g;
}

const post = (handler: (req: Request) => Promise<Response>, body: unknown) =>
  handler(
    new Request("https://x.test/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

const basicBody = (shoulderLength: string) => ({
  shoulderLength,
  gender: "female",
  ageGroup: "35-44",
  bloodPressureLevel: "normal",
  bedFirmness: "medium-soft",
  earDiscomfortSideSleep: "no",
  acidReflux: "no",
  sleepPainAreas: ["none"],
  sleepPositionType: ["side"],
  usesBolster: "no",
});

beforeEach(() => {
  h.graphs = {
    mbolster: published(
      "mbolster",
      closeEdges(mbolsterSeedGraph({ short: "t-s", medium: "t-m", long: "t-l" }), "rng-height", 121.92, 198.12),
    ),
    "basic-mpillow": published(
      "basic-mpillow",
      closeEdges(basicSeedGraph(DEFAULT_TEMPLATE_IDS), "rng-shoulder", 30.48, 71.12),
    ),
  };
});

describe("a measurement outside the published Rules Engine limits", () => {
  it("is refused by the Mbolster recommendation with 422, naming the limit", async () => {
    const res = await post(customize, { bolster_preferences: { height_cm: 230, sleep_position: "side" } });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.outOfRange).toEqual([
      { key: "height_cm", valueCm: 230, limit: { minCm: 121.92, maxCm: 198.12 } },
    ]);
  });

  it("is refused by the Basic recommendation with 422, never sized by the Fallback", async () => {
    const res = await post(basicRecommend, basicBody("100"));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.outOfRange?.[0]).toMatchObject({ key: "shoulder_length_cm", valueCm: 100 });
  });

  it("goes through when it sits exactly on the edge", async () => {
    const res = await post(customize, { bolster_preferences: { height_cm: 198.12, sleep_position: "side" } });
    expect(res.status).not.toBe(422);
    const basic = await post(basicRecommend, basicBody("71.12"));
    expect(basic.status).not.toBe(422);
  });
});
