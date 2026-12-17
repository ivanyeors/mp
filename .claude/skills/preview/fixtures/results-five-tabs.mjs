// PRD-results-vs-orders slice 03: a Result in every tab and with every drop
// reason the other Results fixtures lack. Ids carry an `e3` segment so they
// meet no other fixture. All made up.
//
// To do:    Top-up paid not settled (Joyce Lee), linked to an Order without
//           capture (Marcus Ho), Accept interrupted (Aisha Rahman), a Payment
//           link emailed but expired before the sweep cancelled its Order
//           (Kelvin Goh). The in-store Result with no link sent, waiting for
//           Mark as paid, is Mei Tan (in-person-orders.mjs).
// Waiting:  Pay pressed, link emailed, not paid (Shirley Ng); a hold about to
//           end (Victor Lau).
// Done:     paid in store, Self-collect, handed over at payment (Hannah Chew);
//           paid, Order refunded (Peter Sim).
// Dropped:  Declined (Irene Foo), Hold expired (Gabriel Tan), Cancelled
//           (Lydia Koh), Did not pay (Edwin Lim: his unpaid Order was cancelled,
//           so the database trigger set his Result back to held with no
//           order_id, keeping the assigned_at Pay wrote). "Stopped at", "Left at the card
//           step" and "Saved, not bought" come from results.mjs.

const id = (n) => `00000000-0000-4000-80e3-${String(n).padStart(12, "0")}`;
const ORDER = { mismatch: id(1), pay: id(2), selfCollect: id(3), refunded: id(4), didNotPay: id(5), expired: id(6) };

