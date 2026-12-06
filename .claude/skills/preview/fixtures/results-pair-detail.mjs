// PRD-results-pair-view slice 03: a Paired build seen from each side, and an
// Mbolster held before its height was kept. Ids carry a `d3` segment so they
// never meet the queue fixture's rows. Every person and answer is made up.

const ANCHOR = "00000000-0000-4000-b2d3-000000000001";
const COMPANION = "00000000-0000-4000-b2d3-000000000002";
const LONE_BOLSTER = "00000000-0000-4000-b2d3-000000000003";
const ORDER_BOLSTER = "00000000-0000-4000-b2d3-000000000004";
const ORDER_BOLSTER_ORDER = "00000000-0000-4000-b2d3-0000000000a4";
const BOLSTER_TEMPLATE = 9031;

const mbolsterRecord = {
  graphVersionId: null,
  flow: "mbolster",
  entryFlow: "mbolster",
  finalFlow: "mbolster",
  size: "medium",
  templateId: null,
  tierSuggestion: null,
  soldTier: null,
  flowRoute: null,
  flowRouteDecision: null,
  firedTerminals: [],
  trace: [
    { nodeId: "in-height", type: "input", detail: "height_cm" },
    { nodeId: "rng-height", type: "range", detail: "band:medium" },
    { nodeId: "sz-medium", type: "size-output", detail: "medium" },
  ],
  usedFallback: false,
  usedLegacyBootstrap: false,
};

export default function resultsPairDetail({ now }) {
  const at = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  return {
    tables: {
      bom_templates: [
        {
          id: BOLSTER_TEMPLATE,
          kind: "bolster",
          key: "medium",
          role: "filling",
          name: "Bolster medium, standard",
          notes: null,
          pillow_kind: null,
          pillow_variant: null,
          is_active: true,
          created_at: at(24 * 30),
          updated_at: at(24 * 30),
        },
      ],
      mp_config_responses: [
        {
          id: ANCHOR,
          data: {
            name: "Hui Min Chua",
            gender: "female",
            ageGroup: "45-54",
            bedFirmness: "medium",
            acidReflux: "no",
            earDiscomfortSideSleep: "yes",
            bloodPressureLevel: "normal",
            shoulderLength: "41.5",
            neckToBack: "9.5",
            headToBack: "19",
            neckLength: "8.2",
            sleepPositionType: ["side-and-back"],
            sleepPainAreas: ["neck"],
            usesBolster: "yes",
            notes: "",
          },
          is_final: true,
          status: "held",
          source: "online_purchase",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          measured_by_type: "by_user",
          customer_email: "huimin.chua@example.com",
          authorized_amount: 510,
          currency: "SGD",
          paired_build_id: ANCHOR,
          created_at: at(5),
          updated_at: at(5),
        },
        {
          id: COMPANION,
          data: { height_cm: 172, sleep_position: "side" },
          is_final: true,
          status: "held",
          source: "online_purchase",
          product_type: "bolster",
          suggested_length: "medium",
          preference_lines: [{ item_id: 85, quantity: 1, category: "case" }],
          addon_lines: [],
          measured_by_type: "by_user",
          customer_email: "huimin.chua@example.com",
          authorized_amount: 190,
          currency: "SGD",
          recommendation_record: mbolsterRecord,
          filling_template_id: BOLSTER_TEMPLATE,
          filling_fingerprint: "preview-d3-bolster",
          paired_build_id: ANCHOR,
          created_at: at(5),
          updated_at: at(5),
        },
        {
          id: LONE_BOLSTER,
          data: {},
          is_final: true,
          status: "held",
          source: "online_purchase",
          product_type: "bolster",
          suggested_length: "medium",
          preference_lines: [{ item_id: 85, quantity: 1, category: "case" }],
          addon_lines: [],
          measured_by_type: "by_user",
          customer_email: "kenji.tay@example.com",
          authorized_amount: 190,
          currency: "SGD",
          created_at: at(30),
          updated_at: at(30),
        },
        {
          // Synced from a shop order: no product_type, height kept as a cm string.
          id: ORDER_BOLSTER,
          data: {
            name: "Farah Aziz",
            gender: "",
            ageGroup: "",
            bloodPressureLevel: "",
            earDiscomfortSideSleep: "",
            bedFirmness: "",
            acidReflux: "",
            shoulderLength: "",
            neckToBack: "",
            headToBack: "",
            neckLength: "",
            height: "158",
            sleep_position: "back",
            online_recommended_size: "M",
            bolster_variant: "medium",
            cover_variant: "",
            case_variant: "Camel",
            component_summary: "",
          },
          is_final: true,
          source: "online_bolster_customization",
          order_id: ORDER_BOLSTER_ORDER,
          created_at: at(24 * 8),
          updated_at: at(24 * 8),
        },
      ],
      orders: [
        {
          id: ORDER_BOLSTER_ORDER,
          order_number: "MP-20261128-0031",
          status: "paid",
          total: 190,
          currency: "SGD",
          paid_at: at(24 * 8),
          customer_email: "farah.aziz@example.com",
          created_at: at(24 * 8),
          updated_at: at(24 * 8),
        },
      ],
      result_bolster_filling_placements: [
        { result_id: COMPANION, slot: 1, item_id: 67, qty: 1 },
        { result_id: COMPANION, slot: 2, item_id: 69, qty: 1 },
        { result_id: COMPANION, slot: 3, item_id: 70, qty: 1 },
      ],
    },
  };
}
