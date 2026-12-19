// PRD-dropped-result-paid-in-store: record a Dropped Result's in-store payment.
// Ids carry an `8b11` segment so they meet no other fixture. All made up.
//
//  - Hana Lim's Mpillow Premium M reads Did not pay: Pay in-store made an
//    Order she never paid, and cancelling it reopened the Result. It was
//    customised on a Staff device, and it is on her account, so its row menu
//    offers Record in-store payment…
//    /settings/results/00000000-0000-4000-8b11-000000000101
//    /settings/customers/00000000-0000-4000-8b11-000000000001
//  - Kenji Ong's reads Saved, not bought, with no email: Link customer…
//    offers "They paid in store: record a paid order".
//    /settings/results/00000000-0000-4000-8b11-000000000102
//  - Wei Ling Tan's is Assisted (Assist link) and reads Did not pay: Staff
//    sent her a payment link that lapsed, but she paid at the counter, so its
//    row menu offers Record in-store payment… too.
//    /settings/results/00000000-0000-4000-8b11-000000000103

const id = (n) => `00000000-0000-4000-8b11-${String(n).padStart(12, "0")}`;
const HANA = id(1);
const DID_NOT_PAY = id(101);
const SAVED = id(102);
const ASSISTED = id(103);
const STUDIO = "00000000-0000-4000-8000-0000000a0006";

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
    ...cell("left", "back", [70], 4),
    ...cell("center", "front", [67], 5),
    ...cell("center", "middle", [67, 73, 62], 6),
    ...cell("center", "back", [69, 67], 9),
    ...cell("right", "front", [55], 11),
    ...cell("right", "middle", [55, 70], 12),
    ...cell("right", "back", [70], 14),
  ];
}

export default function resultsPaidInStore({ now }) {
  const days = (n) => new Date(now.getTime() - n * 86_400_000).toISOString();
  const answers = { gender: "female", ageGroup: "35-44", sleepPositionType: ["side"], sleepPainAreas: ["neck"], usesBolster: "no" };
  return {
    tables: {
      customers: [
        {
          id: HANA,
          email: "hana.lim@example.com",
          first_name: "Hana",
          last_name: "Lim",
          phone: "9234 5678",
          locale: "en-US",
          tags: [],
          marketing_email: "not_subscribed",
          total_orders: 0,
          total_spent: 0,
          created_at: days(40),
          updated_at: days(17),
        },
      ],
      mp_config_responses: [
        {
          id: DID_NOT_PAY,
          data: { ...answers, name: "Hana Lim", shoulderLength: "41" },
          is_final: true,
          status: "held",
          source: "manual",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          assigned_at: days(17),
          filling_fingerprint: "preview-paid-in-store",
          filling_template_id: null,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: null,
          customer_id: HANA,
          customer_email: "hana.lim@example.com",
          measured_by_type: "staff",
          location_id: STUDIO,
          created_at: days(17),
          updated_at: days(10),
        },
        {
          id: SAVED,
          data: { ...answers, name: "Kenji Ong", gender: "male", shoulderLength: "45" },
          is_final: true,
          status: "held",
          source: "online_customization",
          product_type: "pillow",
          suggested_size: "L",
          suggested_tier: "premium",
          filling_fingerprint: "preview-paid-in-store-saved",
          filling_template_id: null,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: null,
          customer_id: null,
          customer_email: null,
          measured_by_type: "by_user",
          created_at: days(6),
          updated_at: days(6),
        },
        {
          id: ASSISTED,
          data: { ...answers, name: "Wei Ling Tan", shoulderLength: "39" },
          is_final: true,
          status: "held",
          source: "staff_assisted",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          assigned_at: days(8),
          filling_fingerprint: "preview-paid-in-store-assisted",
          filling_template_id: null,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: null,
          customer_id: null,
          customer_email: "weiling.tan@example.com",
          measured_by_type: "staff",
          location_id: STUDIO,
          created_at: days(9),
          updated_at: days(4),
        },
      ],
      result_filling_placements: [...mix(DID_NOT_PAY), ...mix(SAVED), ...mix(ASSISTED)],
    },
  };
}
