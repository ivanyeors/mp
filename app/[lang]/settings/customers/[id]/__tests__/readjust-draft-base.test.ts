import { describe, expect, it } from "vitest";

import { pillowBase } from "../customer-pillow-readjust";

const NECK = { section: "center" as const, subSection: "middle" as const, slot: 1, itemId: 90 };

describe("which pillow a kept Re-adjust draft belongs to", () => {
  it("is written as it was before a Neck support's filling was recorded, so an older draft still comes back", () => {
    expect(pillowBase("L", [NECK])).toBe(
      '{"size":"L","placements":[{"section":"center","sub_section":"middle","slot":1,"item_id":90,"row_index":null,"insert_order":null,"offset_x_mm":null,"offset_y_mm":null}]}',
    );
  });

  it("changes with the filling once one is chosen", () => {
    expect(pillowBase("L", [{ ...NECK, madeOfItemId: 68 }])).not.toBe(pillowBase("L", [NECK]));
  });
});
