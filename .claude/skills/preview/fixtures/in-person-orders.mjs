// An in-person customisation paid by Pay in-store (ADR 0066), all made up.
//
// Mei Tan's Mpillow Premium M was customised on a Staff device and Pay in-store
// pressed: the Result waits for payment on its Order, which has a Payment link
// row that was never emailed.
//
//   Order  MP-20261216-0005  /settings/orders/00000000-0000-4000-8000-0000005e0001
//   Result                   /settings/results/00000000-0000-4000-8000-0000005e9001
//   Pay page                 /pay/5a1e5a1e-0000-4000-8000-0000005e0f01
//
// Points on the pay page (slice 06): customers were told 40 days ago, so the
// change is in force, and Mei holds 1,500 points. Mei signs in with
// `--as mei.tan@example.com`; any other login sees "This order isn't yours".
//  - `--scenario pay-points-applied`: Mei already used 1,000 points (S$10), so
//    the Order total is S$386 and the page offers to take them off.

const MEI = "00000000-0000-4000-8000-0000005e0c01";
const STUDIO = "00000000-0000-4000-8000-0000000a0006";
const ORDER = "00000000-0000-4000-8000-0000005e0001";
const RESULT = "00000000-0000-4000-8000-0000005e9001";

const MEI_USER = { id: "00000000-0000-4000-8000-0000005e0a01", email: "mei.tan@example.com" };

