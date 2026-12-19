// A Dropped Result whose assignment Staff saved: Save assignment keeps it on
// Dropped (Saved, not bought) and emails no one, so its Result page offers
// Request payment under the saved build. Ids carry an `8b12` segment so they
// meet no other fixture. All made up.
//    /settings/results/00000000-0000-4000-8b12-000000000101

const SAVED_BUILD = "00000000-0000-4000-8b12-000000000101";

function mix(resultId) {
  const cell = (section, subSection, items, order) =>
    items.map((itemId, row) => ({
      result_id: resultId,
      section,
      sub_section: subSection,
      slot: row + 1,
      item_id: itemId,
      qty: 1,
      row_index: row,
      insert_order: order + (items.length - 1 - row),
      offset_x_mm: null,
      offset_y_mm: null,
    }));
  return [
    ...cell("left", "front", [55], 1),
    ...cell("left", "middle", [55, 70], 2),
    ...cell("center", "front", [67], 4),
    ...cell("center", "middle", [67, 73], 5),
    ...cell("right", "front", [55], 7),
    ...cell("right", "middle", [55, 70], 8),
  ];
}

export default function resultsDroppedAssigned({ now }) {
  const days = (n) => new Date(now.getTime() - n * 86_400_000).toISOString();
  return {
    tables: {
      mp_config_responses: [
        {
          id: SAVED_BUILD,
          data: { name: "Priya Nair", gender: "female", ageGroup: "25-34", sleepPositionType: ["back"], sleepPainAreas: [], usesBolster: "no", shoulderLength: "39" },
          is_final: true,
          status: "held",
          source: "manual",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          assigned_at: null,
          final_amount: 337,
          filling_fingerprint: "preview-dropped-assigned",
          filling_template_id: null,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: null,
          customer_id: null,
          customer_email: "priya.nair@example.com",
          measured_by_type: "staff",
          created_at: days(4),
          updated_at: days(1),
        },
      ],
      result_filling_placements: mix(SAVED_BUILD),
    },
  };
}