export default function resultsFiveTabs({ now }) {
  const at = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  const inDays = (days) => new Date(now.getTime() + days * 86_400_000).toISOString();
  const address = (recipient) => ({
    recipient,
    line1: "8 Sample Grove #02-04",
    city: "Singapore",
    postal_code: "119999",
    country: "SG",
  });
  const collect = (recipient) => ({
    recipient,
    line1: "5 Fernbrook Road\n#03-01\nSingapore",
    line2: null,
    city: "Singapore",
    state: null,
    postal_code: "534999",
    country: "SG",
    collect_location: { id: "00000000-0000-4000-8000-0000000a0006", name: "Mpillow Studio" },
  });
  const order = (orderId, n, row) => ({
    id: orderId,
    order_number: `MP-${n}`,
    customer_id: null,
    currency: "SGD",
    subtotal: row.total,
    shipping_amount: 0,
    tax_amount: 0,
    discount_amount: 0,
    payment_method: "stripe",
    needs_attention: false,
    amount_refunded: 0,
    shipping_method_id: null,
    coupon_id: null,
    coupon_code: null,
    notes: null,
    internal_notes: null,
    tracking_number: null,
    locale: "en-US",
    ...row,
  });
  const result = (n, name, row) => ({
    id: id(100 + n),
    data: { name, gender: "female", ageGroup: "35-44", shoulderLength: "43" },
    is_final: true,
    source: "online_purchase",
    product_type: "pillow",
    suggested_size: "M",
    suggested_tier: "premium",
    paired_build_id: null,
    payment_intent_id: null,
    authorized_amount: null,
    measured_by_type: "by_user",
    customer_email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`,
    created_at: at(30),
    updated_at: at(20),
    ...row,
  });
  const held = { payment_intent_id: "pi_preview_e3", authorized_amount: 320 };
  const inStore = { source: "manual", measured_by_type: "staff", measured_by_staff_id: "00000000-0000-4000-8000-0000000000a5" };

  return {
    tables: {
      orders: [
        order(ORDER.mismatch, "20261216-0301", {
          email: "marcus.ho@example.com",
          shipping_address: address("Marcus Ho"),
          status: "confirmed",
          total: 320,
          paid_at: at(10),
          created_at: at(10),
          updated_at: at(10),
        }),
        order(ORDER.pay, "20261217-0302", {
          email: "shirley.ng@example.com",
          shipping_address: collect("Shirley Ng"),
          status: "pending",
          total: 396,
          paid_at: null,
          hand_over_on_payment: true,
          created_at: at(3),
          updated_at: at(3),
        }),
        order(ORDER.selfCollect, "20261216-0303", {
          email: "hannah.chew@example.com",
          shipping_address: collect("Hannah Chew"),
          status: "delivered",
          total: 396,
          paid_at: at(26),
          delivered_at: at(26),
          hand_over_on_payment: true,
          payment_method: "in_person",
          created_at: at(27),
          updated_at: at(26),
        }),
        order(ORDER.refunded, "20261201-0304", {
          email: "peter.sim@example.com",
          shipping_address: address("Peter Sim"),
          status: "refunded",
          total: 320,
          amount_refunded: 320,
          paid_at: at(24 * 16),
          created_at: at(24 * 16),
          updated_at: at(24 * 10),
        }),
        order(ORDER.didNotPay, "20261205-0305", {
          email: "edwin.lim@example.com",
          shipping_address: collect("Edwin Lim"),
          status: "cancelled",
          total: 396,
          paid_at: null,
          cancelled_at: at(24 * 5),
          created_at: at(24 * 12),
          updated_at: at(24 * 5),
        }),
        order(ORDER.expired, "20261209-0306", {
          email: "kelvin.goh@example.com",
          shipping_address: collect("Kelvin Goh"),
          status: "pending",
          total: 396,
          paid_at: null,
          created_at: at(24 * 8),
          updated_at: at(24 * 8),
        }),
      ],
      order_payment_links: [
        {
          order_id: ORDER.expired,
          token: "5a1e5a1e-0000-4000-80e3-000000000f06",
          expires_at: at(6),
          created_by: null,
          created_by_email: "owner@preview.local",
          last_sent_at: at(24 * 8),
          last_sent_to: "kelvin.goh@example.com",
          send_count: 1,
          created_at: at(24 * 8),
          updated_at: at(24 * 8),
        },
        {
          order_id: ORDER.pay,
          token: "5a1e5a1e-0000-4000-80e3-000000000f02",
          expires_at: inDays(7),
          created_by: null,
          created_by_email: "owner@preview.local",
          last_sent_at: at(3),
          last_sent_to: "shirley.ng@example.com",
          send_count: 1,
          created_at: at(3),
          updated_at: at(3),
        },
      ],
      mp_config_responses: [
        result(1, "Joyce Lee", { ...held, status: "assigned", topup_paid_at: at(5), assigned_size: "M", assigned_tier: "premium", final_amount: 360, created_at: at(48) }),
        result(2, "Marcus Ho", { ...held, status: "accepted", order_id: ORDER.mismatch }),
        result(3, "Aisha Rahman", { ...held, status: "accepted", updated_at: at(2) }),
        result(4, "Shirley Ng", { ...inStore, source: "online_purchase", assigned_at: at(3), status: "awaiting_payment", order_id: ORDER.pay, assigned_size: "M", assigned_tier: "premium", updated_at: at(3) }),
        result(5, "Victor Lau", { ...held, status: "assigned", assigned_size: "L", assigned_tier: "premium", created_at: at(24 * 6.5), updated_at: at(24 * 5) }),
        result(6, "Hannah Chew", { ...inStore, status: "captured", order_id: ORDER.selfCollect, assigned_size: "M", assigned_tier: "premium", updated_at: at(26) }),
        result(7, "Peter Sim", { ...held, status: "captured", order_id: ORDER.refunded, updated_at: at(24 * 10) }),
        result(8, "Irene Foo", { ...held, status: "declined", updated_at: at(24 * 2) }),
        result(9, "Gabriel Tan", { ...held, status: "expired", updated_at: at(24 * 3) }),
        result(10, "Lydia Koh", { status: "cancelled", source: "staff_assisted", updated_at: at(24 * 4) }),
        result(11, "Edwin Lim", { ...inStore, source: "online_purchase", status: "held", order_id: null, assigned_at: at(24 * 12), updated_at: at(24 * 5) }),
        result(12, "Kelvin Goh", { ...inStore, source: "online_purchase", status: "awaiting_payment", order_id: ORDER.expired, assigned_at: at(24 * 8), updated_at: at(24 * 8) }),
      ],
    },
  };
}
