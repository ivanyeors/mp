// PRD-dropped-result-paid-in-store slice 06: any Dropped Result can be
// recorded as paid in store, Cancelled and Declined included. Ids carry an
// `8b16` segment so they meet no other fixture. All made up.
//
//  - Daniel Koh's online purchase was cancelled (no card hold left): its row
//    menu offers Record in-store payment…, and Link customer… offers the
//    They paid in store box. Newest on Dropped by default.
//      preview shoot /settings/results --click Dropped --click "Result actions"
//  - Priya Menon's Assist link Result was cancelled: Link customer…'s confirm
//    step says why it can't be recorded. Newest with --scenario record-any-assisted.

const id = (n) => `00000000-0000-4000-8b16-${String(n).padStart(12, "0")}`;
const STUDIO = "00000000-0000-4000-8000-0000000a0006";

const placements = (resultId) =>
  [
    ["left", "front", 55],
    ["center", "middle", 67],
    ["right", "front", 55],
  ].map(([section, subSection, itemId], i) => ({
    result_id: resultId,
    section,
    sub_section: subSection,
    slot: 1,
    item_id: itemId,
    qty: 1,
    row_index: 0,
    insert_order: i + 1,
    offset_x_mm: null,
    offset_y_mm: null,
  }));

export default function resultsRecordAny({ scenario, now }) {
  const minutes = (n) => new Date(now.getTime() - n * 60_000).toISOString();
  const assistedFirst = scenario === "record-any-assisted";
  const answers = { gender: "male", ageGroup: "35-44", sleepPositionType: ["back"], sleepPainAreas: [], usesBolster: "no" };
  const base = {
    is_final: true,
    status: "cancelled",
    product_type: "pillow",
    suggested_size: "M",
    suggested_tier: "premium",
    currency: "SGD",
    payment_intent_id: null,
    authorized_amount: null,
    order_id: null,
    customer_id: null,
    measured_by_type: "by_user",
    location_id: STUDIO,
    filling_template_id: null,
  };
  return {
    tables: {
      mp_config_responses: [
        {
          ...base,
          id: id(101),
          data: { ...answers, name: "Daniel Koh" },
          source: "online_purchase",
          customer_email: "daniel.koh@example.com",
          created_at: minutes(assistedFirst ? 20 : 5),
          updated_at: minutes(assistedFirst ? 20 : 5),
        },
        {
          ...base,
          id: id(102),
          data: { ...answers, name: "Priya Menon", gender: "female" },
          source: "staff_assisted",
          customer_email: null,
          created_at: minutes(assistedFirst ? 5 : 20),
          updated_at: minutes(assistedFirst ? 5 : 20),
        },
      ],
      result_filling_placements: [...placements(id(101)), ...placements(id(102))],
    },
  };
}
