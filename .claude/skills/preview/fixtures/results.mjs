// Results the Rules Engine can and cannot evaluate. The published Premium graph
// reads the three sleep answers, as production's has since v2/v4 (Oct 2026), so
// a Result saved without them shows its detail page with no suggestion and the
// answers it lacks. Every person and answer here is made up.

const SHOULDER_BANDS = [
  { id: "b-xs", minCm: null, maxCm: 36.01, label: "XS" },
  { id: "b-s", minCm: 36.01, maxCm: 40.01, label: "S" },
  { id: "b-m", minCm: 40.01, maxCm: 46.01, label: "M" },
  { id: "b-l", minCm: 46.01, maxCm: 52.01, label: "L" },
  { id: "b-xl", minCm: 52.01, maxCm: null, label: "XL" },
];

function premiumGraph() {
  const nodes = [
    { id: "in-shoulder", type: "input", inputKey: "shoulder_length_cm" },
    { id: "rng-shoulder", type: "range", inputKey: "shoulder_length_cm", bands: SHOULDER_BANDS },
    { id: "in-sleep", type: "input", inputKey: "sleep_position" },
    { id: "in-pain", type: "input", inputKey: "sleep_pain_areas" },
    { id: "in-bolster", type: "input", inputKey: "uses_bolster" },
    { id: "fb", type: "fallback", size: "M", templateId: null },
  ];
  const edges = [{ id: "e-in-sh", source: "in-shoulder", target: "rng-shoulder" }];
  for (const band of SHOULDER_BANDS) {
    nodes.push({ id: `sz-${band.label}`, type: "size-output", size: band.label });
    edges.push({ id: `e-sh-${band.label}`, source: "rng-shoulder", target: `sz-${band.label}`, handle: band.id });
  }
  return { nodes, edges };
}

