// Premium M Filling Templates for Costings → Products → Premium Mpillow → M: one
// holding a Cervical Neck Support (item 62) with no filling chosen, one without,
// and one with two made of different fillings (60 6D+ S, 69 3D S), so the
// "Build cost by filling template" cards show every case. Names and mixes are
// made up; items are the catalog's ids from analytics.mjs.

const piece = (template_id, section, sub_section, slot, item_id, made_of_item_id = null) => ({
  template_id,
  section,
  sub_section,
  slot,
  item_id,
  made_of_item_id,
  qty: 1,
});

export default function costings() {
  return {
    tables: {
      bom_templates: [
        { id: 201, kind: "pillow", key: "M", name: "Back sleeper + neck support", role: "filling", is_active: true },
        { id: 202, kind: "pillow", key: "M", name: "Side sleeper", role: "filling", is_active: true },
        { id: 203, kind: "pillow", key: "M", name: "Two neck supports", role: "filling", is_active: true },
      ],
      bom_template_keys: [
        { template_id: 201, key: "M" },
        { template_id: 202, key: "M" },
        { template_id: 203, key: "M" },
      ],
      filling_template_placements: [
        piece(201, "left", "middle", 1, 68),
        piece(201, "center", "front", 1, 62),
        piece(201, "center", "middle", 1, 67),
        piece(201, "right", "middle", 1, 68),
        piece(202, "left", "middle", 1, 68),
        piece(202, "left", "middle", 2, 68),
        piece(202, "center", "middle", 1, 67),
        piece(202, "right", "middle", 1, 68),
        piece(202, "right", "middle", 2, 68),
        piece(203, "left", "middle", 1, 68),
        piece(203, "center", "front", 1, 62, 60),
        piece(203, "center", "back", 1, 62, 69),
        piece(203, "right", "middle", 1, 68),
      ],
    },
  };
}
