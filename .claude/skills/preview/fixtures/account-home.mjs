// The account home (PRD-account-home slice 03) on the PRD's sample account,
// as the signed-in preview Customer Jamie (reviews.mjs) sees it:
//
//   preview shoot --scenario account-home /account
//
//  - Jamie's Premium Mpillow M, MP-10482, delivered on the Friday about four
//    weeks ago, with a Neck support made of 6D+ S in the centre back; the same order holds
//    Dad's Mbolster (Jamie answered "Who is this for?" for both);
//  - Mum's Basic Mpillow S, MP-10217, about four months ago;
//  - a complimentary re-adjustment of Jamie's pillow booked for a Tuesday about
//    two and a half weeks out, 2:30 pm at the Mpillow Studio;
//  - one in-store fitting about six weeks ago, size M, by Sophie (fittings.mjs);
//  - two Results: the Premium Mpillow (in production) and an Mbolster draft;
//  - points: 279 earned from MP-10217, 10 for each of the three names, and
//    660 from MP-10482 not usable until 30 days after its delivery, so the
//    milestone bar reads 61 more points to the 1,000 bonus.
//
// `--scenario account-home-people` is the same account with four people on it
// (PRD-account-home slice 09, the Showing row), as design/people-*.html draw it:
// You (the holder, renamed Alex in reviews.mjs so there is one Jamie) with the
// Premium Mpillow M, Mum with the Basic Mpillow S, Dad with a second Premium
// Mpillow M from MP-10482 and Jamie with its Mbolster. Your complimentary visit
// is booked; Dad's is still open. Mum and Dad have no fitting on file.
// Mum's pillow is past its free visits: you brought it in 19 days ago (paid in
// person, the visit's points not yet paid), where Sophie re-adjusted it (a 3D S
// under the centre's 6D M), so her card is that link and not the order; her next
// visit is booked 19 days out. Choosing Mum still shows both visits on her line.
//
//   preview shoot --scenario account-home-people /account --click "Mum"
//
// In these scenarios Jamie's other sample rows (customer-pillows.mjs,
// sleepers-account.mjs, points.mjs, fittings.mjs) step aside. points.mjs reads
// homeLedger and homeCandidates below, so its balance and milestone views count them.
//
// Made-up people, orders and figures. The Items are the catalog's
// (fixtures/analytics.mjs): 63 Cervical Neck Support L, 67 6D S, 68 6D M, 69 3D S, 73 6D Fold S.

export const ACCOUNT_HOME = "account-home";
export const ACCOUNT_HOME_PEOPLE = "account-home-people";

export const isAccountHome = (scenario) => scenario === ACCOUNT_HOME || scenario === ACCOUNT_HOME_PEOPLE;

const JAMIE = "cust-preview-owner";
const EMAIL = "owner@preview.local";
const TYPE_8A = 514;
const SOPHIE = "00000000-0000-4000-8000-0000000000a5";
const STUDIO = "00000000-0000-4000-8000-0000000a0006";

const MUM = "00000000-0000-4000-8000-0000005e0a01";
const DAD = "00000000-0000-4000-8000-0000005e0a02";
const JAMIE_SLEEPER = "00000000-0000-4000-8000-0000005e0a03";
const NEW_ORDER = "00000000-0000-4000-8000-0000000a4820";
const OLD_ORDER = "00000000-0000-4000-8000-0000000a2170";
const NEW_PILLOW = `${NEW_ORDER}-pillow`;
const NEW_BOLSTER = `${NEW_ORDER}-bolster`;
const DAD_PILLOW = `${NEW_ORDER}-pillow-dad`;
const OLD_PILLOW = `${OLD_ORDER}-pillow`;
const PILLOW_RESULT = "00000000-0000-4000-b500-0000000a4821";
const BOLSTER_DRAFT = "00000000-0000-4000-b500-0000000a4822";
const NAMED = [
  "00000000-0000-4000-8000-0000000a48a1",
  "00000000-0000-4000-8000-0000000a48a2",
  "00000000-0000-4000-8000-0000000a48a3",
  "00000000-0000-4000-8000-0000000a48a4",
];

const DAY = 86_400_000;
const sgtDay = (t) => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
const sgtWeekday = (day) => new Date(`${day}T12:00:00+08:00`).getUTCDay();
const atSgt = (day, time) => new Date(`${day}T${time}:00+08:00`).toISOString();
const shift = (day, days) => sgtDay(Date.parse(`${day}T12:00:00+08:00`) + days * DAY);

/** The nearest `weekday` (0 Sunday … 6 Saturday) on or before (`step` -1) or after (`step` 1) `day`. */
function nearest(day, weekday, step) {
  let d = day;
  while (sgtWeekday(d) !== weekday) d = shift(d, step);
  return d;
}