// A custom mix laid out in the x-ray (made up), for the Results that carry their
// own Filling configuration: 55 6D L, 70 3D Round S, 67 6D S, 73 6D Fold S,
// 62 Cervical Neck Support M, 69 3D S (the catalog's Items, fixtures/analytics.mjs).
function savedMix(resultId) {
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

// PRD-results-pair-view: Paired builds (ADR 0026) and an Mbolster bought alone.
// The anchor and its companion carry the anchor's id in paired_build_id; the
// companion's own answers are only its height, as the configurator saves them.
function pairedBuilds(at, answersBase) {
  const anchorId = "00000000-0000-4000-b200-000000000101";
  const mixedAnchorId = "00000000-0000-4000-b200-000000000103";
  const awaitingCardId = "00000000-0000-4000-b200-000000000201";
  return [
    {
      // Awaiting card: Staff set it up in store and sent the customer the link.
      id: awaitingCardId,
      data: { ...answersBase, name: "Siew Ling Koh", usesBolster: "yes" },
      is_final: true,
      status: "held",
      source: "online_purchase",
      product_type: "pillow",
      suggested_size: "M",
      suggested_tier: "premium",
      authorized_amount: 450,
      currency: "SGD",
      payment_intent_id: null,
      access_token: "00000000-0000-4000-b2aa-000000000201",
      customer_email: "siewling.koh@example.com",
      measured_by_type: "staff",
      paired_build_id: awaitingCardId,
      created_at: at(7),
      updated_at: at(7),
    },
    {
      id: "00000000-0000-4000-b200-000000000202",
      data: { heightCm: "158" },
      is_final: true,
      status: "held",
      source: "online_purchase",
      product_type: "bolster",
      suggested_length: "short",
      authorized_amount: 130,
      currency: "SGD",
      payment_intent_id: null,
      access_token: "00000000-0000-4000-b2aa-000000000201",
      customer_email: "siewling.koh@example.com",
      measured_by_type: "staff",
      paired_build_id: awaitingCardId,
      created_at: at(7),
      updated_at: at(7),
    },
    {
      // Held together: both builds wait on Staff.
      id: anchorId,
      data: {
        ...answersBase,
        name: "Hui Min Chua",
        sleepPositionType: ["side-and-back"],
        sleepPainAreas: ["neck"],
        usesBolster: "yes",
      },
      is_final: true,
      status: "held",
      source: "online_purchase",
      product_type: "pillow",
      suggested_size: "M",
      suggested_tier: "premium",
      customer_email: "huimin.chua@example.com",
      measured_by_type: "by_user",
      paired_build_id: anchorId,
      created_at: at(7),
      updated_at: at(7),
    },
    {
      id: "00000000-0000-4000-b200-000000000102",
      data: { heightCm: "162" },
      is_final: true,
      status: "held",
      source: "online_purchase",
      product_type: "bolster",
      suggested_length: "medium",
      customer_email: "huimin.chua@example.com",
      measured_by_type: "by_user",
      paired_build_id: anchorId,
      created_at: at(7),
      updated_at: at(7),
    },
    {
      // The Mpillow assigned, the Mbolster not yet: the pair shows in both tabs.
      id: mixedAnchorId,
      data: { ...answersBase, name: "Kenneth Yap", gender: "male", shoulderLength: "49.5" },
      is_final: true,
      status: "assigned",
      source: "online_purchase",
      product_type: "pillow",
      suggested_size: "L",
      suggested_tier: "premium",
      assigned_size: "L",
      assigned_tier: "premium",
      final_amount: 340,
      currency: "SGD",
      customer_email: "kenneth.yap@example.com",
      measured_by_type: "by_user",
      paired_build_id: mixedAnchorId,
      created_at: at(20),
      updated_at: at(9),
    },
    {
      id: "00000000-0000-4000-b200-000000000104",
      data: { heightCm: "178" },
      is_final: true,
      status: "held",
      source: "online_purchase",
      product_type: "bolster",
      suggested_length: "long",
      customer_email: "kenneth.yap@example.com",
      measured_by_type: "by_user",
      paired_build_id: mixedAnchorId,
      created_at: at(20),
      updated_at: at(20),
    },
    {
      // An Mbolster bought on its own.
      id: "00000000-0000-4000-b200-000000000105",
      data: { name: "Farah Aziz", heightCm: "158" },
      is_final: true,
      status: "held",
      source: "online_purchase",
      product_type: "bolster",
      suggested_length: "short",
      customer_email: "farah.aziz@example.com",
      measured_by_type: "by_user",
      created_at: at(8),
      updated_at: at(8),
    },
  ];
}

// Drawn stand-ins for a customer's Sizing photos, labelled "Sample photo" (made up).
export const SAMPLE_BACK_PHOTO = "data:image/webp;base64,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";
export const SAMPLE_SIDE_PHOTO = "data:image/webp;base64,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";

export default function results({ now }) {
  const at = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  const answersBase = {
    gender: "female",
    ageGroup: "35-44",
    bedFirmness: "medium-soft",
    acidReflux: "no",
    earDiscomfortSideSleep: "no",
    bloodPressureLevel: "normal",
    shoulderLength: "43.18",
    neckToBack: "10.16",
    headToBack: "20.32",
    neckLength: "8.89",
    notes: "",
  };
  return {
    tables: {
      // Made-up MSRPs for the two Results' sizes, so the Assignment card can price
      // them. Premium M and L are pillow_products 8 and 9 in analytics.mjs.
      product_prices: [
        { key: "product:pillow:8:linen", kind: "pillow", product_id: 8, variant: "linen", msrp: 320, currency: "SGD" },
        { key: "product:pillow:9:linen", kind: "pillow", product_id: 9, variant: "linen", msrp: 340, currency: "SGD" },
      ],
      rule_graphs: [
        {
          id: "00000000-0000-4000-b100-000000000001",
          flow: "premium-mpillow",
          version: 4,
          status: "published",
          graph: premiumGraph(),
          created_at: at(24 * 12),
          updated_at: at(24 * 12),
          published_at: at(24 * 12),
        },
      ],
      mp_config_responses: [
        {
          // Saved in store before the sleep answers were kept.
          id: "00000000-0000-4000-b200-000000000001",
          data: { ...answersBase, name: "Mei Lin Tan" },
          is_final: true,
          status: "held",
          source: "manual",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          measured_by_type: "by_user",
          created_at: at(1),
          updated_at: at(1),
        },
        {
          // Saved with them: the rules run and suggest a size.
          id: "00000000-0000-4000-b200-000000000002",
          data: {
            ...answersBase,
            name: "Arjun Nair",
            gender: "male",
            shoulderLength: "47.5",
            sleepPositionType: ["side-and-back"],
            sleepPainAreas: ["lower-back"],
            usesBolster: "no",
          },
          is_final: true,
          status: "held",
          source: "manual",
          product_type: "pillow",
          suggested_size: "L",
          suggested_tier: "premium",
          measured_by_type: "by_user",
          created_at: at(2),
          updated_at: at(2),
        },
        {
          // A Draft Result: answers typed into the configurator, not submitted yet.
          id: "00000000-0000-4000-b200-000000000003",
          data: {
            ...answersBase,
            name: "Wei Jie Lim",
            gender: "male",
            ageGroup: "25-34",
            sleepPositionType: ["side-and-back"],
            sleepPainAreas: ["neck"],
            usesBolster: "no",
          },
          is_final: false,
          status: null,
          source: "manual",
          product_type: null,
          created_at: at(0.5),
          updated_at: at(0.5),
        },
        {
          // Submitted with a mix Staff laid out: the x-ray opens on it, not on a template.
          id: "00000000-0000-4000-b200-000000000004",
          data: {
            ...answersBase,
            name: "Priya Raman",
            sleepPositionType: ["side-and-back"],
            sleepPainAreas: ["neck"],
            usesBolster: "no",
          },
          is_final: true,
          status: "held",
          source: "staff_assisted",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          measured_by_type: "staff",
          filling_fingerprint: "preview-saved-mix",
          filling_template_id: null,
          created_at: at(3),
          updated_at: at(3),
        },
        {
          // Assigned and waiting on payment: the mix shows read-only.
          id: "00000000-0000-4000-b200-000000000005",
          data: { ...answersBase, name: "Daniel Koh", gender: "male" },
          is_final: true,
          status: "assigned",
          source: "online_purchase",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          final_amount: 320,
          currency: "SGD",
          measured_by_type: "by_user",
          filling_fingerprint: "preview-assigned-mix",
          filling_template_id: null,
          created_at: at(26),
          updated_at: at(4),
        },
        {
          // Staff-assisted and waiting on the customer to finish, with spares Staff added.
          id: "00000000-0000-4000-b200-000000000015",
          data: { ...answersBase, name: "Mei Lin Tan" },
          is_final: true,
          status: "assigned",
          source: "staff_assisted",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          shipping_address: null,
          addon_lines: [{ item_id: 8, quantity: 3 }],
          final_amount: 320,
          currency: "SGD",
          measured_by_type: "staff",
          filling_fingerprint: "preview-assigned-mix",
          filling_template_id: null,
          created_at: at(2),
          updated_at: at(1),
        },
        // PRD-results-to-customer: three Drafts that stopped part-way (made up).
        {
          // A guest online: their first question's email made them a Lead (Elena Goh, crm.mjs).
          id: "00000000-0000-4000-b200-000000000006",
          data: {
            name: "Elena Goh",
            gender: "female",
            ageGroup: "35-44",
            bedFirmness: "medium-soft",
            acidReflux: "no",
            earDiscomfortSideSleep: "no",
            bloodPressureLevel: "normal",
            sleepPositionType: ["side-and-back"],
            sleepPainAreas: ["neck"],
            usesBolster: "no",
            configurator: "full",
          },
          is_final: false,
          status: null,
          source: "manual",
          customer_email: "elena.goh@example.com",
          created_at: at(30),
          updated_at: at(29),
        },
        {
          // Measured in the studio, a name and nothing else: nobody to follow up yet.
          id: "00000000-0000-4000-b200-000000000007",
          data: {
            ...answersBase,
            name: "Rahul Menon",
            gender: "male",
            ageGroup: "45-54",
            sleepPositionType: ["back"],
            sleepPainAreas: ["shoulder"],
            usesBolster: "no",
            neckToBack: "",
            headToBack: "",
            neckLength: "",
          },
          is_final: false,
          status: null,
          source: "manual",
          measured_by_type: "staff",
          measured_by_staff_id: "00000000-0000-4000-8000-0000000000a5",
          created_at: at(6),
          updated_at: at(5),
        },
        {
          // A returning customer (Ben Ong, crm.mjs) measuring someone he is with.
          id: "00000000-0000-4000-b200-000000000008",
          data: {
            ...answersBase,
            name: "Siew Lan Ong",
            ageGroup: "65-plus",
            sleepPositionType: ["side-and-back"],
            sleepPainAreas: ["neck"],
            usesBolster: "no",
          },
          is_final: false,
          status: null,
          source: "manual",
          customer_id: "00000000-0000-4000-8000-0000000c0002",
          customer_email: "ben.ong@example.com",
          measured_by_type: "by_user",
          created_at: at(50),
          updated_at: at(48),
        },
        // Archived by Staff (made up): a test draft and a declined build, filed away.
        {
          id: "00000000-0000-4000-b200-000000000009",
          data: { ...answersBase, name: "Test Draft" },
          is_final: false,
          status: null,
          source: "manual",
          measured_by_type: "by_user",
          archived_at: at(70),
          created_at: at(96),
          updated_at: at(70),
        },
        {
          id: "00000000-0000-4000-b200-000000000010",
          data: { ...answersBase, name: "Grace Teo" },
          is_final: true,
          status: "declined",
          source: "online_purchase",
          product_type: "pillow",
          suggested_size: "S",
          suggested_tier: "premium",
          customer_email: "grace.teo@example.com",
          measured_by_type: "by_user",
          archived_at: at(40),
          created_at: at(200),
          updated_at: at(40),
        },
        ...pairedBuilds(at, answersBase),
      ],
      // Arjun's photos: the front one picked from his gallery months before he
      // uploaded it, the side one taken a minute before. Mei Lin's front photo is
      // from before upload and capture times were kept, and Claude couldn't check it.
      mp_config_response_photos: [
        {
          id: "00000000-0000-4000-b300-000000000001",
          response_id: "00000000-0000-4000-b200-000000000002",
          view: "front",
          data_url: SAMPLE_BACK_PHOTO,
          screening_status: "passed",
          screening_model: "claude-haiku-5-5",
          screened_at: at(2.1),
          screened_view: "back",
          taken_at: at(24 * 97 + 5),
          uploaded_at: at(2.1),
          created_at: at(2.1),
          updated_at: at(2.1),
        },
        {
          id: "00000000-0000-4000-b300-000000000002",
          response_id: "00000000-0000-4000-b200-000000000002",
          view: "side",
          data_url: SAMPLE_SIDE_PHOTO,
          screening_status: "passed",
          screening_model: "claude-haiku-5-5",
          screened_at: at(2.08),
          screened_view: "side",
          taken_at: at(2.1),
          uploaded_at: at(2.08),
          created_at: at(2.08),
          updated_at: at(2.08),
        },
        {
          id: "00000000-0000-4000-b300-000000000003",
          response_id: "00000000-0000-4000-b200-000000000001",
          view: "front",
          data_url: SAMPLE_BACK_PHOTO,
          screening_status: "unchecked",
          created_at: at(1.2),
          updated_at: at(1.2),
        },
      ],
      result_filling_placements: [
        ...savedMix("00000000-0000-4000-b200-000000000004"),
        ...savedMix("00000000-0000-4000-b200-000000000005"),
      ],
    },
  };
}
