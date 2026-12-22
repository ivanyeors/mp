import { beforeEach, describe, expect, it, vi } from "vitest";

import { fingerprintPlacements, rowsToPillowPlacements } from "@/lib/spatial-fillings";

type Row = Record<string, unknown>;

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/spatial-fillings/dimension-overrides.server", () => ({ loadDimensionOverrides: async () => ({}) }));
vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});

const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const templateRoute = await import("../templates/[templateId]/route");
const listRoute = await import("../templates/route");
const forkRoute = await import("../templates/[templateId]/fork/route");
const unpromotedRoute = await import("../unpromoted/route");
const assistRoute = await import("@/app/api/mp-config/assist/route");
const { loadFillingTemplatePack } = await import("@/lib/filling-templates/pack");

const NECK = 62;
const FILL_A = 60;
const FILL_B = 55;
const COVER = 1;
const TEMPLATE = 7;
const NOT_CHOSEN = "Choose which filling the Cervical Neck Support is made of.";

const at = (section: string, slot: number, item_id: number, made_of_item_id: number | null = null) => ({
  section,
  sub_section: "middle",
  slot,
  item_id,
  row_index: slot - 1,
  insert_order: null,
  offset_x_mm: null,
  offset_y_mm: null,
  made_of_item_id,
});
const MIX = [at("left", 1, FILL_B), at("center", 1, NECK, FILL_A)];

const send = (method: string, body: Row) =>
  new Request("https://x.test/", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) as never;
const ctx = (id: unknown) => ({ params: Promise.resolve({ templateId: String(id) }) });
const put = (body: Row) => templateRoute.PUT(send("PUT", body), ctx(TEMPLATE));

async function readBack(id: unknown): Promise<{ made: unknown[]; packList: Row[] }> {
  const res = await templateRoute.GET(send("POST", {}), ctx(id));
  expect(res.status).toBe(200);
  const json = await res.json();
  return { made: json.placements.map((p: Row) => [p.item_id, p.made_of_item_id]), packList: json.packList };
}
function serialId(id: unknown): number {
  f.row("bom_templates", id)!.id = 501;
  for (const r of f.rows("filling_template_placements")) if (r.template_id === id) r.template_id = 501;
  return 501;
}
const CARRIED = [[FILL_B, null], [NECK, FILL_A]];

beforeEach(() => {
  f.resetDb({
    items: [
      { id: COVER, name: "Cover", category: "cover" },
      { id: FILL_A, name: "6D+", size: "S", category: "filling" },
      { id: FILL_B, name: "6D", size: "S", category: "filling" },
      { id: NECK, name: "Cervical Neck Support", size: "M", category: "accessories" },
    ],
    bom_templates: [{ id: TEMPLATE, kind: "pillow", key: "M", role: "filling", is_active: true, name: "Type-8", notes: null }],
    bom_template_keys: [
      { template_id: TEMPLATE, key: "M" },
      { template_id: TEMPLATE, key: "L" },
    ],
    filling_template_placements: MIX.map((r) => ({ template_id: TEMPLATE, ...r })),
  });
});