function dates(now) {
  const today = sgtDay(now.getTime());
  const delivered = nearest(shift(today, -28), 5, -1);
  return {
    delivered,
    shipped: shift(delivered, -2),
    paid: shift(delivered, -6),
    oldPaid: shift(today, -122),
    oldDelivered: shift(today, -118),
    visit: nearest(shift(today, 17), 2, 1),
    mumVisited: shift(today, -19),
    mumVisit: shift(today, 19),
  };
}

export function homeLedger(now, scenario = ACCOUNT_HOME) {
  const d = dates(now);
  const entry = (id, kind, points, day, extra) => ({
    id,
    customer_id: JAMIE,
    kind,
    points,
    order_id: null,
    refund_id: null,
    note: null,
    created_by_profile_id: null,
    milestone: null,
    created_at: atSgt(day, "10:00"),
    ...extra,
  });
  return [
    entry("pts-home-earn", "earn", 279, shift(d.oldDelivered, 30), { order_id: OLD_ORDER, note: "Order MP-10217" }),
    entry(NAMED[0], "pillow_named", 10, d.delivered, { order_id: NEW_ORDER, note: "Order MP-10482" }),
    entry(NAMED[1], "pillow_named", 10, d.delivered, { order_id: NEW_ORDER, note: "Order MP-10482" }),
    entry(NAMED[2], "pillow_named", 10, shift(d.oldDelivered, 2), { order_id: OLD_ORDER, note: "Order MP-10217" }),
    ...(scenario === ACCOUNT_HOME_PEOPLE ? [entry(NAMED[3], "pillow_named", 10, d.delivered, { order_id: NEW_ORDER, note: "Order MP-10482" })] : []),
  ];
}

export function homeCandidates(now) {
  const d = dates(now);
  return [
    {
      order_id: NEW_ORDER,
      customer_id: JAMIE,
      order_number: "MP-10482",
      paid_at: atSgt(d.paid, "11:20"),
      delivered_at: atSgt(d.delivered, "15:00"),
      base: 660,
      points: 660,
      release_at: atSgt(shift(d.delivered, 30), "15:00"),
    },
  ];
}

const placement = (section, subSection, itemId, order) => ({
  section,
  sub_section: subSection,
  slot: 1,
  item_id: itemId,
  row_index: null,
  insert_order: order,
  offset_x_mm: null,
  offset_y_mm: null,
});

const SIDE = (section) => [placement(section, "front", 69, 1), placement(section, "middle", 67, 2), placement(section, "back", 68, 3)];

function pillowSnapshot(resultId, size, tier, placements) {
  return {
    result_id: resultId,
    product_type: "pillow",
    assigned_size: size,
    assigned_tier: tier,
    assigned_length: null,
    filling_template_id: TYPE_8A,
    filling_template_name: "Type-8a",
    filling_placements: placements,
    preference_lines: [],
    addon_lines: [],
    build_lines: [],
    cogs: 96,
    pricing: { goods: 520, services: 0, subtotal: 520 },
  };
}

function mumVisit(id, day, status, d) {
  return {
    id,
    customer_id: JAMIE,
    purchase_source: "platform",
    order_item_id: OLD_PILLOW,
    unlisted_where: null,
    unlisted_reference: null,
    product_label: "Basic Mpillow · Size S",
    product_type: "pillow",
    tier: "basic",
    purchase_paid_at: atSgt(d.oldPaid, "11:20"),
    order_number: "MP-10217",
    complimentary: false,
    complimentary_seq: null,
    fee_amount: 30,
    fee_order_id: null,
    location_id: STUDIO,
    location_name: "Mpillow Studio",
    start_at: atSgt(day, "11:00"),
    end_at: atSgt(day, "11:30"),
    guest_name: "Alex Lim",
    phone: "+6591230042",
    email: EMAIL,
    calendar_event_id: `ev-preview-home-mum-${status}`,
    status,
    hold_expires_at: null,
    created_at: atSgt(shift(day, -7), "20:00"),
    updated_at: atSgt(status === "attended" ? day : shift(day, -7), "20:00"),
  };
}

