import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn(async () => null) }));
vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const save = await import("../save/route");
const apply = await import("../templates/apply/route");

const COVER = 3;
const EAR_PAD = 41;
const NECK = 62;

beforeEach(() =>
  f.resetDb({
    items: [
      { id: COVER, category: "cover", name: "Satin White", size: "M" },
      { id: EAR_PAD, category: "accessories", name: "Ear Comfort Pad", size: null },
      { id: NECK, category: "accessories", name: "Cervical Neck Support", size: "M" },
    ],
    pillow_products: [{ id: 10, size: "M", kind: "premium", is_active: true }],
    bom_lines: [{ id: 1, product_id: 10, item_id: COVER, quantity: 1 }],
    bolster_bom_lines: [{ id: 2, variant: "medium", item_id: COVER, quantity: 1 }],
    bom_templates: [
      { id: 21, kind: "pillow", key: "M", pillow_kind: "premium", role: "warehouse" },
      { id: 22, kind: "bolster", key: "medium", pillow_kind: null, role: "warehouse" },
    ],
  }),
);

const post = (route: { POST: (req: never) => Promise<Response> }, body: object) =>
  route.POST(new Request("https://x.test/save", { method: "POST", body: JSON.stringify(body) }) as never);
const lines = (extra: number) => [COVER, extra].map((item_id) => ({ item_id, quantity: 1 }));
const fromTemplate = (templateId: number, extra: number) => {
  f.db.tables.bom_template_lines = lines(extra).map((l) => ({ ...l, template_id: templateId }));
  return post(apply, { templateId });
};

describe.each<[string, string, (extra: number) => Promise<Response>]>([
  ["saving a pillow's", "bom_lines", (extra) => post(save, { productId: 10, lines: lines(extra) })],
  ["saving a bolster's", "bolster_bom_lines", (extra) => post(save, { kind: "bolster", variant: "medium", lines: lines(extra) })],
  ["applying a template to a pillow's", "bom_lines", (extra) => fromTemplate(21, extra)],
  ["applying a template to a bolster's", "bolster_bom_lines", (extra) => fromTemplate(22, extra)],
])("%s parts list", (_name, table, run) => {
  it("refuses a Neck support and changes nothing", async () => {
    const res = await run(NECK);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Cervical Neck Support.*parts list/);
    expect(f.db.log.filter((l) => l.op !== "select")).toEqual([]);
  });

  it("saves an Ear Comfort Pad", async () => {
    expect((await run(EAR_PAD)).status).toBe(200);
    expect(f.rows(table).map((r) => r.item_id)).toEqual([COVER, EAR_PAD]);
  });
});
