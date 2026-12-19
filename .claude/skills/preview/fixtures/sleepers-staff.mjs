// Sleepers on the Staff Customer page (ADR 0065, PRD-sleepers slice 03).
// Grace Teo bought for her family on one account, and has two names on it:
// /settings/customers/00000000-0000-4000-8000-0000000c0a01?tab=pillow
//
//  - MP-20501, a month ago: two M pillows built as Type-12's mix. Grace said
//    the first is Ethan's and the second is her own; and an Mbolster she said
//    was Mum's, then removed the answer (Staff still see it under Mum, marked
//    "removed by the customer").
//  - Sophie linked Mum's pillow, S · Type-8a, at a fitting visit.
//  - MP-20510, five days ago: an S pillow whose Result says it is for someone
//    else, with no name yet, so it sits under "Not yet named".
//  - Two fittings: Ethan's, assigned to him, and one under Grace's name that
//    nobody assigned (the account holder's).
//  - A fitting Sophie recorded by hand two days ago (Add fitting), which
//    starts as the account holder's, and the Mbolster Sophie linked: Medium.
//
//  - The paired Result's front and side Sizing photos, so the Order page
//    (/settings/orders/00000000-0000-4000-8000-0000000c0b01) shows each unit's
//    name beside the photos and measurements (PRD-customer-account-view
//    slice 04).
//  - The three paid Results are on Grace's account, so the Customer page lists
//    each under its person with its queue status (slice 03): the pair under
//    Ethan (its first pillow is his), the Mbolster under Mum, and MP-20510's
//    under "Not yet named". Grace's own Draft, started yesterday and not
//    finished, is Dropped under her name, and a Result she was sent a payment
//    link for is Waiting on customer.
//
// Farah Aziz has no Sleepers. She started a Draft for her grandmother and
// stopped, so it is Dropped under "Not yet named", and Change who it's for
// names Grandma on her account:
// /settings/customers/00000000-0000-4000-8000-0000000c0a21?tab=pillow
//
// Every name, order and measurement is made up.

import { SAMPLE_BACK_PHOTO, SAMPLE_SIDE_PHOTO } from "./results.mjs";

const GRACE = "00000000-0000-4000-8000-0000000c0a01";
const ETHAN = "00000000-0000-4000-8000-0000000c0a11";
const MUM = "00000000-0000-4000-8000-0000000c0a12";
const FARAH = "00000000-0000-4000-8000-0000000c0a21";
const SOPHIE = "00000000-0000-4000-8000-0000000000a5";
const BATCH = "00000000-0000-4000-8000-0000000000b9";
const TYPE_12 = 512;
const TYPE_8A = 514;
const BOLSTER_TEMPLATE = 601;
const RECORDED = "00000000-0000-4000-8000-0000000c0f03";
const ORDER_1 = "00000000-0000-4000-8000-0000000c0b01";
const ORDER_2 = "00000000-0000-4000-8000-0000000c0b02";
const PILLOWS_LINE = "00000000-0000-4000-8000-0000000c0c01";
const BOLSTER_LINE = "00000000-0000-4000-8000-0000000c0c02";
const UNNAMED_LINE = "00000000-0000-4000-8000-0000000c0c03";
const RESULT_PAIR = "00000000-0000-4000-8000-0000000c0d01";
const RESULT_BOLSTER = "00000000-0000-4000-8000-0000000c0d02";
const RESULT_UNNAMED = "00000000-0000-4000-8000-0000000c0d03";
const RESULT_DRAFT = "00000000-0000-4000-8000-0000000c0d04";
const RESULT_WAITING = "00000000-0000-4000-8000-0000000c0d05";

const piece = (section, sub_section, item_id, insert_order) => ({
  section,
  sub_section,
  slot: 1,
  item_id,
  row_index: null,
  insert_order,
  offset_x_mm: null,
  offset_y_mm: null,
});

const build = [
  piece("left", "front", 55, 1),
  piece("left", "middle", 57, 2),
  piece("left", "back", 69, 3),
  piece("center", "front", 73, 1),
  piece("center", "middle", 55, 2),
  piece("center", "back", 69, 3),
  piece("right", "front", 55, 1),
  piece("right", "middle", 57, 2),
  piece("right", "back", 69, 3),
];

function snapshot(resultId, productType, size) {
  return {
    result_id: resultId,
    product_type: productType,
    assigned_size: size,
    assigned_tier: productType === "pillow" ? "premium" : null,
    assigned_length: null,
    filling_template_id: productType === "pillow" ? TYPE_12 : null,
    filling_template_name: productType === "pillow" ? "Type-12" : null,
    filling_placements: productType === "pillow" ? build : [],
    preference_lines: [],
    addon_lines: [],
    build_lines: [],
    cogs: 104,
    pricing: { goods: 580, services: 0, subtotal: 580 },
  };
}