describe("a Filling Template keeps what its Neck support is made of", () => {
  it("PUT then GET, and the pack list counts by the pair", async () => {
    f.rows("filling_template_placements").length = 0;
    const res = await put({ placements: MIX });
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
    expect(await readBack(TEMPLATE)).toEqual({
      made: CARRIED,
      packList: [{ item_id: FILL_B, count: 1 }, { item_id: NECK, made_of_item_id: FILL_A, count: 1 }],
    });
  });

  it.each([
    ["null", null],
    ["left out", undefined],
  ])("PUT with the choice %s is refused, and changes nothing, not even the name", async (_name, made_of_item_id) => {
    const res = await put({ name: "Renamed", keys: ["M"], placements: [MIX[0], { ...MIX[1], made_of_item_id }] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(NOT_CHOSEN);
    expect((await readBack(TEMPLATE)).made).toEqual(CARRIED);
    expect(f.row("bom_templates", TEMPLATE)!.name).toBe("Type-8");
    expect(f.rows("bom_template_keys")).toHaveLength(2);
  });

  it("a save that sends no Placements still works on a recipe with no choice", async () => {
    for (const r of f.rows("filling_template_placements")) r.made_of_item_id = null;
    const res = await put({ name: "Renamed", keys: ["M"] });
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
    expect(f.row("bom_templates", TEMPLATE)!.name).toBe("Renamed");
    expect((await readBack(TEMPLATE)).made).toEqual([[FILL_B, null], [NECK, null]]);
  });

  it("the list names the recipes with a Neck support not chosen, and only those", async () => {
    const { NextRequest } = await import("next/server");
    const list = async () =>
      (await (await listRoute.GET(new NextRequest("https://x.test/?kind=pillow&key=M&role=filling"))).json()).neckFillingNotChosen;
    expect(await list()).toEqual([]);
    for (const r of f.rows("filling_template_placements")) r.made_of_item_id = null;
    expect(await list()).toEqual([TEMPLATE]);
    f.rows("filling_template_placements").splice(1, 1);
    expect(await list()).toEqual([]);
  });

  it("PUT refuses one made of a cover or of an unknown Item, and keeps the rows it had", async () => {
    for (const [madeOf, error] of [[COVER, /must be made of a filling/], [9999, /Unknown item_id: 9999/]] as const) {
      const res = await put({ placements: [at("center", 1, NECK, madeOf)] });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(error);
    }
    expect((await readBack(TEMPLATE)).made).toEqual(CARRIED);
  });

  it.each([
    ["copying the saved rows", undefined],
    ["with the editor's rows", MIX],
  ])("fork, %s", async (_name, placements) => {
    if (placements) f.rows("filling_template_placements").length = 0;
    const res = await forkRoute.POST(send("POST", { key: "L", name: "Type-8 L", placements }), ctx(TEMPLATE));
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    expect((await readBack(serialId(json.template.id))).made).toEqual(CARRIED);
  });

  it("fork copies a recipe with no choice as it is", async () => {
    for (const r of f.rows("filling_template_placements")) r.made_of_item_id = null;
    const res = await forkRoute.POST(send("POST", { key: "L", name: "Type-8 L" }), ctx(TEMPLATE));
    expect(res.status).toBe(200);
  });

  it.each([
    ["a cover", COVER, /must be made of a filling/],
    ["an unknown Item", 9999, /Unknown item_id: 9999/],
  ])("fork and save-as-template refuse one made of %s, and write nothing", async (_name, madeOf, error) => {
    const before = structuredClone(f.db.tables);
    const placements = [at("center", 1, NECK, madeOf)];
    const forked = await forkRoute.POST(send("POST", { key: "L", name: "Type-8 L", placements }), ctx(TEMPLATE));
    expect(forked.status).toBe(400);
    expect((await forked.json()).error).toMatch(error);
    for (const mode of [{ mode: "new", name: "From the floor" }, { mode: "overwrite", templateId: TEMPLATE }]) {
      const saved = await assistRoute.POST(send("POST", { ...mode, size: "M", placements }));
      expect(saved.status).toBe(400);
      expect((await saved.json()).error).toMatch(error);
    }
    for (const table of ["bom_templates", "bom_template_keys", "filling_template_placements"]) {
      expect(f.rows(table), table).toEqual(before[table]);
    }
  });

  it("save-as-template refuses a Neck support not chosen, and writes nothing", async () => {
    const res = await assistRoute.POST(send("POST", { mode: "new", name: "From the floor", size: "M", placements: [at("center", 1, NECK)] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(NOT_CHOSEN);
    expect(f.rows("bom_templates")).toHaveLength(1);
  });

  it("Promote copies the representative Result's choice", async () => {
    const fingerprint = fingerprintPlacements(rowsToPillowPlacements(MIX));
    f.rows("mp_config_responses").push({ id: "r-1", product_type: "pillow", filling_fingerprint: fingerprint, assigned_size: "M" });
    f.rows("result_filling_placements").push(...MIX.map((r) => ({ result_id: "r-1", ...r })));
    const res = await unpromotedRoute.POST(send("POST", { kind: "pillow", key: "M", fingerprint, name: "Promoted" }));
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    expect((await readBack(serialId(json.template.id))).made).toEqual(CARRIED);
  });

  it("save-as-template from Staff assist, and reading it back there", async () => {
    const res = await assistRoute.POST(send("POST", { mode: "new", name: "From the floor", size: "M", placements: MIX }));
    const json = await res.json();
    expect(res.status, JSON.stringify(json)).toBe(200);
    const { NextRequest } = await import("next/server");
    const read = await assistRoute.GET(new NextRequest(`https://x.test/api/mp-config/assist?templateId=${serialId(json.templateId)}`));
    expect((await read.json()).placements.map((p: Row) => [p.item_id, p.made_of_item_id])).toEqual(CARRIED);
  });

  it("the template's pack names it, and a bolster's asks for no such column", async () => {
    expect(await loadFillingTemplatePack(f.fakeAdmin as never, TEMPLATE)).toEqual([
      { item_id: FILL_B, quantity: 1 },
      { item_id: NECK, made_of_item_id: FILL_A, quantity: 1 },
    ]);
    f.rows("bom_templates").push({ id: 8, kind: "bolster", role: "filling" });
    f.rows("bolster_template_placements").push({ template_id: 8, slot: 1, item_id: FILL_B });
    expect(await loadFillingTemplatePack(f.fakeAdmin as never, 8)).toEqual([{ item_id: FILL_B, quantity: 1 }]);
  });
});
