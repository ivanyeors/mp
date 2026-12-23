// A Filling Template (role 'filling') for Premium M, laid out in the x-ray, with
// an Ear Comfort Pad on top of each side Section's middle: what Settings ›
// Inventory › Configure › Premium M opens to. Made-up recipe; the Items are the
// catalog's (fixtures/analytics.mjs): 67 6D S, 68 6D M, 69 3D S, 73 6D Fold S,
// 41 Ear Comfort Pad. Two more hold a Cervical Neck Support (62 M): one made of a
// chosen filling (60 6D+ S), one from before that was asked, not chosen (ADR 0075).

const TEMPLATE_ID = 501;
export const NECK_CHOSEN_ID = 502;
export const NECK_OPEN_ID = 503;

/** One cell's pieces, top Layer first: [item, ...] → placement rows. `[item, filling]` is a Neck support made of it. */
function cell(section, subSection, items, order, templateId = TEMPLATE_ID) {
  return items.map((itemId, row) => ({
    template_id: templateId,
    section,
    sub_section: subSection,
    slot: row + 1,
    item_id: [itemId].flat()[0],
    qty: 1,
    row_index: row,
    insert_order: order + (items.length - 1 - row),
    offset_x_mm: null,
    offset_y_mm: null,
    made_of_item_id: [itemId].flat()[1] ?? null,
  }));
}

function neckRecipe(templateId, neck) {
  return [
    ...cell("left", "middle", [68], 1, templateId),
    ...cell("center", "front", [neck], 2, templateId),
    ...cell("center", "middle", [67, 73], 3, templateId),
    ...cell("center", "back", [69], 5, templateId),
    ...cell("right", "middle", [68], 6, templateId),
  ];
}

export default function fillingTemplates({ now }) {
  const at = new Date(now.getTime() - 3 * 86400e3).toISOString();
  const filling_template_placements = [
    ...cell("left", "front", [67], 1),
    ...cell("left", "middle", [41, 68], 2),
    ...cell("left", "back", [69, 67], 4),
    ...cell("center", "front", [67], 6),
    ...cell("center", "middle", [67, 73], 7),
    ...cell("center", "back", [69, 67, 67], 9),
    ...cell("right", "front", [67], 12),
    ...cell("right", "middle", [41, 68], 13),
    ...cell("right", "back", [69, 67], 15),
    ...neckRecipe(NECK_CHOSEN_ID, [62, 60]),
    ...neckRecipe(NECK_OPEN_ID, [62]),
  ];
  const template = (id, name) => ({
    id,
    kind: "pillow",
    key: "M",
    role: "filling",
    name,
    notes: null,
    pillow_kind: null,
    pillow_variant: null,
    is_active: true,
    created_at: at,
    updated_at: at,
  });
  return {
    tables: {
      bom_templates: [
        template(TEMPLATE_ID, "Side sleeper with ear pads"),
        template(NECK_CHOSEN_ID, "Back sleeper, neck of 6D+"),
        template(NECK_OPEN_ID, "Back sleeper, older recipe"),
      ],
      bom_template_keys: [TEMPLATE_ID, NECK_CHOSEN_ID, NECK_OPEN_ID].map((template_id) => ({ template_id, key: "M", created_at: at })),
      filling_template_placements,
    },
  };
}
