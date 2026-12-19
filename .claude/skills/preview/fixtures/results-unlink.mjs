// PRD-customer-account-view slice 02: Unlink a Result linked by mistake.
// Ids carry an `8a02` segment so they meet no other fixture. All made up.
//
// Marcus Lee's account holds two Results Staff linked to it by mistake:
//  - Wei Ling Tan's (Done, the newest): she started it this morning with her
//    own email and stopped at the card step; Staff linked it to Marcus, then
//    took her payment, so its Order MP-20612 is on his account with 290
//    Pending points, and he named the pillow (10).
//    Unlink sends it and its Order back to Wei Ling, and 300 Points come off
//    Marcus's account. Staff ticked the marketing box when linking it, which
//    subscribed Marcus: the confirm says that consent stays.
//    /settings/results/00000000-0000-4000-8a02-000000000101
//  - Siti Rahman's (Dropped, the newest): no email before the link, so Unlink
//    sends it back to Dropped, linked to no one.
//
// points.mjs owns the points_order_candidates view and a view is replaced,
// not added to, by a later file, so this one extends that file's view.

import points from "./points.mjs";

const id = (n) => `00000000-0000-4000-8a02-${String(n).padStart(12, "0")}`;
const MARCUS = id(1);
const WEI_LING = id(2);
const PAID = id(101);
const DROPPED = id(102);
const ORDER = id(201);
const LINE = id(301);

export default function resultsUnlink({ scenario, now }) {
  const at = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  const days = (n) => at(24 * n);
  const link = (n, resultId, hoursAgo, before, after = {}) => ({
    id: id(400 + n),
    actor_email: "owner@preview.local",
    action: "result.customer_link",
    entity_type: "result",
    entity_id: resultId,
    before: { pillowFor: null, sleeperId: null, pillowForBy: null, ...before },
    after: { customer_id: MARCUS, customer_email: "marcus.lee@example.com", created: false, marketing_box: false, ...after },
    created_at: at(hoursAgo),
  });

  return {
    tables: {
      customers: [
        {
          id: MARCUS,
          email: "marcus.lee@example.com",
          first_name: "Marcus",
          last_name: "Lee",
          phone: "9123 4567",
          locale: "en-US",
          tags: [],
          marketing_email: "subscribed",
          total_orders: 1,
          total_spent: 290,
          created_at: days(200),
          updated_at: at(2),
        },
        {
          id: WEI_LING,
          email: "weiling.tan@example.com",
          first_name: "Wei Ling",
          last_name: "Tan",
          phone: "9876 5432",
          locale: "en-US",
          tags: [],
          marketing_email: "subscribed",
          total_orders: 0,
          total_spent: 0,
          created_at: at(3),
          updated_at: at(3),
        },
      ],
      mp_config_responses: [
        {
          id: PAID,
          data: { name: "Wei Ling Tan", gender: "female", ageGroup: "35-44", shoulderLength: "39" },
          is_final: true,
          status: "captured",
          source: "online_purchase",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          payment_intent_id: "pi_preview_8a02",
          authorized_amount: 290,
          currency: "SGD",
          measured_by_type: "by_user",
          customer_id: MARCUS,
          customer_email: "marcus.lee@example.com",
          customer_phone: null,
          order_id: ORDER,
          created_at: at(3),
          updated_at: at(2),
        },
        {
          id: DROPPED,
          data: { name: "Siti Rahman", gender: "female", ageGroup: "55-64" },
          is_final: false,
          status: null,
          source: null,
          product_type: "pillow",
          measured_by_type: null,
          customer_id: MARCUS,
          customer_email: "marcus.lee@example.com",
          customer_phone: null,
          location_id: "00000000-0000-4000-8000-0000000a0006",
          created_at: at(0.3),
          updated_at: at(0.2),
        },
      ],
      admin_audit_log: [
        link(
          1,
          PAID,
          2.5,
          { customer_id: WEI_LING, customer_email: "weiling.tan@example.com", customer_phone: null, account_marketing_email: "not_subscribed" },
          { marketing_box: true, account_marketing_email: "subscribed" },
        ),
        link(2, DROPPED, 0.2, { customer_id: null, customer_email: null, customer_phone: null }),
      ],
      orders: [
        {
          id: ORDER,
          order_number: "MP-20612",
          customer_id: MARCUS,
          email: "marcus.lee@example.com",
          status: "confirmed",
          currency: "SGD",
          subtotal: 290,
          discount_amount: 0,
          shipping_amount: 0,
          tax_amount: 0,
          total: 290,
          amount_captured: 290,
          amount_refunded: 0,
          points_spent: 0,
          payment_method: "stripe",
          paid_at: at(2),
          delivered_at: null,
          created_at: at(2),
          updated_at: at(2),
        },
      ],
      order_items: [
        {
          id: LINE,
          order_id: ORDER,
          kind: "goods",
          variant_id: null,
          sku: "RESULT-M-premium",
          product_title: "Custom Mpillow",
          variant_title: "M · premium tier",
          quantity: 1,
          returned_quantity: 0,
          unit_price: 290,
          total_price: 290,
          unit_cost: 52,
          total_cost: 52,
          customization_snapshot: { result_id: PAID, product_type: "pillow", assigned_size: "M", assigned_tier: "premium" },
          created_at: at(2),
        },
      ],
      points_ledger: [
        { id: id(501), customer_id: MARCUS, kind: "claim_bonus", points: 500, order_id: null, refund_id: null, note: null, created_at: days(150) },
        { id: id(502), customer_id: MARCUS, kind: "pillow_named", points: 10, order_id: ORDER, refund_id: null, note: "Order MP-20612", created_at: at(1) },
      ],
    },
    views: {
      points_order_candidates: (t) => [
        ...points({ scenario, now }).views.points_order_candidates(t),
        { order_id: ORDER, customer_id: MARCUS, order_number: "MP-20612", paid_at: at(2), delivered_at: null, base: 290, points: 290, release_at: null },
      ],
    },
  };
}
