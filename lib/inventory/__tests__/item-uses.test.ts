import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", async () => {
  const f = await import("@/app/api/results/__tests__/paired-build.fakes");
  return { supabaseAdmin: () => f.fakeAdmin };
});
const f = await import("@/app/api/results/__tests__/paired-build.fakes");
const { findItemUses, removeItemUses } = await import("../item-uses");

const NECK = 62;
const INSIDE = 60;
const OTHER = 55;
const at = (template_id: number, slot: number, item_id: number, made_of_item_id: number | null = null) => ({
  template_id,
  section: "center",
  sub_section: "middle",
  slot,
  item_id,
  made_of_item_id,
});

beforeEach(() => {
  f.resetDb({
    bom_templates: [
      { id: 7, name: "Neck care", key: "M", role: "filling", is_active: true },
      { id: 8, name: "Both", key: "M", role: "filling", is_active: true },
      { id: 9, name: "Untouched", key: "M", role: "filling", is_active: true },
    ],
    filling_template_placements: [
      at(7, 1, NECK, INSIDE),
      at(7, 2, OTHER),
      at(8, 1, NECK, INSIDE),
      at(8, 2, INSIDE),
      at(9, 1, NECK, OTHER),
    ],
  });
});

describe("a filling used inside a Neck support", () => {
  it("lists the recipe once, also when it is laid in it as a piece", async () => {
    const uses = await findItemUses(f.fakeAdmin as never, INSIDE);
    expect(uses.map((u) => [u.key, u.kind, u.removable])).toEqual([
      ["template:8", "filling_template", true],
      ["template:7", "filling_template", true],
    ]);
    expect(uses.find((u) => u.key === "template:7")!.label).toBe("Neck care M (inside a Neck support)");
    expect(uses.find((u) => u.key === "template:8")!.label).toBe("Both M (also inside a Neck support)");
  });

  it("removing the use keeps the Neck support and clears its choice", async () => {
    await removeItemUses(f.fakeAdmin as never, INSIDE, await findItemUses(f.fakeAdmin as never, INSIDE));
    const left = f.rows("filling_template_placements").map((r) => at(...(["template_id", "slot", "item_id", "made_of_item_id"].map((c) => r[c]) as [number, number, number, number | null])));
    expect(left).toEqual([at(7, 1, NECK), at(7, 2, OTHER), at(8, 1, NECK), at(9, 1, NECK, OTHER)]);
    expect(await findItemUses(f.fakeAdmin as never, INSIDE)).toEqual([]);
  });

  it("clears only the recipes it was told to", async () => {
    const [both] = await findItemUses(f.fakeAdmin as never, INSIDE);
    await removeItemUses(f.fakeAdmin as never, INSIDE, [both]);
    expect(f.rows("filling_template_placements").find((r) => r.template_id === 7 && r.slot === 1)!.made_of_item_id).toBe(INSIDE);
  });
});