export default function accountHome({ scenario, now }) {
  if (!isAccountHome(scenario)) return {};
  const people = scenario === ACCOUNT_HOME_PEOPLE;
  const d = dates(now);
  const order = (id, number, paid, delivered, total) => ({
    id,
    order_number: number,
    customer_id: JAMIE,
    email: EMAIL,
    status: "delivered",
    currency: "SGD",
    subtotal: total,
    discount_amount: 0,
    shipping_amount: 0,
    tax_amount: 0,
    total,
    amount_captured: total,
    amount_refunded: 0,
    points_spent: 0,
    payment_method: "stripe",
    paid_at: atSgt(paid, "11:20"),
    shipped_at: atSgt(shift(delivered, -2), "09:00"),
    delivered_at: atSgt(delivered, "15:00"),
    created_at: atSgt(paid, "11:15"),
    updated_at: atSgt(delivered, "15:00"),
  });
  const line = (id, orderId, paid, over) => ({
    id,
    order_id: orderId,
    kind: "goods",
    variant_id: null,
    quantity: 1,
    returned_quantity: 0,
    created_at: atSgt(paid, "11:15"),
    ...over,
  });
  const answer = (orderItemId, sleeperId, ledgerId, day) => ({
    order_item_id: orderItemId,
    unit: 1,
    sleeper_id: sleeperId,
    answered_by: "customer",
    answered_at: atSgt(day, "20:00"),
    removed_at: null,
    points_ledger_id: ledgerId,
  });
  return {
    tables: {
      orders: [order(NEW_ORDER, "MP-10482", d.paid, d.delivered, 660), order(OLD_ORDER, "MP-10217", d.oldPaid, d.oldDelivered, 279)],
      order_items: [
        line(NEW_PILLOW, NEW_ORDER, d.paid, {
          sku: "RESULT-M-premium",
          product_title: "Custom Mpillow M premium",
          variant_title: "M · premium tier",
          unit_price: people ? 260 : 520,
          total_price: people ? 260 : 520,
          unit_cost: 96,
          total_cost: 96,
          customization_snapshot: pillowSnapshot(PILLOW_RESULT, "M", "premium", [
            ...SIDE("left"),
            placement("center", "front", 73, 1),
            placement("center", "middle", 68, 2),
            { ...placement("center", "back", 63, 3), made_of_item_id: 60 },
            ...SIDE("right"),
          ]),
        }),
        ...(people
          ? [
              line(DAD_PILLOW, NEW_ORDER, d.paid, {
                sku: "RESULT-M-premium",
                product_title: "Custom Mpillow M premium",
                variant_title: "M · premium tier",
                unit_price: 260,
                total_price: 260,
                unit_cost: 96,
                total_cost: 96,
                customization_snapshot: pillowSnapshot("res-home-dad", "M", "premium", [
                  ...SIDE("left"),
                  placement("center", "middle", 68, 1),
                  // From before a Neck support's filling was recorded: reads only "Neck L".
                  placement("center", "back", 63, 2),
                  ...SIDE("right"),
                ]),
              }),
            ]
          : []),
        line(NEW_BOLSTER, NEW_ORDER, d.paid, {
          sku: "RESULT-BOLSTER",
          product_title: "Custom Mbolster",
          variant_title: "Medium length",
          unit_price: 140,
          total_price: 140,
          unit_cost: 40,
          total_cost: 40,
          customization_snapshot: {
            result_id: "res-home-bolster",
            product_type: "bolster",
            assigned_size: null,
            assigned_tier: null,
            assigned_length: "medium",
            preference_lines: [],
            addon_lines: [],
            build_lines: [],
            cogs: 40,
            pricing: { goods: 140, services: 0, subtotal: 140 },
          },
        }),
        line(OLD_PILLOW, OLD_ORDER, d.oldPaid, {
          sku: "RESULT-S-basic",
          product_title: "Custom Mpillow S basic",
          variant_title: "S · basic tier",
          unit_price: 279,
          total_price: 279,
          unit_cost: 60,
          total_cost: 60,
          customization_snapshot: {
            ...pillowSnapshot("res-home-mum", "S", "basic", [
              placement("left", "middle", 67, 1),
              placement("center", "middle", 68, 1),
              placement("right", "middle", 67, 1),
            ]),
            pricing: { goods: 279, services: 0, subtotal: 279 },
          },
        }),
      ],
      customer_sleepers: [
        { id: MUM, customer_id: JAMIE, name: "Mum", created_by: "customer", created_at: atSgt(shift(d.oldDelivered, 2), "20:00") },
        { id: DAD, customer_id: JAMIE, name: "Dad", created_by: "customer", created_at: atSgt(d.delivered, "20:00") },
        ...(people ? [{ id: JAMIE_SLEEPER, customer_id: JAMIE, name: "Jamie", created_by: "customer", created_at: atSgt(d.delivered, "20:05") }] : []),
      ],
      order_item_sleepers: [
        answer(NEW_PILLOW, null, NAMED[0], d.delivered),
        answer(NEW_BOLSTER, people ? JAMIE_SLEEPER : DAD, NAMED[1], d.delivered),
        answer(OLD_PILLOW, MUM, NAMED[2], shift(d.oldDelivered, 2)),
        ...(people ? [answer(DAD_PILLOW, DAD, NAMED[3], d.delivered)] : []),
      ],
      readjustment_bookings: [
        ...(people ? [mumVisit("00000000-0000-4000-8000-0000000a4b02", d.mumVisited, "attended", d), mumVisit("00000000-0000-4000-8000-0000000a4b03", d.mumVisit, "booked", d)] : []),
        {
          id: "00000000-0000-4000-8000-0000000a4b01",
          customer_id: JAMIE,
          purchase_source: "platform",
          order_item_id: NEW_PILLOW,
          unlisted_where: null,
          unlisted_reference: null,
          product_label: "Premium Mpillow · Size M",
          product_type: "pillow",
          tier: "premium",
          purchase_paid_at: atSgt(d.paid, "11:20"),
          order_number: "MP-10482",
          complimentary: true,
          complimentary_seq: 1,
          fee_amount: 0,
          fee_order_id: null,
          location_id: STUDIO,
          location_name: "Mpillow Studio",
          start_at: atSgt(d.visit, "14:30"),
          end_at: atSgt(d.visit, "15:00"),
          guest_name: people ? "Alex Lim" : "Jamie Lim",
          phone: "+6591230042",
          email: EMAIL,
          calendar_event_id: "ev-preview-home-readjust",
          status: "booked",
          hold_expires_at: null,
          created_at: atSgt(shift(d.delivered, 5), "21:00"),
          updated_at: atSgt(shift(d.delivered, 5), "21:00"),
        },
      ],
      customer_pillows: people
        ? [
            {
              customer_id: JAMIE,
              sleeper_id: MUM,
              pillow_size: "S",
              filling_template_id: TYPE_8A,
              filling_placements: [
                placement("left", "middle", 67, 1),
                { ...placement("center", "middle", 68, 1), row_index: 0 },
                { ...placement("center", "middle", 69, 2), slot: 2, row_index: 1 },
                placement("right", "middle", 67, 1),
              ],
              linked_by_user_id: null,
              linked_by_profile_id: SOPHIE,
              linked_at: atSgt(d.mumVisited, "11:40"),
            },
          ]
        : [],
      customer_fittings: [
        {
          id: "00000000-0000-4000-8000-0000000a4f01",
          customer_id: JAMIE,
          batch_id: null,
          source: "staff",
          source_key: null,
          created_customer: false,
          matched_by: null,
          sleeper_id: null,
          fitted_at: atSgt(shift(d.paid, -6), "15:00"),
          imported_at: atSgt(shift(d.paid, -6), "15:30"),
          name_on_form: null,
          email_on_form: null,
          mobile_on_form: null,
          shoulder_length_in: 18.5,
          neck_to_back_in: 2.75,
          head_to_back_in: 1.5,
          neck_length_in: 3.5,
          recommended_size: "M",
          configuration_type: null,
          profile_side: null,
          sleeper_type: "Side Sleeper, Back Sleeper",
          sleep_symptoms: [],
          blood_pressure: null,
          acid_reflux: null,
          ear_discomfort_side_sleep: null,
          bed_firmness: "Medium Firm",
          uses_bolster: true,
          age_group: null,
          gender: null,
          discovery_source: null,
          referred_by: null,
          serviced_by: "Sophie",
          serviced_by_staff_id: SOPHIE,
          recorded_by_user_id: null,
          notes: null,
          drive_files: [],
          other_answers: {},
        },
      ],
      mp_config_responses: [
        {
          id: PILLOW_RESULT,
          is_final: true,
          status: "captured",
          source: "online_purchase",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          customer_id: JAMIE,
          customer_email: EMAIL,
          measured_by_type: "staff",
          data: { name: "Jamie Lim", pillowFor: "self" },
          created_at: atSgt(shift(d.paid, -1), "16:00"),
          updated_at: atSgt(d.paid, "11:20"),
        },
        {
          id: BOLSTER_DRAFT,
          is_final: false,
          status: null,
          source: "manual",
          product_type: "bolster",
          suggested_size: null,
          suggested_tier: null,
          suggested_length: "long",
          customer_id: JAMIE,
          customer_email: EMAIL,
          measured_by_type: "by_user",
          data: { name: "Jamie Lim", pillowFor: "self" },
          created_at: atSgt(shift(sgtDay(now.getTime()), -16), "21:10"),
          updated_at: atSgt(shift(sgtDay(now.getTime()), -16), "21:30"),
        },
      ],
    },
  };
}