export default function inPersonOrders({ scenario, now }) {
  const at = (minutes) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const applied = scenario === "pay-points-applied";
  const told = new Date(now.getTime() - 40 * 86_400_000).toISOString().slice(0, 10);
  const pointsEntry = (id, kind, points, minutes, extra = {}) => ({
    id,
    customer_id: MEI,
    kind,
    points,
    order_id: null,
    refund_id: null,
    note: null,
    created_by_profile_id: null,
    milestone: null,
    created_at: at(minutes),
    ...extra,
  });
  const collect = {
    recipient: "Mei Tan",
    line1: "5 Fernbrook Road\n#03-01\nSingapore",
    line2: null,
    city: "Singapore",
    state: null,
    postal_code: "534999",
    country: "SG",
    collect_location: { id: STUDIO, name: "Mpillow Studio" },
  };
  const snapshot = {
    source: "result",
    result_id: RESULT,
    product_type: "pillow",
    pillow_product_id: 8,
    bolster_variant: null,
    filling_template_id: null,
    filling_template_name: null,
    config_lines: [
      { item_id: 3, category: "cover", name: "Satin White", size: "M", quantity: 1, is_addon: false, price_delta: 46 },
      { item_id: 8, category: "case", name: "Natural White Linen", size: "M", quantity: 1, is_addon: false, price_delta: 30 },
    ],
    filling_lines: [
      { item_id: 67, subtype: "", name: "6D S", quantity: 2 },
      { item_id: 68, subtype: "", name: "6D M", quantity: 4 },
    ],
    total_addon_price: 0,
    assigned_size: "M",
    assigned_tier: "premium",
    assigned_length: null,
    preference_lines: [],
    addon_lines: [],
    build_lines: [
      { item_id: 3, quantity: 1, role: "composed", category: "cover", name: "Satin White" },
      { item_id: 8, quantity: 1, role: "composed", category: "case", name: "Natural White Linen" },
      { item_id: 67, quantity: 2, role: "filling", name: "6D S" },
      { item_id: 68, quantity: 4, role: "filling", name: "6D M" },
    ],
    summary: "Fillings: laid out by Staff · 6 pieces · Cover: Satin White · Case: Natural White Linen",
  };

  return {
    users: [{ ...MEI_USER, user_metadata: { full_name: "Mei Tan" } }],
    tables: {
      site_settings: [{ key: "points_in_person_notice_at", value: told }],
      points_ledger: [
        pointsEntry("pts-ip-1", "earn", 1500, 60 * 24 * 30, { order_id: "pts-order-ip-earlier" }),
        ...(applied ? [pointsEntry("pts-ip-2", "spend", -1000, 2, { order_id: ORDER })] : []),
      ],
      customers: [
        {
          id: MEI,
          auth_user_id: MEI_USER.id,
          email: "mei.tan@example.com",
          first_name: "Mei",
          last_name: "Tan",
          phone: "+6591234567",
          locale: "en-US",
          created_at: at(30),
          updated_at: at(30),
        },
      ],
      mp_config_responses: [
        {
          id: RESULT,
          data: {
            name: "Mei Tan",
            gender: "female",
            ageGroup: "25-34",
            sleepPositionType: ["side"],
            sleepPainAreas: ["none"],
            usesBolster: "no",
            shoulderLength: "42",
            neckToBack: "10",
            headToBack: "12",
            neckLength: "9",
          },
          is_final: true,
          status: "awaiting_payment",
          source: "online_purchase",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          assigned_at: at(4),
          final_amount: 396,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: ORDER,
          customer_id: MEI,
          customer_email: "mei.tan@example.com",
          customer_phone: "+6591234567",
          measured_by_type: "staff",
          shipping_address: collect,
          created_at: at(25),
          updated_at: at(4),
        },
      ],
      orders: [
        {
          id: ORDER,
          order_number: "MP-20261216-0005",
          customer_id: MEI,
          email: "mei.tan@example.com",
          phone: "+6591234567",
          status: "pending",
          currency: "SGD",
          subtotal: 396,
          shipping_amount: 0,
          tax_amount: 0,
          discount_amount: applied ? 10 : 0,
          points_spent: applied ? 1000 : 0,
          points_discount: applied ? 10 : 0,
          coupon_id: null,
          coupon_code: null,
          total: applied ? 386 : 396,
          shipping_address: collect,
          shipping_method_id: null,
          hand_over_on_payment: true,
          payment_method: "stripe",
          paid_at: null,
          stripe_session_id: null,
          locale: "en-US",
          needs_attention: false,
          amount_refunded: 0,
          notes: null,
          internal_notes: null,
          created_at: at(4),
          updated_at: at(4),
        },
      ],
      order_items: [
        {
          id: "00000000-0000-4000-8000-0000005e1001",
          order_id: ORDER,
          variant_id: "00000000-0000-4000-8000-0000005fb001",
          kind: "goods",
          sku: "MP-M",
          product_title: "Mpillow Premium",
          variant_title: "M",
          quantity: 1,
          unit_price: 356,
          total_price: 356,
          unit_cost: 92,
          total_cost: 92,
          image_url: null,
          customization_snapshot: snapshot,
          created_at: at(4),
        },
        {
          id: "00000000-0000-4000-8000-0000005e1002",
          order_id: ORDER,
          variant_id: null,
          kind: "service",
          service_key: "measurement_premium",
          sku: "SERVICE-MEASUREMENT",
          product_title: "Measurement",
          variant_title: null,
          quantity: 1,
          unit_price: 40,
          total_price: 40,
          unit_cost: 12,
          total_cost: 12,
          image_url: null,
          created_at: at(4),
        },
      ],
      order_payment_links: [
        {
          order_id: ORDER,
          token: "5a1e5a1e-0000-4000-8000-0000005e0f01",
          expires_at: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
          created_by: null,
          created_by_email: "owner@preview.local",
          last_sent_at: null,
          last_sent_to: null,
          send_count: 0,
          created_at: at(4),
          updated_at: at(4),
        },
      ],
      order_timeline: [
        {
          id: "00000000-0000-4000-8000-0000005e2001",
          order_id: ORDER,
          event_type: "order_created",
          message: "Order made by owner@preview.local for an in-person customisation. Awaiting payment.",
          metadata: { source: "in_person_result", result_id: RESULT, created_by: "owner@preview.local" },
          created_at: at(4),
        },
      ],
    },
  };
}