export default function sleepersStaff({ now }) {
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const order = (id, number, days, total) => ({
    id,
    order_number: number,
    customer_id: GRACE,
    email: "grace.teo@example.test",
    phone: "9123 0101",
    shipping_address: {
      recipient: "Grace Teo",
      line1: "12 Sample Walk #03-07",
      city: "Singapore",
      postal_code: "459999",
      country: "SG",
    },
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
    paid_at: ago(days),
    delivered_at: ago(days - 4),
    created_at: ago(days),
    updated_at: ago(days - 4),
  });
  const line = (id, orderId, days, title, variant, quantity, snap) => ({
    id,
    order_id: orderId,
    kind: "goods",
    variant_id: null,
    sku: `RESULT-${variant}`,
    product_title: title,
    variant_title: variant,
    quantity,
    returned_quantity: 0,
    unit_price: 290,
    total_price: 290 * quantity,
    unit_cost: 52,
    total_cost: 52 * quantity,
    customization_snapshot: snap,
    created_at: ago(days),
  });
  const paid = (id, orderId, productType, days) => ({
    id,
    is_final: true,
    status: "captured",
    source: "online_purchase",
    product_type: productType,
    customer_id: GRACE,
    customer_email: "grace.teo@example.test",
    order_id: orderId,
    created_at: ago(days + 1),
    updated_at: ago(days),
  });
  const fitting = (id, n, days, sleeperId, nameOnForm, size, type, side) => ({
    id,
    customer_id: GRACE,
    batch_id: BATCH,
    source: "google_form",
    source_key: String(n).repeat(64),
    created_customer: false,
    matched_by: "phone",
    fitted_at: ago(days),
    imported_at: ago(1),
    name_on_form: nameOnForm,
    email_on_form: null,
    mobile_on_form: "9123 0101",
    shoulder_length_in: 16,
    neck_to_back_in: 2,
    head_to_back_in: 0.5,
    neck_length_in: 3,
    recommended_size: size,
    configuration_type: type,
    profile_side: side,
    sleeper_type: "Side sleeper",
    sleep_symptoms: [],
    blood_pressure: null,
    acid_reflux: null,
    ear_discomfort_side_sleep: null,
    bed_firmness: null,
    uses_bolster: null,
    age_group: null,
    gender: null,
    discovery_source: null,
    referred_by: null,
    serviced_by: "Sophie",
    serviced_by_staff_id: SOPHIE,
    notes: null,
    drive_files: [],
    other_answers: {},
    sleeper_id: sleeperId,
  });
  return {
    tables: {
      customers: [
        {
          id: GRACE,
          email: "grace.teo@example.test",
          first_name: "Grace",
          last_name: "Teo",
          phone: "9123 0101",
          locale: "en-US",
          tags: [],
          marketing_email: "subscribed",
          total_orders: 2,
          total_spent: 1160,
          created_at: ago(200),
          updated_at: ago(5),
        },
        {
          id: FARAH,
          email: "farah.aziz@example.test",
          first_name: "Farah",
          last_name: "Aziz",
          phone: "9123 0202",
          locale: "en-US",
          tags: [],
          marketing_email: "not_subscribed",
          total_orders: 0,
          total_spent: 0,
          created_at: ago(40),
          updated_at: ago(3),
        },
      ],
      customer_sleepers: [
        { id: ETHAN, customer_id: GRACE, name: "Ethan", created_by: "customer", created_at: ago(29) },
        { id: MUM, customer_id: GRACE, name: "Mum", created_by: "customer", created_at: ago(28) },
      ],
      orders: [order(ORDER_1, "MP-20501", 30, 870), order(ORDER_2, "MP-20510", 5, 290)],
      order_items: [
        line(PILLOWS_LINE, ORDER_1, 30, "Custom Mpillow M premium", "M · premium tier", 2, snapshot(RESULT_PAIR, "pillow", "M")),
        line(BOLSTER_LINE, ORDER_1, 30, "Mbolster", "Standard", 1, snapshot(RESULT_BOLSTER, "bolster", null)),
        line(UNNAMED_LINE, ORDER_2, 5, "Custom Mpillow S premium", "S · premium tier", 1, snapshot(RESULT_UNNAMED, "pillow", "S")),
      ],
      // The paid Results' questionnaires, in centimetres as a Result keeps them, so the Fitting card
      // lists each as a fitting from a paid Result.
      mp_config_responses: [
        {
          ...paid(RESULT_PAIR, ORDER_1, "pillow", 30),
          data: {
            pillowFor: "self",
            name: "Ethan Teo",
            shoulderLength: "41.91",
            neckToBack: "5.72",
            headToBack: "1.27",
            neckLength: "7.62",
            gender: "male",
            ageGroup: "18-24",
            bloodPressureLevel: "normal",
            bedFirmness: "medium-soft",
            earDiscomfortSideSleep: "no",
            acidReflux: "no",
            usesBolster: "yes",
            sleepPainAreas: ["neck"],
            sleepPositionType: ["side"],
          },
          assigned_size: "M",
          suggested_size: "M",
          assigned_tier: "premium",
          measured_by_type: "staff",
          measured_by_staff_id: SOPHIE,
        },
        { ...paid(RESULT_BOLSTER, ORDER_1, "bolster", 30), data: {}, assigned_length: "medium" },
        {
          ...paid(RESULT_UNNAMED, ORDER_2, "pillow", 5),
          data: { pillowFor: "other", shoulderLength: "38.1", neckToBack: "4.45", headToBack: "0", neckLength: "6.99", sleepPositionType: ["back"] },
          assigned_size: "S",
          suggested_size: "S",
          assigned_tier: "premium",
          measured_by_type: "by_user",
          measured_by_staff_id: null,
        },
        {
          id: RESULT_DRAFT,
          data: { pillowFor: "self", name: "Grace Teo", shoulderLength: "40.64" },
          is_final: false,
          status: null,
          source: null,
          product_type: "pillow",
          customer_id: GRACE,
          customer_email: "grace.teo@example.test",
          created_at: ago(1.2),
          updated_at: ago(1.1),
        },
        {
          id: "00000000-0000-4000-8000-0000000c0d21",
          data: { pillowFor: "other", name: "Grandma", shoulderLength: "36.83" },
          is_final: false,
          status: null,
          source: null,
          product_type: "pillow",
          customer_id: FARAH,
          customer_email: "farah.aziz@example.test",
          created_at: ago(3),
          updated_at: ago(3),
        },
        {
          id: RESULT_WAITING,
          data: { pillowFor: "self", name: "Grace Teo", shoulderLength: "40.64", neckToBack: "5.08", headToBack: "1.27", neckLength: "7.37" },
          is_final: true,
          status: "assigned",
          source: "manual",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          measured_by_type: "staff",
          measured_by_staff_id: SOPHIE,
          customer_id: GRACE,
          customer_email: "grace.teo@example.test",
          created_at: ago(2),
          updated_at: ago(2),
        },
      ],
      mp_config_response_photos: [
        {
          id: "00000000-0000-4000-8000-0000000c0d11",
          response_id: RESULT_PAIR,
          view: "front",
          data_url: SAMPLE_BACK_PHOTO,
          screening_status: "passed",
          screened_view: "back",
          taken_at: ago(31),
          uploaded_at: ago(31),
          created_at: ago(31),
          updated_at: ago(31),
        },
        {
          id: "00000000-0000-4000-8000-0000000c0d12",
          response_id: RESULT_PAIR,
          view: "side",
          data_url: SAMPLE_SIDE_PHOTO,
          screening_status: "passed",
          screened_view: "side",
          taken_at: ago(31),
          uploaded_at: ago(31),
          created_at: ago(31),
          updated_at: ago(31),
        },
      ],
      order_item_sleepers: [
        { order_item_id: PILLOWS_LINE, unit: 1, sleeper_id: ETHAN, answered_by: "customer", answered_at: ago(29), removed_at: null },
        { order_item_id: PILLOWS_LINE, unit: 2, sleeper_id: null, answered_by: "customer", answered_at: ago(29), removed_at: null },
        { order_item_id: BOLSTER_LINE, unit: 1, sleeper_id: MUM, answered_by: "customer", answered_at: ago(28), removed_at: ago(3) },
      ],
      customer_pillows: [
        {
          id: "00000000-0000-4000-8000-0000000c0e01",
          customer_id: GRACE,
          sleeper_id: MUM,
          pillow_size: "S",
          filling_template_id: TYPE_8A,
          filling_placements: null,
          linked_by_user_id: null,
          linked_by_profile_id: SOPHIE,
          linked_at: ago(10),
        },
      ],
      customer_fittings: [
        fitting("00000000-0000-4000-8000-0000000c0f01", 7, 60, ETHAN, "Ethan Teo", "M", "T12", "M-LN"),
        fitting("00000000-0000-4000-8000-0000000c0f02", 8, 90, null, "Grace Teo", "M", "T8", "M-SN"),
        {
          ...fitting(RECORDED, 9, 2, null, null, null, null, null),
          batch_id: null,
          source: "staff",
          source_key: null,
          matched_by: null,
          imported_at: ago(2),
          mobile_on_form: null,
          head_to_back_in: -0.5,
          serviced_by: "Sophie",
          serviced_by_staff_id: SOPHIE,
          recorded_by_user_id: null,
          notes: "Re-measured at her re-adjustment visit.",
          drive_files: [],
        },
      ],
      customer_bolsters: [
        {
          customer_id: GRACE,
          bolster_length: "medium",
          filling_template_id: BOLSTER_TEMPLATE,
          linked_by_user_id: null,
          linked_by_profile_id: SOPHIE,
          linked_at: ago(2),
        },
      ],
    },
  };
}
